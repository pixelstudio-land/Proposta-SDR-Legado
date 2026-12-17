import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  downloadMediaMessage
} from '@whiskeysockets/baileys';
import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import crypto from 'crypto';
import EventEmitter from 'events';
import pino from 'pino';
import QRCode from 'qrcode';
import path from 'path';
import fs from 'fs';
import { settings } from '../../config/settings.js';
import db from '../database/db.js';

const execFileAsync = promisify(execFile);

const dataRoot = path.dirname(settings.database.path);
const baseWaSessionsDir = path.join(dataRoot, 'wa_sessions');
const baseMediaDir = path.join(dataRoot, 'media');

if (!fs.existsSync(baseWaSessionsDir)) {
  fs.mkdirSync(baseWaSessionsDir, { recursive: true });
}
if (!fs.existsSync(baseMediaDir)) {
  fs.mkdirSync(baseMediaDir, { recursive: true });
}

export function getUserMediaDir(userId) {
  const dir = path.join(baseMediaDir, `user_${Number(userId)}`);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export async function convertAudioBufferToOggOpus(inputBuffer, inputExt = 'webm') {
  const safeExt = String(inputExt || 'webm').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'webm';
  const rand = crypto.randomBytes(6).toString('hex');
  const tmpIn = path.join(os.tmpdir(), `sdr_in_${Date.now()}_${rand}.${safeExt}`);
  const tmpOut = path.join(os.tmpdir(), `sdr_out_${Date.now()}_${rand}.ogg`);
  fs.writeFileSync(tmpIn, inputBuffer);
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-i', tmpIn,
      '-vn',
      '-ac', '1',
      '-ar', '48000',
      '-c:a', 'libopus',
      '-b:a', '32k',
      '-f', 'ogg',
      tmpOut
    ], { timeout: 25000 });
    return fs.readFileSync(tmpOut);
  } finally {
    try { fs.unlinkSync(tmpIn); } catch (_) {}
    try { fs.unlinkSync(tmpOut); } catch (_) {}
  }
}

/**
 * Gerenciador de Sessões Baileys Multi-Tenant (SessionPool)
 * Chave estrita no Map: `${user_id}:${chip_id}`
 * Diretório estrito no disco: `/data/wa_sessions/user_${user_id}/chip_${chip_id}`
 */
export const sessions = new Map();
export const waEventBus = new EventEmitter();
waEventBus.setMaxListeners(500);

export function getSessionKey(userId, chipId) {
  return `${Number(userId)}:${Number(chipId)}`;
}

export function getSessionEventChannel(userId, chipId) {
  return `session:${Number(userId)}:${Number(chipId)}`;
}

export function getSessionFullAuthDir(userId, chipId) {
  return path.join(baseWaSessionsDir, `user_${Number(userId)}`, `chip_${Number(chipId)}`);
}

function getOrCreateRuntime(sessionRow) {
  const uid = Number(sessionRow.user_id);
  const sid = Number(sessionRow.id);
  const key = getSessionKey(uid, sid);

  let rt = sessions.get(key);
  if (!rt) {
    const initialState = sessionRow.status === 'RESTRITO'
      ? 'RESTRITO'
      : 'DISCONNECTED';

    rt = {
      key,
      sessionId: sid,
      chipId: sid,
      userId: uid,
      sessionName: sessionRow.session_name,
      sock: null,
      state: initialState,
      qrCodeDataUrl: null,
      qrRaw: null,
      connectedUserNumber: sessionRow.phone_number || null,
      wasConnected: false,
      reconnectAttempts: 0,
      reconnectTimer: null,
      isInitializing: false
    };
    sessions.set(key, rt);
  } else {
    rt.sessionName = sessionRow.session_name;
  }
  return rt;
}

function emitSessionUpdate(userId, chipId, extra = {}) {
  const uid = Number(userId);
  const sid = Number(chipId);
  const payload = {
    ...getNativeStatusForUser(uid, sid),
    userId: uid,
    chipId: sid,
    sessionKey: getSessionKey(uid, sid),
    timestamp: Date.now(),
    ...extra
  };
  waEventBus.emit(getSessionEventChannel(uid, sid), payload);
  return payload;
}

export function subscribeSessionEvents(userId, chipId, listener) {
  const channel = getSessionEventChannel(userId, chipId);
  waEventBus.on(channel, listener);
  return () => {
    waEventBus.off(channel, listener);
  };
}

export const SessionPool = {
  map: sessions,
  key: getSessionKey,
  get(userId, chipId) {
    return sessions.get(getSessionKey(userId, chipId)) || null;
  },
  getByKey(sessionKey) {
    return sessions.get(sessionKey) || null;
  },
  set(userId, chipId, runtime) {
    sessions.set(getSessionKey(userId, chipId), runtime);
  },
  delete(userId, chipId) {
    return sessions.delete(getSessionKey(userId, chipId));
  },
  getAuthDir: getSessionFullAuthDir,
  subscribe: subscribeSessionEvents
};

/**
 * Resolve o chip (wa_sessions) alvo pertencente exclusivamente ao userId informado
 */
export function resolveSessionForUser(userId, sessionId = null) {
  const uid = Number(userId);
  if (!uid) throw new Error('userId obrigatório para operar sessões WhatsApp.');

  if (sessionId) {
    const specific = db.getWaSessionById(Number(sessionId), uid);
    if (!specific) {
      throw new Error('Sessão de WhatsApp não encontrada para este usuário.');
    }
    return specific;
  }

  let userSessions = db.getWaSessionsByUser(uid);
  if (userSessions.length === 0) {
    const created = db.createWaSession(uid, 'Chip Principal');
    userSessions = [created];
  }

  // Prefere sessão conectada em memória e não restrita
  for (const s of userSessions) {
    if (s.status === 'RESTRITO') continue;
    const rt = sessions.get(getSessionKey(uid, s.id));
    if (rt && rt.state === 'CONNECTED' && rt.sock) {
      return s;
    }
  }
  return userSessions.find(s => s.status !== 'RESTRITO') || userSessions[0];
}

function clearRuntimeReconnectTimer(rt) {
  if (rt?.reconnectTimer) {
    clearTimeout(rt.reconnectTimer);
    rt.reconnectTimer = null;
  }
}

const sentByBotMessageIds = new Map();
const pendingIncomingReplies = new Map();

function rememberBotMessageId(messageId) {
  if (!messageId) return;
  const now = Date.now();
  sentByBotMessageIds.set(String(messageId), now);
  if (sentByBotMessageIds.size > 500) {
    for (const [id, ts] of sentByBotMessageIds) {
      if (now - ts > 15 * 60 * 1000) sentByBotMessageIds.delete(id);
    }
  }
}

function isBotMessageId(messageId) {
  if (!messageId) return false;
  return sentByBotMessageIds.has(String(messageId));
}

export function cancelPendingAutoReply(userId, leadId) {
  const key = `${Number(userId)}:${Number(leadId)}`;
  const entry = pendingIncomingReplies.get(key);
  if (entry?.timer) {
    clearTimeout(entry.timer);
  }
  pendingIncomingReplies.delete(key);
}

function extractIncomingText(msg) {
  const m = msg?.message;
  if (!m) return '';
  const unwrapped = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m;
  return String(
    unwrapped.conversation ||
    unwrapped.extendedTextMessage?.text ||
    unwrapped.imageMessage?.caption ||
    unwrapped.videoMessage?.caption ||
    unwrapped.buttonsResponseMessage?.selectedDisplayText ||
    unwrapped.listResponseMessage?.title ||
    unwrapped.templateButtonReplyMessage?.selectedDisplayText ||
    ''
  ).trim();
}

function resolveIncomingPhone(msg) {
  const remoteJid = String(msg?.key?.remoteJid || '');
  if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast' || remoteJid.endsWith('@newsletter')) {
    return { jid: null, phone: null };
  }

  let phoneSource = remoteJid;
  if (remoteJid.endsWith('@lid')) {
    phoneSource = String(msg?.key?.remoteJidAlt || msg?.key?.senderPn || msg?.key?.participant || '');
  }
  const digits = phoneSource.split('@')[0].split(':')[0].replace(/\D/g, '');
  return {
    jid: remoteJid,
    phone: digits.length >= 8 ? digits : null
  };
}

export async function processQueuedAutoReply(userId, chipId, leadId) {
  const uid = Number(userId);
  const sid = Number(chipId);
  const key = `${uid}:${Number(leadId)}`;
  const entry = pendingIncomingReplies.get(key);
  pendingIncomingReplies.delete(key);
  if (!entry || !entry.texts.length) return;

  const combinedText = entry.texts.join('\n').trim();
  const replyJid = entry.jid;
  if (!combinedText || !replyJid) return;

  // Checa novamente antes de chamar OpenAI (caso humano tenha assumido durante o debounce)
  const freshLeadBeforeAi = db.getLeadById(leadId, uid);
  if (!freshLeadBeforeAi || Number(freshLeadBeforeAi.ai_paused) === 1) return;
  if (!db.wasLeadProspected(freshLeadBeforeAi, uid)) return;
  if (db.getSetting('whatsapp_ai_autoreply_enabled', '1', uid) === '0') return;

  // Trava anti-loop definitiva (mensagem repetida / rajada / teto de turnos)
  const loopCheck = detectAntiLoopCondition(uid, freshLeadBeforeAi.id, combinedText);
  if (loopCheck.blocked) {
    db.setLeadAiPaused(freshLeadBeforeAi.id, true, uid);
    console.warn(`🛑 [WA Auto-Reply User #${uid}] Trava anti-loop (${loopCheck.reason}) acionada no lead #${freshLeadBeforeAi.id} — IA pausada automaticamente.`);
    return;
  }

  try {
    const [
      { default: openaiClient },
      { default: memoryManager },
      { default: qualification },
      { default: transbordo }
    ] = await Promise.all([
      import('../ai/openai-client.js'),
      import('../modules/1-inbound-official/memory-manager.js'),
      import('../modules/1-inbound-official/qualification.js'),
      import('../modules/1-inbound-official/transbordo.js')
    ]);

    const historyBefore = memoryManager.getConversationHistory(freshLeadBeforeAi.id, 15, uid);
    const messagesForAi = [
      ...historyBefore,
      { role: 'user', content: combinedText }
    ];

    const aiResponse = await openaiClient.processInboundConversation(messagesForAi, {
      ...freshLeadBeforeAi,
      user_id: uid,
      mode: 'outbound',
      source: freshLeadBeforeAi.source || 'miner_gmn'
    });

    // Checa novamente após resposta da OpenAI (caso humano tenha digitado enquanto a IA pensava)
    const freshLeadAfterAi = db.getLeadById(leadId, uid);
    if (!freshLeadAfterAi || Number(freshLeadAfterAi.ai_paused) === 1) {
      db.addConversationMessage(freshLeadBeforeAi.id, 'user', combinedText, uid);
      return;
    }

    memoryManager.saveTurn(freshLeadAfterAi.id, combinedText, aiResponse.reply_message, uid);

    const updatedLead = qualification.evaluateAndSaveLead(
      freshLeadAfterAi.id,
      aiResponse.extracted_data || {},
      aiResponse.status || freshLeadAfterAi.status,
      uid
    );

    const sendRes = await sendNativeTextMessageForUser(uid, replyJid, aiResponse.reply_message, sid);
    if (!sendRes.success) {
      console.warn(`⚠️ [WA Auto-Reply] Falha ao enviar resposta para lead #${updatedLead.id}: ${sendRes.error}`);
      return;
    }

    console.log(`🤖 [WA Auto-Reply User #${uid} Chip #${sid}] Lead #${updatedLead.id} respondido (status=${updatedLead.status}).`);

    if (updatedLead.status === 'qualified') {
      await transbordo.executeTransbordo(updatedLead);
      // Pausa a IA imediatamente após handoff para o closer assumir sem interferência
      db.setLeadAiPaused(updatedLead.id, true, uid);
      console.log(`✅ [WA Auto-Reply] Lead #${updatedLead.id} qualificado -> transbordo executado e IA pausada para handoff humano.`);
    } else if (updatedLead.status === 'disqualified') {
      db.setLeadAiPaused(updatedLead.id, true, uid);
      console.log(`🛑 [WA Auto-Reply] Lead #${updatedLead.id} desqualificado -> IA pausada automaticamente para não insistir.`);
    }
  } catch (err) {
    console.error(`❌ [WA Auto-Reply User #${uid}] Erro ao processar lead #${leadId}:`, err.message);
  }
}

export function isAutoGreetingMessage(text) {
  const clean = String(text || '').trim();
  if (!clean || clean.length > 480) return false;

  const autoGreetingRegex = /(agrade(?:ce|cemos|[cç][eo])\s+(?:(?:o|a)\s+)?(?:(?:seu|sua)\s+)?(?:contato|mensagem)|obrigad[oa]\s+por\s+entrar\s+em\s+contato|como\s+(podemos|posso)\s+(te\s+|lhe\s+)?ajudar|em\s+que\s+(posso|podemos)\s+ajudar|mensagem\s+autom[aá]tica|resposta\s+autom[aá]tica|atendimento\s+autom[aá]tic[oa]|atendimento\s+personalizado\s+e\s+eficiente|hor[aá]rio\s+de\s+atendimento|no\s+momento\s+n[aã]o\s+estamos|retornaremos\s+em\s+breve|estamos\s+ausentes|aguarde\s+(um\s+momento|nosso\s+atendimento)|logo\s+(um\s+|noss[oa]\s+).*entrar[aá]\s+em\s+contato|seja\s+(?:muito\s+)?bem[- ]vind[oa](?:\s*\(\s*a\s*\))?|(?:vou|vamos)\s+te\s+fazer\s+algumas\s+pergunt(?:as|inhas))/i;
  if (!autoGreetingRegex.test(clean)) return false;

  // Se além da saudação vier uma pergunta humana real ou resposta direta, NÃO descarta
  const humanIntentRegex = /(sim,\s*sou|pode\s+falar|pode\s+perguntar|qual\s+[eé]\s+(a\s+)?(d[uú]vida|pergunta)|quanto\s+custa|me\s+explica|tenho\s+interesse|fala\s+comigo|quem\s+fala)/i;
  if (humanIntentRegex.test(clean)) return false;

  return true;
}

export function isAutomatedBotMenu(text) {
  const clean = String(text || '').trim();
  if (!clean) return false;

  // 1. Emojis de etapa numerada (1️⃣, 2️⃣, 3️⃣...) usados em fluxos de chatbot
  if (/[0-9]\uFE0F?\u20E3/.test(clean)) {
    return true;
  }

  // 2. Comandos clássicos de URA/chatbot no WhatsApp
  const botMenuRegex = /(\b(digite|responda|envie)\s+(apenas\s+)?(o\s+n[uú]mero\s+|com\s+)?\*?[0-9]\*?\b|escolha\s+uma\s+op[cç][aã]o|selecione\s+uma\s+op[cç][aã]o|menu\s+principal|para\s+falar\s+com\s+(um\s+)?atendente|encerrar\s+(o\s+)?atendimento|protocolo\s+de\s+atendimento)/i;
  if (botMenuRegex.test(clean)) {
    return true;
  }

  // 3. Duas ou mais linhas com opções numeradas (*1* - Casa / *2* - Apartamento)
  const lines = clean.split(/\r?\n/);
  let numberedOptions = 0;
  for (const line of lines) {
    if (/^\s*\*?[1-9]\*?\s*[-–—.)\]]\s+\S+/.test(line)) {
      numberedOptions++;
      if (numberedOptions >= 2) return true;
    }
  }

  return false;
}

function normalizeLoopCompare(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim();
}

export function detectAntiLoopCondition(userId, leadId, incomingText, {
  maxRecentReplies10m = 6,
  maxTotalAssistantTurns = 15
} = {}) {
  try {
    const uid = Number(userId);
    const lid = Number(leadId);
    const normIncoming = normalizeLoopCompare(incomingText);

    // 1. Mensagem repetida do contato (ex.: menu/bot travado na mesma pergunta)
    if (normIncoming.length >= 12) {
      const recentUserRows = db.db.prepare(`
        SELECT content
        FROM conversation_history
        WHERE user_id = ? AND lead_id = ? AND role = 'user'
        ORDER BY id DESC
        LIMIT 4
      `).all(uid, lid);

      for (const row of recentUserRows) {
        if (normalizeLoopCompare(row.content) === normIncoming) {
          return { blocked: true, reason: 'repeated_user_message' };
        }
      }
    }

    // 2. Rajada de respostas automáticas em 10 minutos
    const recentAssistantCount = db.db.prepare(`
      SELECT COUNT(*) AS count
      FROM conversation_history
      WHERE user_id = ? AND lead_id = ? AND role = 'assistant'
        AND created_at >= datetime('now', '-10 minutes')
    `).get(uid, lid)?.count || 0;

    if (Number(recentAssistantCount) >= maxRecentReplies10m) {
      return { blocked: true, reason: 'burst_rate_limit' };
    }

    // 3. Teto total de turnos da IA para o mesmo lead (acima disso passa para humano)
    const totalAssistantCount = db.db.prepare(`
      SELECT COUNT(*) AS count
      FROM conversation_history
      WHERE user_id = ? AND lead_id = ? AND role = 'assistant'
    `).get(uid, lid)?.count || 0;

    if (Number(totalAssistantCount) >= maxTotalAssistantTurns) {
      return { blocked: true, reason: 'max_total_turns' };
    }

    return { blocked: false, reason: null };
  } catch {
    return { blocked: false, reason: null };
  }
}

function extractAudioMessageObj(msg) {
  const m = msg?.message;
  if (!m) return null;
  const unwrapped = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m;
  return unwrapped.audioMessage || null;
}

export async function handleIncomingWhatsAppUpsert(userId, chipId, upsert, { debounceMs = 5000 } = {}) {
  const uid = Number(userId);
  const sid = Number(chipId);
  if (!upsert || upsert.type !== 'notify' || !Array.isArray(upsert.messages)) return;

  const owner = db.getUserById(uid);
  if (!owner || !owner.active) return;

  const nowSec = Math.floor(Date.now() / 1000);

  for (const msg of upsert.messages) {
    if (!msg?.key) continue;

    const rawTs = Number(msg.messageTimestamp?.low ?? msg.messageTimestamp ?? 0);
    if (rawTs > 0 && nowSec - rawTs > 180) continue;

    const { jid, phone } = resolveIncomingPhone(msg);
    if (!jid || !phone) continue;

    // 1. Mensagem enviada por "mim" (fromMe)
    if (msg.key.fromMe) {
      if (isBotMessageId(msg.key.id)) continue;

      const lead = db.findLeadByPhone(uid, phone);
      if (lead && db.wasLeadProspected(lead, uid)) {
        cancelPendingAutoReply(uid, lead.id);
        db.setLeadAiPaused(lead.id, true, uid);
        const humanText = extractIncomingText(msg);
        if (humanText) {
          db.addConversationMessage(lead.id, 'assistant', `[Atendimento humano] ${humanText}`, uid, { senderKind: 'human' });
        } else if (extractAudioMessageObj(msg)) {
          db.addConversationMessage(lead.id, 'assistant', '[Atendimento humano] [Áudio enviado pelo celular]', uid, { mediaType: 'audio', senderKind: 'human' });
        }
        console.log(`⏸️ [WA Auto-Reply User #${uid}] IA PAUSADA imediatamente para lead #${lead.id} (${phone}) — resposta humana detectada no celular.`);
      }
      continue;
    }

    // 2. Mensagem recebida de contato externo
    const audioMsgObj = extractAudioMessageObj(msg);
    const text = extractIncomingText(msg);
    if (!text && !audioMsgObj) continue;

    // REGRA ESTRITA: só responde leads prospectados pelo sistema
    const lead = db.findLeadByPhone(uid, phone);
    if (!lead || !db.wasLeadProspected(lead, uid)) continue;

    // Se for áudio recebido: baixa e salva para ouvir na aba Atendimento (não aciona OpenAI às cegas)
    if (audioMsgObj && !text) {
      let mediaUrl = null;
      try {
        const buffer = await downloadMediaMessage(msg, 'buffer', {});
        if (buffer && buffer.length > 0 && buffer.length <= 15 * 1024 * 1024) {
          const fileName = `in_${uid}_${lead.id}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.ogg`;
          fs.writeFileSync(path.join(getUserMediaDir(uid), fileName), buffer);
          mediaUrl = `/api/dashboard/inbox/media/${fileName}`;
        }
      } catch (dlErr) {
        console.warn(`⚠️ [WA Audio] Não foi possível baixar áudio do lead #${lead.id}: ${dlErr.message}`);
      }
      db.addConversationMessage(lead.id, 'user', '[Áudio recebido]', uid, {
        mediaUrl,
        mediaType: 'audio',
        senderKind: 'lead'
      });
      console.log(`🎤 [WA Inbox User #${uid}] Áudio recebido salvo para lead #${lead.id} (${phone}).`);
      continue;
    }

    // Ignora saudações automáticas do WhatsApp Business (evita robô falando com robô)
    if (isAutoGreetingMessage(text)) {
      console.log(`⏭️ [WA Auto-Reply User #${uid}] Saudação automática ignorada para lead #${lead.id} (${phone}): "${text.slice(0, 70)}"`);
      continue;
    }

    // Detecta menu/fluxo de chatbot (ex.: 1️⃣, *1* - Casa / *2* - Apartamento) e pausa a IA na hora
    if (isAutomatedBotMenu(text)) {
      cancelPendingAutoReply(uid, lead.id);
      db.setLeadAiPaused(lead.id, true, uid);
      console.warn(`🛑 [WA Auto-Reply User #${uid}] Menu/bot automático detectado no lead #${lead.id} (${phone}) — IA pausada automaticamente: "${text.slice(0, 70)}"`);
      continue;
    }

    if (Number(lead.ai_paused) === 1) continue;
    if (db.getSetting('whatsapp_ai_autoreply_enabled', '1', uid) === '0') continue;

    const key = `${uid}:${lead.id}`;
    const existing = pendingIncomingReplies.get(key);
    if (existing) {
      clearTimeout(existing.timer);
      existing.texts.push(text);
      existing.jid = jid;
      existing.timer = setTimeout(() => {
        processQueuedAutoReply(uid, sid, lead.id).catch(() => {});
      }, debounceMs);
    } else {
      const entry = {
        jid,
        texts: [text],
        timer: setTimeout(() => {
          processQueuedAutoReply(uid, sid, lead.id).catch(() => {});
        }, debounceMs)
      };
      pendingIncomingReplies.set(key, entry);
    }
  }
}

function closeSocketSafely(sock) {
  if (!sock) return;
  try {
    sock.ev?.removeAllListeners?.('connection.update');
    sock.ev?.removeAllListeners?.('creds.update');
    sock.ev?.removeAllListeners?.('messages.upsert');
    sock.end(undefined);
  } catch (_) {}
}

/**
 * Inicializa em background apenas sessões com credenciais salvas, dono ativo e não restritas
 */
export async function initPersistedWhatsAppSessions() {
  try {
    const allSessions = db.getAllWaSessions();
    for (const s of allSessions) {
      if (!s.user_active || s.status === 'RESTRITO') continue;
      const fullDir = getSessionFullAuthDir(s.user_id, s.id);
      if (fs.existsSync(path.join(fullDir, 'creds.json'))) {
        initNativeWhatsAppForSession(s.user_id, s.id).catch(err => {
          console.warn(`⚠️ [SessionPool] Reconexão automática ${getSessionKey(s.user_id, s.id)}: ${err.message}`);
        });
      }
    }
  } catch (err) {
    console.warn(`⚠️ [SessionPool] Erro ao inicializar sessões persistidas: ${err.message}`);
  }
}

/**
 * Marca um chip como RESTRITO no SQLite e encerra seu socket na SessionPool
 */
export function markSessionRestricted(userId, chipId, reason = 'Restrição detectada pela Meta/WhatsApp') {
  const uid = Number(userId);
  const sid = Number(chipId);
  const key = getSessionKey(uid, sid);
  const rt = sessions.get(key);

  if (rt) {
    clearRuntimeReconnectTimer(rt);
    if (rt.sock) {
      const activeSock = rt.sock;
      rt.sock = null;
      closeSocketSafely(activeSock);
    }
    rt.state = 'RESTRITO';
    rt.qrCodeDataUrl = null;
    rt.qrRaw = null;
    rt.isInitializing = false;
  }

  db.updateWaSession(sid, uid, { status: 'RESTRITO' });
  console.warn(`⛔ [SessionPool] Chip ${key} marcado como RESTRITO: ${reason}`);
  emitSessionUpdate(uid, sid, { restrictedReason: reason });
}

/**
 * Inicializa uma instância Baileys isolada em /data/wa_sessions/user_{user_id}/chip_{chip_id}
 */
export async function initNativeWhatsAppForSession(userId, sessionId = null, { forceRestart = false } = {}) {
  const sessionRow = resolveSessionForUser(userId, sessionId);
  const uid = Number(sessionRow.user_id);
  const sid = Number(sessionRow.id);
  const rt = getOrCreateRuntime(sessionRow);

  clearRuntimeReconnectTimer(rt);

  if (sessionRow.status === 'RESTRITO' && !forceRestart) {
    rt.state = 'RESTRITO';
    emitSessionUpdate(uid, sid);
    return rt.sock;
  }

  if (forceRestart && rt.sock) {
    const oldSock = rt.sock;
    rt.sock = null;
    closeSocketSafely(oldSock);
    rt.isInitializing = false;
    rt.qrCodeDataUrl = null;
    rt.qrRaw = null;
    rt.reconnectAttempts = 0;
  }

  if (!forceRestart && rt.sock && (rt.state === 'CONNECTED' || rt.state === 'QR_READY' || rt.state === 'CONNECTING')) {
    return rt.sock;
  }

  if (rt.isInitializing) {
    return rt.sock;
  }
  rt.isInitializing = true;

  const fullAuthDir = getSessionFullAuthDir(uid, sid);

  try {
    if (!fs.existsSync(fullAuthDir)) {
      fs.mkdirSync(fullAuthDir, { recursive: true });
    }

    const { state, saveCreds } = await useMultiFileAuthState(fullAuthDir);
    let version = [2, 3000, 1015901307];
    try {
      const v = await fetchLatestBaileysVersion();
      if (v?.version) version = v.version;
    } catch (_) {}

    rt.state = 'CONNECTING';
    rt.qrCodeDataUrl = null;
    rt.qrRaw = null;
    db.updateWaSession(sid, uid, { status: 'CONNECTING' });
    emitSessionUpdate(uid, sid);

    const sock = makeWASocket({
      version,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      auth: state,
      browser: [`Legado SDR #${sid}`, 'Chrome', '124.0.0'],
      generateHighQualityLinkPreview: true
    });

    rt.sock = sock;
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('messages.upsert', (upsert) => {
      if (rt.sock !== sock) return;
      handleIncomingWhatsAppUpsert(uid, sid, upsert).catch(err => {
        console.warn(`⚠️ [WA Auto-Reply ${rt.key}] Erro no evento messages.upsert: ${err.message}`);
      });
    });

    sock.ev.on('connection.update', async (update) => {
      if (rt.sock !== sock) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        rt.state = 'QR_READY';
        rt.qrRaw = qr;
        try {
          rt.qrCodeDataUrl = await QRCode.toDataURL(qr, { margin: 3, scale: 8 });
        } catch {
          rt.qrCodeDataUrl = null;
        }
        db.updateWaSession(sid, uid, { status: 'QR_READY' });
        console.log(`📱 [SessionPool] QR Code pronto para chip ${rt.key} (${rt.sessionName})`);
        emitSessionUpdate(uid, sid);
      }

      if (connection === 'open') {
        rt.state = 'CONNECTED';
        rt.wasConnected = true;
        rt.qrCodeDataUrl = null;
        rt.qrRaw = null;
        rt.connectedUserNumber = sock.user?.id ? sock.user.id.split(':')[0].replace(/\D/g, '') : 'Conectado';
        rt.reconnectAttempts = 0;

        db.updateWaSession(sid, uid, {
          status: 'CONNECTED',
          phone_number: rt.connectedUserNumber,
          last_connected_at: new Date().toISOString()
        });

        console.log(`✅ [SessionPool] Chip ${rt.key} (${rt.sessionName}) conectado: +${rt.connectedUserNumber}`);
        emitSessionUpdate(uid, sid);

        setTimeout(() => {
          revalidateOfflineLeadsForUser(uid, sid).catch(err => {
            console.warn(`⚠️ [SessionPool] Aviso revalidação ${rt.key}: ${err.message}`);
          });
        }, 3500);
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const wasConnectedBefore = rt.wasConnected;

        rt.sock = null;
        rt.qrCodeDataUrl = null;
        rt.qrRaw = null;
        rt.isInitializing = false;

        // Apenas HTTP 403 (forbidden/ban real) marca o chip como RESTRITO.
        // Código 428 no Baileys é connectionClosed (queda comum de rede/socket) e deve reconectar sozinho!
        if (statusCode === 403) {
          markSessionRestricted(uid, sid, `Restrição/Forbidden código 403`);
          return;
        }

        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        rt.state = 'DISCONNECTED';
        rt.connectedUserNumber = null;
        rt.wasConnected = false;
        db.updateWaSession(sid, uid, { status: 'DISCONNECTED', phone_number: null });
        emitSessionUpdate(uid, sid);

        const currentUser = db.getUserById(uid);
        const currentChip = db.getWaSessionById(sid, uid);
        if (!currentUser || !currentUser.active || !currentChip || currentChip.status === 'RESTRITO') {
          return;
        }

        if (shouldReconnect) {
          if (rt.reconnectAttempts < 12) {
            rt.reconnectAttempts++;
            clearRuntimeReconnectTimer(rt);
            const delayMs = statusCode === DisconnectReason.restartRequired ? 1000 : (rt.reconnectAttempts <= 3 ? 3500 : 10000);
            console.log(`🔄 [SessionPool] Reconectando chip ${rt.key} após código ${statusCode || 'desconhecido'} (tentativa ${rt.reconnectAttempts}/12 em ${delayMs / 1000}s)...`);
            rt.reconnectTimer = setTimeout(() => {
              rt.reconnectTimer = null;
              if (db.getWaSessionById(sid, uid)) {
                initNativeWhatsAppForSession(uid, sid).catch(() => {});
              }
            }, delayMs);
          }
        } else {
          try {
            fs.rmSync(fullAuthDir, { recursive: true, force: true });
          } catch (_) {}
        }
      }
    });

    rt.isInitializing = false;
    return sock;
  } catch (error) {
    rt.isInitializing = false;
    rt.state = 'DISCONNECTED';
    db.updateWaSession(sid, uid, { status: 'DISCONNECTED' });
    emitSessionUpdate(uid, sid, { error: error.message });
    throw error;
  }
}

/**
 * Desconecta e limpa credenciais apenas da sessão pertencente ao userId
 */
export async function disconnectNativeWhatsAppForSession(userId, sessionId = null) {
  const sessionRow = resolveSessionForUser(userId, sessionId);
  const uid = Number(sessionRow.user_id);
  const sid = Number(sessionRow.id);
  const rt = getOrCreateRuntime(sessionRow);
  const fullAuthDir = getSessionFullAuthDir(uid, sid);

  try {
    clearRuntimeReconnectTimer(rt);
    if (rt.sock) {
      const activeSock = rt.sock;
      rt.sock = null;
      closeSocketSafely(activeSock);
    }
    rt.state = 'DISCONNECTED';
    rt.wasConnected = false;
    rt.qrCodeDataUrl = null;
    rt.qrRaw = null;
    rt.connectedUserNumber = null;
    rt.reconnectAttempts = 0;
    rt.isInitializing = false;

    db.updateWaSession(sid, uid, { status: 'DISCONNECTED', phone_number: null });

    if (fs.existsSync(fullAuthDir)) {
      fs.rmSync(fullAuthDir, { recursive: true, force: true });
    }
    emitSessionUpdate(uid, sid);
    return { success: true, message: 'WhatsApp desconectado e credenciais removidas.' };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Exclui explicitamente um chip: encerra socket Baileys, faz rm -rf na pasta isolada e remove do SQLite
 */
export async function deleteSessionForUser(userId, sessionId) {
  const uid = Number(userId);
  const sid = Number(sessionId);
  const existing = db.getWaSessionById(sid, uid);
  if (!existing) {
    throw new Error('Sessão de WhatsApp não encontrada para este usuário.');
  }

  const key = getSessionKey(uid, sid);
  const rt = sessions.get(key);
  if (rt) {
    clearRuntimeReconnectTimer(rt);
    if (rt.sock) {
      const activeSock = rt.sock;
      rt.sock = null;
      closeSocketSafely(activeSock);
    }
    sessions.delete(key);
  }

  const fullAuthDir = getSessionFullAuthDir(uid, sid);
  if (fs.existsSync(fullAuthDir)) {
    fs.rmSync(fullAuthDir, { recursive: true, force: true });
  }

  db.deleteWaSession(sid, uid);
  waEventBus.emit(getSessionEventChannel(uid, sid), {
    deleted: true,
    userId: uid,
    chipId: sid,
    sessionKey: key,
    state: 'DELETED',
    connected: false,
    qr: null
  });

  return { success: true, deletedChipId: sid, removedDir: fullAuthDir };
}

export function isNativeConnectedForUser(userId, sessionId = null) {
  try {
    if (sessionId) {
      const sessionRow = resolveSessionForUser(userId, sessionId);
      const rt = sessions.get(getSessionKey(userId, sessionRow.id));
      return Boolean(rt && rt.state === 'CONNECTED' && rt.sock && sessionRow.status !== 'RESTRITO');
    }
    return getConnectedSessionsForUser(userId).length > 0;
  } catch {
    return false;
  }
}

export function getConnectedSessionsForUser(userId) {
  const uid = Number(userId);
  const activeRows = db.getActiveWaSessionsByUser(uid);
  return activeRows.filter(row => {
    const rt = sessions.get(getSessionKey(uid, row.id));
    return Boolean(rt && rt.state === 'CONNECTED' && rt.sock);
  });
}

export function getNativeStatusForUser(userId, sessionId = null) {
  const uid = Number(userId);
  const user = db.getUserById(uid);
  const mappedSessions = db.getWaSessionsByUser(uid).map(s => {
    const rt = sessions.get(getSessionKey(uid, s.id));
    const effectiveState = s.status === 'RESTRITO'
      ? 'RESTRITO'
      : (rt?.state || 'DISCONNECTED');
    return {
      id: s.id,
      session_name: s.session_name,
      auth_dir: s.auth_dir,
      phone_number: rt?.connectedUserNumber || s.phone_number || null,
      state: effectiveState,
      connected: Boolean(rt && effectiveState === 'CONNECTED' && rt.sock)
    };
  });

  let target = null;
  if (sessionId) {
    target = mappedSessions.find(s => Number(s.id) === Number(sessionId)) || null;
  }
  if (!target) {
    target = mappedSessions.find(s => s.connected) || mappedSessions[0] || null;
  }

  const targetRt = target ? sessions.get(getSessionKey(uid, target.id)) : null;
  const targetState = target?.state || targetRt?.state || 'DISCONNECTED';

  return {
    state: targetState,
    connected: Boolean(target?.connected),
    qrCode: targetState === 'QR_READY' ? (targetRt?.qrCodeDataUrl || null) : null,
    user: target?.phone_number || targetRt?.connectedUserNumber || null,
    activeSession: target,
    sessions: mappedSessions,
    maxChips: user ? Number(user.max_chips) : 1
  };
}

export function getNativeQrCodeForUser(userId, sessionId = null) {
  const status = getNativeStatusForUser(userId, sessionId);
  return status.qrCode;
}

export function normalizePhoneForWhatsApp(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, '');
  if (digits.length < 8) return null;
  if (digits.startsWith('0')) digits = digits.substring(1);

  if (!digits.startsWith('55')) {
    if (digits.length === 8 || digits.length === 9) {
      digits = `5511${digits}`;
    } else if (digits.length === 10 || digits.length === 11) {
      digits = `55${digits}`;
    }
  }
  return digits;
}

export async function checkNumberOnWhatsAppForUser(userId, phone, sessionId = null) {
  let sessionRow;
  try {
    sessionRow = resolveSessionForUser(userId, sessionId);
  } catch (err) {
    return { exists: false, connected: false, isOffline: true, error: err.message };
  }

  const rt = sessions.get(getSessionKey(userId, sessionRow.id));
  if (!rt || !rt.sock || rt.state !== 'CONNECTED') {
    return {
      exists: false,
      connected: false,
      isOffline: true,
      error: 'WhatsApp local não conectado. Conecte pelo QR Code primeiro.'
    };
  }

  const sock = rt.sock;
  const clean = normalizePhoneForWhatsApp(phone);
  if (!clean || clean.length < 10) {
    return { exists: false, isOffline: false, error: 'Telefone inválido ou curto demais' };
  }

  const jid1 = `${clean}@s.whatsapp.net`;
  try {
    const res1 = await sock.onWhatsApp(jid1);
    if (res1 && res1.length > 0 && res1[0].exists) {
      return { exists: true, isOffline: false, number: clean, jid: res1[0].jid };
    }

    if (clean.startsWith('55') && clean.length === 13 && clean[4] === '9') {
      const without9 = clean.slice(0, 4) + clean.slice(5);
      const res2 = await sock.onWhatsApp(`${without9}@s.whatsapp.net`);
      if (res2 && res2.length > 0 && res2[0].exists) {
        return { exists: true, isOffline: false, number: without9, jid: res2[0].jid };
      }
    } else if (clean.startsWith('55') && clean.length === 12 && ['6', '7', '8', '9'].includes(clean[4])) {
      const with9 = clean.slice(0, 4) + '9' + clean.slice(4);
      const res3 = await sock.onWhatsApp(`${with9}@s.whatsapp.net`);
      if (res3 && res3.length > 0 && res3[0].exists) {
        return { exists: true, isOffline: false, number: with9, jid: res3[0].jid };
      }
    }

    return { exists: false, isOffline: false, number: clean, jid: null };
  } catch (err) {
    return { exists: false, isOffline: false, error: err.message, number: clean, jid: null };
  }
}

export async function checkWhatsappNumbersForUser(userId, phonesArray = [], sessionId = null) {
  if (!isNativeConnectedForUser(userId, sessionId)) {
    return phonesArray.map(phone => ({
      phone: String(phone).replace(/\D/g, ''),
      exists: false,
      isOffline: true,
      error: 'WhatsApp local não conectado'
    }));
  }

  const results = [];
  for (const phone of phonesArray) {
    const check = await checkNumberOnWhatsAppForUser(userId, phone, sessionId);
    results.push({
      phone: String(phone).replace(/\D/g, ''),
      exists: Boolean(check.exists),
      jid: check.jid || null,
      error: check.error || null,
      isOffline: Boolean(check.isOffline)
    });
  }
  return results;
}

export async function revalidateOfflineLeadsForUser(userId, sessionId = null) {
  const uid = Number(userId);
  if (!isNativeConnectedForUser(uid, sessionId)) {
    return { success: false, error: 'WhatsApp não está conectado' };
  }

  try {
    const leadsToRecheck = db.db.prepare(`
      SELECT id, phone, phone_type, status, is_whatsapp_active
      FROM leads
      WHERE user_id = ?
        AND phone IS NOT NULL
        AND (is_whatsapp_active IS NULL OR is_whatsapp_active = 0 OR status = 'no_whatsapp')
      ORDER BY id DESC
      LIMIT 100
    `).all(uid);

    if (!leadsToRecheck || leadsToRecheck.length === 0) {
      return { success: true, count: 0 };
    }

    let activeCount = 0;
    let noWaCount = 0;

    const updateActiveStmt = db.db.prepare(`
      UPDATE leads
      SET is_whatsapp_active = 1,
          status = CASE WHEN status = 'no_whatsapp' OR status = 'new' THEN 'in_qualification' ELSE status END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?
    `);

    const updateNoWaStmt = db.db.prepare(`
      UPDATE leads
      SET is_whatsapp_active = 0,
          status = 'no_whatsapp',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?
    `);

    for (const lead of leadsToRecheck) {
      if (!isNativeConnectedForUser(uid, sessionId)) break;
      try {
        const check = await checkNumberOnWhatsAppForUser(uid, lead.phone, sessionId);
        if (check.exists) {
          updateActiveStmt.run(lead.id, uid);
          activeCount++;
        } else if (!check.isOffline) {
          updateNoWaStmt.run(lead.id, uid);
          noWaCount++;
        }
      } catch (_) {}
      await new Promise(resolve => setTimeout(resolve, 300));
    }

    return { success: true, activeCount, noWaCount, total: leadsToRecheck.length };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function extractErrorStatusCode(error) {
  return Number(
    error?.output?.statusCode ||
    error?.data?.statusCode ||
    error?.statusCode ||
    error?.status ||
    0
  ) || null;
}

export async function sendNativeTextMessageForUser(userId, phone, text, sessionId = null) {
  const sessionRow = resolveSessionForUser(userId, sessionId);
  const uid = Number(sessionRow.user_id);
  const sid = Number(sessionRow.id);
  const rt = sessions.get(getSessionKey(uid, sid));

  if (sessionRow.status === 'RESTRITO') {
    return {
      success: false,
      statusCode: 403,
      isRestriction: true,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      error: `Chip "${sessionRow.session_name}" está marcado como RESTRITO.`
    };
  }

  if (!rt || !rt.sock || rt.state !== 'CONNECTED') {
    return {
      success: false,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      error: 'WhatsApp não está conectado. Escaneie o QR Code no painel.'
    };
  }

  try {
    let jid;
    if (typeof phone === 'string' && phone.includes('@')) {
      jid = phone;
    } else {
      const clean = normalizePhoneForWhatsApp(phone);
      if (!clean || clean.length < 10) {
        throw new Error(`Número de WhatsApp inválido: "${phone}"`);
      }
      const check = await checkNumberOnWhatsAppForUser(uid, clean, sid).catch(() => null);
      jid = check?.exists && check.jid ? check.jid : `${clean}@s.whatsapp.net`;
    }

    const result = await rt.sock.sendMessage(jid, { text });
    if (result?.key?.id) {
      rememberBotMessageId(result.key.id);
    }
    return {
      success: true,
      data: result,
      recipient: phone,
      jid,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      messageId: result?.key?.id
    };
  } catch (error) {
    const statusCode = extractErrorStatusCode(error);
    const msg = String(error?.message || '');
    // Só marca como restrição da Meta em 403 ou erro explícito de bloqueio/banimento (428 é queda normal de socket)
    const isRestriction =
      statusCode === 403 ||
      /forbidden|banned|blocked|restric|restriç/i.test(msg);

    return {
      success: false,
      statusCode,
      isRestriction,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      error: `Falha ao enviar mensagem WhatsApp: ${error.message}`
    };
  }
}

export async function sendSdrAlert(leadData) {
  const userId = leadData.user_id || db.getAdminUserId();
  const owner = db.getUserById(userId);
  const configuredPhone = db.getSetting('sdr_notification_phone', null, userId) || '';
  const sdrPhone = String(configuredPhone).replace(/\D/g, '');
  if (!sdrPhone) {
    return {
      success: false,
      error: 'WhatsApp do SDR não configurado. Defina o número nas Configurações do painel.'
    };
  }

  const companyBrand = db.getSetting('company_name', null, userId)
    || (Number(userId) === db.getAdminUserId() ? 'LEGADO SDR' : 'SDR IA');

  const leadPhone = leadData.phone ? `+${leadData.phone}` : 'Não informado no chat';
  const directLink = leadData.source === 'inbound_official' && String(leadData.identifier).startsWith('@')
    ? `https://instagram.com/${String(leadData.identifier).replace('@', '')}`
    : (leadData.phone ? `https://wa.me/${String(leadData.phone).replace(/\D/g, '')}` : 'N/A');

  const alertMessage =
`*NOVO LEAD QUALIFICADO — ${companyBrand.toUpperCase()}*

*Nome:* ${leadData.name || 'Em aberto'}
*Empresa:* ${leadData.company_name || 'Em aberto'}
*Nicho:* ${leadData.niche || 'Geral'}
*Faturamento Declarado:* ${leadData.revenue_range || 'Em validação'}
*Contato:* ${leadPhone}
*Origem:* ${leadData.source} (${leadData.identifier})

*Diagnostico da IA:*
_${leadData.ai_summary || 'Lead pronto para fechamento e agendamento de call estrategica.'}_

*Abrir Conversa Direta:*
${directLink}`;

  return sendNativeTextMessageForUser(userId, sdrPhone, alertMessage);
}

export async function sendCloserAlert(leadData, overridePhone = null) {
  const userId = leadData.user_id || db.getAdminUserId();
  const configuredPhone = overridePhone || db.getSetting('closer_whatsapp_phone', null, userId) || '';
  const closerPhone = String(configuredPhone).replace(/\D/g, '');
  if (!closerPhone) {
    return {
      success: false,
      error: 'WhatsApp do Closer não configurado. Defina o número nas Configurações do painel.'
    };
  }

  const companyBrand = db.getSetting('company_name', null, userId)
    || (Number(userId) === db.getAdminUserId() ? 'LEGADO PERFORMANCE' : 'SDR IA');
  const leadPhone = leadData.phone ? `+${String(leadData.phone).replace(/\D/g, '')}` : 'Não informado';
  const cleanDigits = leadData.phone ? String(leadData.phone).replace(/\D/g, '') : '';
  const directLink = cleanDigits ? `https://wa.me/${cleanDigits}` : 'N/A';

  let lastSnippet = '';
  try {
    const hist = db.getConversationHistory(leadData.id, 4, userId);
    if (hist.length > 0) {
      lastSnippet = hist
        .map(m => `${m.role === 'assistant' ? 'Amanda' : 'Lead'}: ${String(m.content).slice(0, 180)}`)
        .join('\n');
    }
  } catch (_) {}

  const alertMessage =
`*PASSAGEM PARA CLOSER — ${companyBrand.toUpperCase()}*

*Empresa:* ${leadData.company_name || leadData.name || 'Em aberto'}
*Contato:* ${leadData.name || 'Responsável'} (${leadPhone})
*Nicho:* ${leadData.niche || 'Geral'}
*Faturamento / Porte:* ${leadData.revenue_range || 'A confirmar na call'}
*Status:* ${leadData.status || 'qualified'}

*Resumo / Dor Identificada:*
_${leadData.ai_summary || 'Lead demonstrou interesse e pediu sequência com o especialista.'}_
${lastSnippet ? `\n*Últimas mensagens:*\n${lastSnippet}\n` : ''}
*Chamar Lead no WhatsApp:*
${directLink}`;

  return sendNativeTextMessageForUser(userId, closerPhone, alertMessage);
}

export async function sendNativeAudioMessageForUser(userId, phone, audioBuffer, { mimeType = 'audio/webm', sessionId = null } = {}) {
  const sessionRow = resolveSessionForUser(userId, sessionId);
  const uid = Number(sessionRow.user_id);
  const sid = Number(sessionRow.id);
  const rt = sessions.get(getSessionKey(uid, sid));

  if (sessionRow.status === 'RESTRITO') {
    return {
      success: false,
      statusCode: 403,
      isRestriction: true,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      error: `Chip "${sessionRow.session_name}" está marcado como RESTRITO.`
    };
  }

  if (!rt || !rt.sock || rt.state !== 'CONNECTED') {
    return {
      success: false,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      error: 'WhatsApp não está conectado. Escaneie o QR Code no painel.'
    };
  }

  try {
    let jid;
    if (typeof phone === 'string' && phone.includes('@')) {
      jid = phone;
    } else {
      const clean = normalizePhoneForWhatsApp(phone);
      if (!clean || clean.length < 10) {
        throw new Error(`Número de WhatsApp inválido: "${phone}"`);
      }
      const check = await checkNumberOnWhatsAppForUser(uid, clean, sid).catch(() => null);
      jid = check?.exists && check.jid ? check.jid : `${clean}@s.whatsapp.net`;
    }

    const lowerMime = String(mimeType || 'audio/webm').toLowerCase();
    let inputExt = 'webm';
    if (lowerMime.includes('ogg')) inputExt = 'ogg';
    else if (lowerMime.includes('mp4') || lowerMime.includes('m4a')) inputExt = 'm4a';
    else if (lowerMime.includes('mpeg') || lowerMime.includes('mp3')) inputExt = 'mp3';
    else if (lowerMime.includes('wav')) inputExt = 'wav';

    const oggBuffer = await convertAudioBufferToOggOpus(audioBuffer, inputExt);
    const fileName = `out_${uid}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.ogg`;
    fs.writeFileSync(path.join(getUserMediaDir(uid), fileName), oggBuffer);

    const result = await rt.sock.sendMessage(jid, {
      audio: oggBuffer,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true
    });
    if (result?.key?.id) {
      rememberBotMessageId(result.key.id);
    }

    return {
      success: true,
      mediaUrl: `/api/dashboard/inbox/media/${fileName}`,
      recipient: phone,
      jid,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      messageId: result?.key?.id
    };
  } catch (error) {
    const statusCode = extractErrorStatusCode(error);
    return {
      success: false,
      statusCode,
      sessionId: sid,
      sessionName: sessionRow.session_name,
      error: `Falha ao enviar áudio WhatsApp: ${error.message}`
    };
  }
}

class WhatsAppBaileysClient {
  initPersistedWhatsAppSessions() {
    return initPersistedWhatsAppSessions();
  }

  initForUser(userId, sessionId = null, opts = {}) {
    return initNativeWhatsAppForSession(userId, sessionId, opts);
  }

  disconnectForUser(userId, sessionId = null) {
    return disconnectNativeWhatsAppForSession(userId, sessionId);
  }

  deleteSessionForUser(userId, sessionId) {
    return deleteSessionForUser(userId, sessionId);
  }

  markSessionRestricted(userId, sessionId, reason) {
    return markSessionRestricted(userId, sessionId, reason);
  }

  getStatusForUser(userId, sessionId = null) {
    return getNativeStatusForUser(userId, sessionId);
  }

  getQrCodeForUser(userId, sessionId = null) {
    return getNativeQrCodeForUser(userId, sessionId);
  }

  isConnectedForUser(userId, sessionId = null) {
    return isNativeConnectedForUser(userId, sessionId);
  }

  getConnectedSessionsForUser(userId) {
    return getConnectedSessionsForUser(userId);
  }

  sendTextMessageForUser(userId, recipientPhone, messageText, sessionId = null) {
    return sendNativeTextMessageForUser(userId, recipientPhone, messageText, sessionId);
  }

  sendAudioMessageForUser(userId, recipientPhone, audioBuffer, options = {}) {
    return sendNativeAudioMessageForUser(userId, recipientPhone, audioBuffer, options);
  }

  sendSdrAlert(leadData) {
    return sendSdrAlert(leadData);
  }

  sendCloserAlert(leadData, overridePhone = null) {
    return sendCloserAlert(leadData, overridePhone);
  }

  checkWhatsappNumbersForUser(userId, phonesArray = [], sessionId = null) {
    return checkWhatsappNumbersForUser(userId, phonesArray, sessionId);
  }
}

export const whatsappClient = new WhatsAppBaileysClient();
export default whatsappClient;
