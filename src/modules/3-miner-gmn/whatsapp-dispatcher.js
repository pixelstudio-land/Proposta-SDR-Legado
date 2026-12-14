import db from '../../database/db.js';
import {
  sendNativeTextMessageForUser,
  isNativeConnectedForUser,
  getConnectedSessionsForUser,
  markSessionRestricted
} from '../../integrations/whatsapp-client.js';

/**
 * Converte Date UTC para componentes do horário de Brasília (UTC-3)
 */
export function getBrasiliaTimeParts(now = new Date()) {
  const brMs = now.getTime() - 3 * 60 * 60 * 1000;
  const br = new Date(brMs);
  const year = br.getUTCFullYear();
  const month = String(br.getUTCMonth() + 1).padStart(2, '0');
  const day = String(br.getUTCDate()).padStart(2, '0');
  const hour = br.getUTCHours();
  const minute = br.getUTCMinutes();
  const dayOfWeek = br.getUTCDay(); // 0=Dom, 1=Seg, ..., 5=Sex, 6=Sáb
  return {
    dateKey: `${year}-${month}-${day}`,
    dayOfWeek,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute
  };
}

export function parseTimeToMinutes(hhmm = '09:00', fallbackMinutes = 540) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallbackMinutes;
  const h = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  const min = Math.min(59, Math.max(0, parseInt(m[2], 10)));
  return h * 60 + min;
}

export function parseScheduleDays(daysStr = '1,2,3,4,5') {
  const parsed = String(daysStr || '1,2,3,4,5')
    .split(',')
    .map(x => parseInt(x.trim(), 10))
    .filter(n => !Number.isNaN(n) && n >= 0 && n <= 6);
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [1, 2, 3, 4, 5];
}

export function formatScheduleDaysLabel(daysStr = '1,2,3,4,5') {
  const norm = parseScheduleDays(daysStr).sort().join(',');
  if (norm === '1,2,3,4,5') return 'Seg–Sex';
  if (norm === '1,2,3,4,5,6') return 'Seg–Sáb';
  if (norm === '0,1,2,3,4,5,6') return 'Todos os dias';
  const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return parseScheduleDays(daysStr).map(d => names[d]).join(', ');
}

export function isWithinDispatchSchedule({
  scheduleStart = '09:00',
  scheduleEnd = '18:00',
  scheduleDays = '1,2,3,4,5'
} = {}, now = new Date()) {
  const parts = getBrasiliaTimeParts(now);
  const allowedDays = parseScheduleDays(scheduleDays);
  if (!allowedDays.includes(parts.dayOfWeek)) return false;

  const startMin = parseTimeToMinutes(scheduleStart, 9 * 60);
  const endMin = parseTimeToMinutes(scheduleEnd, 18 * 60);
  return parts.minutesOfDay >= startMin && parts.minutesOfDay < endMin;
}

/**
 * Formata dinamicamente o template de disparo frio de WhatsApp substituindo todas as variáveis contextuais
 */
export function formatTemplateMessage(template, lead) {
  if (!template) return '';

  const company = lead.company_name || lead.name || 'sua empresa';
  const name = lead.name || 'tudo bem';

  let niche = lead.niche || 'seu segmento';
  if (niche.includes(',')) niche = niche.split(',')[0].trim();

  let address = '';
  let city = 'sua região';
  let rating = '5.0';
  let reviews = 'várias';

  if (lead.ai_summary) {
    const matchAddr = lead.ai_summary.match(/Minerado GMN:\s*([^|]+)/i);
    if (matchAddr && matchAddr[1]) address = matchAddr[1].trim();

    const matchRating = lead.ai_summary.match(/Avaliação:\s*([\d,\.]+)\s*★?(?:\s*\(([\d\.]+)\s*avaliações\))?/i);
    if (matchRating) {
      if (matchRating[1]) rating = matchRating[1].trim();
      if (matchRating[2]) reviews = matchRating[2].trim();
    }
  }

  if (address) {
    const matchUf = address.match(/(?:,\s*|\s+)([^,0-9\-\n]+?)\s*-\s*([A-Za-z]{2})\b/);
    if (matchUf && matchUf[1] && matchUf[2]) {
      city = `${matchUf[1].trim()} - ${matchUf[2].toUpperCase()}`;
    } else {
      const cepMatch = address.match(/(?:,\s*|\s+)([^,0-9]+?)(?:,\s*|\s+)\d{5}-\d{3}/);
      if (cepMatch && cepMatch[1]) {
        city = cepMatch[1].trim();
      }
    }
  } else if (lead.niche && lead.niche.includes('cidade')) {
    city = lead.niche.split('cidade')[1].trim();
  }

  const brHour = getBrasiliaTimeParts().hour;
  let saudacao = 'Olá';
  if (brHour >= 5 && brHour < 12) {
    saudacao = 'Bom dia';
  } else if (brHour >= 12 && brHour < 18) {
    saudacao = 'Boa tarde';
  } else {
    saudacao = 'Boa noite';
  }

  return template
    .replace(/{empresa}/gi, company)
    .replace(/{nome}/gi, name)
    .replace(/{cidade}/gi, city)
    .replace(/{nicho}/gi, niche)
    .replace(/{nota}/gi, rating)
    .replace(/{avaliacoes}/gi, reviews)
    .replace(/{saudacao}/gi, saudacao);
}

class TenantWhatsAppDispatcher {
  constructor(userId) {
    this.userId = Number(userId);
    this.isRunning = false;
    this.timerId = null;

    this.lastSentAt = null;
    this.nextRunAt = null;
    this.currentLead = null;
    this.lastError = null;
    this.waitingReason = null;
    this.roundRobinCursor = 0;
    this.lastChipUsed = null;

    this.defaultTemplate =
`{saudacao}, tudo bem? Vi a {empresa} aqui no Google ({nota} ★ com {avaliacoes} avaliações) em {cidade} e gostei muito do posicionamento de vocês.

Acompanho empresas de {nicho} e ajudamos negócios a gerar mais pedidos de orçamento e organizar o comercial sem depender só de indicação.

Faz sentido eu te mostrar rapidinho como funciona?`;

    this.syncSettingsFromDb();
  }

  syncSettingsFromDb() {
    const savedMinDelay = db.getSetting('whatsapp_min_delay', null, this.userId);
    const savedMaxDelay = db.getSetting('whatsapp_max_delay', null, this.userId);
    const savedDailyLimit = db.getSetting('whatsapp_daily_limit', null, this.userId);
    const savedStart = db.getSetting('whatsapp_schedule_start', null, this.userId);
    const savedEnd = db.getSetting('whatsapp_schedule_end', null, this.userId);
    const savedDays = db.getSetting('whatsapp_schedule_days', null, this.userId);
    const savedTemplate =
      db.getSetting('whatsapp_cold_pitch_template', null, this.userId) ||
      db.getSetting('whatsapp_pitch_template', null, this.userId);

    this.minDelaySeconds = savedMinDelay ? Math.max(10, parseInt(savedMinDelay, 10)) : 300;
    this.maxDelaySeconds = savedMaxDelay ? Math.max(this.minDelaySeconds, parseInt(savedMaxDelay, 10)) : Math.max(this.minDelaySeconds, 600);
    this.dailyLimit = savedDailyLimit ? Math.max(1, parseInt(savedDailyLimit, 10)) : 20;
    this.scheduleStart = savedStart || '09:00';
    this.scheduleEnd = savedEnd || '18:00';
    this.scheduleDays = savedDays || '1,2,3,4,5';
    this.pitchTemplate = savedTemplate || this.defaultTemplate;
  }

  getSentTodayCount() {
    try {
      const row = db.db.prepare(`
        SELECT COUNT(*) as count
        FROM message_logs
        WHERE user_id = ?
          AND sender_account = 'whatsapp_dispatcher'
          AND date(sent_at, '-3 hours') = date('now', '-3 hours')
      `).get(this.userId);
      return row ? Number(row.count) : 0;
    } catch {
      return 0;
    }
  }

  getPendingLeadsCount() {
    try {
      const row = db.db.prepare(`
        SELECT COUNT(*) as count
        FROM leads
        WHERE user_id = ?
          AND is_whatsapp_active = 1
          AND phone IS NOT NULL
          AND length(phone) >= 10
          AND id NOT IN (
            SELECT DISTINCT lead_id
            FROM message_logs
            WHERE user_id = ?
              AND sender_account = 'whatsapp_dispatcher'
          )
      `).get(this.userId, this.userId);
      return row ? Number(row.count) : 0;
    } catch {
      return 0;
    }
  }

  getNextPendingLead() {
    try {
      return db.db.prepare(`
        SELECT *
        FROM leads
        WHERE user_id = ?
          AND is_whatsapp_active = 1
          AND phone IS NOT NULL
          AND length(phone) >= 10
          AND id NOT IN (
            SELECT DISTINCT lead_id
            FROM message_logs
            WHERE user_id = ?
              AND sender_account = 'whatsapp_dispatcher'
          )
        ORDER BY id ASC
        LIMIT 1
      `).get(this.userId, this.userId) || null;
    } catch {
      return null;
    }
  }

  getStatus() {
    this.syncSettingsFromDb();
    const sentToday = this.getSentTodayCount();
    const pendingCount = this.getPendingLeadsCount();
    const inScheduleWindow = isWithinDispatchSchedule({
      scheduleStart: this.scheduleStart,
      scheduleEnd: this.scheduleEnd,
      scheduleDays: this.scheduleDays
    });

    return {
      isRunning: this.isRunning,
      isWhatsappConnected: isNativeConnectedForUser(this.userId),
      sentToday,
      dailyLimit: this.dailyLimit,
      pendingCount,
      minDelaySeconds: this.minDelaySeconds,
      maxDelaySeconds: this.maxDelaySeconds,
      scheduleStart: this.scheduleStart,
      scheduleEnd: this.scheduleEnd,
      scheduleDays: this.scheduleDays,
      scheduleDaysLabel: formatScheduleDaysLabel(this.scheduleDays),
      inScheduleWindow,
      waitingReason: this.waitingReason,
      lastSentAt: this.lastSentAt,
      nextRunAt: this.nextRunAt,
      currentLead: this.currentLead,
      lastError: this.lastError,
      pitchTemplate: this.pitchTemplate,
      autoMineEnabled: db.getSetting('whatsapp_auto_mine_enabled', '0', this.userId) === '1',
      autoMineLastDate: db.getSetting('whatsapp_auto_mine_last_date', '', this.userId) || ''
    };
  }

  updateConfig({
    minDelaySeconds,
    maxDelaySeconds,
    dailyLimit,
    scheduleStart,
    scheduleEnd,
    scheduleDays,
    pitchTemplate
  } = {}) {
    this.syncSettingsFromDb();
    if (minDelaySeconds !== undefined && minDelaySeconds !== '') {
      this.minDelaySeconds = Math.max(10, parseInt(minDelaySeconds, 10) || 300);
      db.setSetting('whatsapp_min_delay', this.minDelaySeconds, this.userId);
    }
    if (maxDelaySeconds !== undefined && maxDelaySeconds !== '') {
      this.maxDelaySeconds = Math.max(this.minDelaySeconds, parseInt(maxDelaySeconds, 10) || 600);
      db.setSetting('whatsapp_max_delay', this.maxDelaySeconds, this.userId);
    }
    if (dailyLimit !== undefined && dailyLimit !== '') {
      this.dailyLimit = Math.max(1, parseInt(dailyLimit, 10) || 20);
      db.setSetting('whatsapp_daily_limit', this.dailyLimit, this.userId);
    }
    if (scheduleStart !== undefined && /^\d{1,2}:\d{2}$/.test(String(scheduleStart).trim())) {
      this.scheduleStart = String(scheduleStart).trim();
      db.setSetting('whatsapp_schedule_start', this.scheduleStart, this.userId);
    }
    if (scheduleEnd !== undefined && /^\d{1,2}:\d{2}$/.test(String(scheduleEnd).trim())) {
      this.scheduleEnd = String(scheduleEnd).trim();
      db.setSetting('whatsapp_schedule_end', this.scheduleEnd, this.userId);
    }
    if (scheduleDays !== undefined && String(scheduleDays).trim() !== '') {
      this.scheduleDays = parseScheduleDays(scheduleDays).sort().join(',');
      db.setSetting('whatsapp_schedule_days', this.scheduleDays, this.userId);
    }
    if (pitchTemplate && typeof pitchTemplate === 'string') {
      this.pitchTemplate = pitchTemplate;
      db.setSetting('whatsapp_pitch_template', this.pitchTemplate, this.userId);
      db.setSetting('whatsapp_cold_pitch_template', this.pitchTemplate, this.userId);
    }
    return this.getStatus();
  }

  start({ persist = true } = {}) {
    if (persist) {
      db.setSetting('whatsapp_dispatcher_enabled', '1', this.userId);
    }
    if (this.isRunning) return this.getStatus();
    this.isRunning = true;
    this.lastError = null;
    this.waitingReason = null;
    this.scheduleNextTick(1500);
    return this.getStatus();
  }

  pause({ persist = true } = {}) {
    if (persist) {
      db.setSetting('whatsapp_dispatcher_enabled', '0', this.userId);
    }
    this.isRunning = false;
    this.currentLead = null;
    this.nextRunAt = null;
    this.waitingReason = null;
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    return this.getStatus();
  }

  toggle() {
    if (this.isRunning) {
      return this.pause();
    }
    return this.start();
  }

  scheduleNextTick(delayMs) {
    if (this.timerId) clearTimeout(this.timerId);
    this.nextRunAt = Date.now() + delayMs;

    this.timerId = setTimeout(() => {
      this.executeTick().catch(err => {
        console.error(`❌ [WhatsApp Dispatcher User #${this.userId}] Erro no tick:`, err.message);
        if (this.isRunning) {
          this.scheduleNextTick(30000);
        }
      });
    }, delayMs);
  }

  async executeTick() {
    if (!this.isRunning) return;

    const owner = db.getUserById(this.userId);
    if (!owner || !owner.active) {
      this.pause();
      return;
    }

    this.syncSettingsFromDb();

    // 1. Trava de janela comercial (Brasília UTC-3) — mantém fila armada e aguarda próximo horário útil
    if (!isWithinDispatchSchedule({
      scheduleStart: this.scheduleStart,
      scheduleEnd: this.scheduleEnd,
      scheduleDays: this.scheduleDays
    })) {
      this.currentLead = null;
      this.lastError = null;
      this.waitingReason = `Aguardando horário comercial (${this.scheduleStart}–${this.scheduleEnd}, ${formatScheduleDaysLabel(this.scheduleDays)} BRT).`;
      this.scheduleNextTick(60000);
      return;
    }

    // 2. Meta diária (reseta às 00:00 BRT) — NÃO desliga a fila; retoma sozinho às 09:00 do próximo dia útil
    const sentToday = this.getSentTodayCount();
    if (sentToday >= this.dailyLimit) {
      this.currentLead = null;
      this.lastError = null;
      this.waitingReason = `Meta diária atingida (${sentToday}/${this.dailyLimit}). Retoma às ${this.scheduleStart} (${formatScheduleDaysLabel(this.scheduleDays)}).`;
      this.scheduleNextTick(60000);
      return;
    }

    // 3. Busca todos os chips ATIVOS e não restritos pertencentes ao tenant
    const activeChips = getConnectedSessionsForUser(this.userId);
    if (!activeChips || activeChips.length === 0) {
      this.currentLead = null;
      this.waitingReason = null;
      this.lastError = 'Nenhum chip WhatsApp conectado (ou todos estão RESTRITOS). Conecte um chip pelo QR Code.';
      this.scheduleNextTick(30000);
      return;
    }

    // 4. Busca próximo lead validado pendente
    const lead = this.getNextPendingLead();
    if (!lead) {
      this.currentLead = null;
      this.lastError = null;
      this.waitingReason = 'Fila sem leads validados pendentes. Aguardando mineração automática ou manual...';
      this.scheduleNextTick(60000);
      return;
    }

    this.waitingReason = null;
    this.currentLead = {
      id: lead.id,
      name: lead.name,
      company: lead.company_name,
      phone: lead.phone
    };

    const company = lead.company_name || lead.name || 'sua empresa';
    const messageText = formatTemplateMessage(this.pitchTemplate, lead);

    // Rotação Round-Robin: Lead 1 -> Chip A, Lead 2 -> Chip B...
    const startIdx = this.roundRobinCursor % activeChips.length;
    this.roundRobinCursor = (startIdx + 1) % activeChips.length;

    let delivered = false;
    for (let attempt = 0; attempt < activeChips.length; attempt++) {
      const chip = activeChips[(startIdx + attempt) % activeChips.length];

      try {
        const sendResult = await sendNativeTextMessageForUser(
          this.userId,
          lead.phone,
          messageText,
          chip.id
        );

        if (sendResult.success) {
          this.lastSentAt = new Date().toISOString();
          this.lastError = null;
          this.lastChipUsed = { id: chip.id, name: chip.session_name };

          db.logSentMessage(lead.id, 'whatsapp_dispatcher', messageText, this.userId);
          db.addConversationMessage(lead.id, 'assistant', messageText, this.userId);
          db.updateLead(lead.id, { status: 'in_qualification' }, this.userId);

          console.log(`✅ [WhatsApp Dispatcher User #${this.userId}] Enviado para ${company} via Chip #${chip.id} (${chip.session_name}) [${sentToday + 1}/${this.dailyLimit} hoje]`);
          delivered = true;
          break;
        }

        const isMetaRestriction =
          sendResult.isRestriction ||
          [401, 403, 428].includes(Number(sendResult.statusCode));

        if (isMetaRestriction) {
          markSessionRestricted(
            this.userId,
            chip.id,
            sendResult.error || `Restrição HTTP ${sendResult.statusCode || 'Meta'}`
          );
          this.lastError = `Chip "${chip.session_name}" recebeu restrição (${sendResult.statusCode || 'Meta'}) e foi isolado; tentando próximo chip.`;
          continue;
        }

        this.lastError = sendResult.error || `Falha no envio pelo chip ${chip.session_name}`;
      } catch (err) {
        const errCode = Number(err?.output?.statusCode || err?.statusCode || 0);
        const isMetaRestriction =
          [401, 403, 428].includes(errCode) ||
          /\b(401|403|428)\b/.test(String(err.message || ''));

        if (isMetaRestriction) {
          markSessionRestricted(this.userId, chip.id, err.message);
          this.lastError = `Chip "${chip.session_name}" marcado como RESTRITO; alternando automaticamente para próximo chip.`;
          continue;
        }
        this.lastError = err.message;
      }
    }

    if (!delivered && !this.lastError) {
      this.lastError = 'Nenhum chip ativo conseguiu concluir o envio neste ciclo.';
    }

    if (this.isRunning) {
      const randomSeconds = Math.floor(
        Math.random() * (this.maxDelaySeconds - this.minDelaySeconds + 1)
      ) + this.minDelaySeconds;
      this.scheduleNextTick(randomSeconds * 1000);
    }
  }
}

const dispatchersByUser = new Map();

export function getDispatcherForUser(userId) {
  const uid = Number(userId);
  if (!uid) throw new Error('userId obrigatório para acessar fila de disparos.');
  let instance = dispatchersByUser.get(uid);
  if (!instance) {
    instance = new TenantWhatsAppDispatcher(uid);
    dispatchersByUser.set(uid, instance);
  }
  return instance;
}

export function stopDispatcherForUser(userId) {
  const uid = Number(userId);
  const instance = dispatchersByUser.get(uid);
  if (instance) {
    instance.pause();
  }
}

export function resumeEnabledDispatchers() {
  try {
    const users = db.getAllUsers();
    for (const u of users) {
      if (!u.active) continue;
      if (db.getSetting('whatsapp_dispatcher_enabled', '0', u.id) === '1') {
        const disp = getDispatcherForUser(u.id);
        disp.start({ persist: false });
        console.log(`⏰ [WhatsApp Dispatcher] Fila persistida retomada para user #${u.id} (${u.email}) [${disp.scheduleStart}–${disp.scheduleEnd}, ${formatScheduleDaysLabel(disp.scheduleDays)}, limite ${disp.dailyLimit}/dia].`);
      }
    }
  } catch (err) {
    console.warn(`⚠️ [WhatsApp Dispatcher] Erro ao retomar filas persistidas: ${err.message}`);
  }
}

export default {
  getDispatcherForUser,
  stopDispatcherForUser,
  resumeEnabledDispatchers,
  formatTemplateMessage,
  getBrasiliaTimeParts,
  isWithinDispatchSchedule
};
