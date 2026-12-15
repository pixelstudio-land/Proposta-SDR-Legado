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

const NON_OWN_SITE_DOMAINS = [
  'instagram.com', 'instagr.am', 'facebook.com', 'fb.com', 'fb.me',
  'tiktok.com', 'youtube.com', 'youtu.be', 'twitter.com', 'x.com',
  'linkedin.com', 'threads.net', 'pinterest.com',
  'wa.me', 'whatsapp.com', 'api.whatsapp.com', 'chat.whatsapp.com',
  'linktr.ee', 'beacons.ai', 'bio.site', 'campsite.bio', 'linklist.bio',
  'taplink.cc', 'bento.me', 'allmylinks.com', 'heylink.me',
  'booking.com', 'hoteis.com', 'hotels.com', 'expedia.com', 'expedia.com.br',
  'tripadvisor.com', 'tripadvisor.com.br', 'trivago.com', 'trivago.com.br',
  'airbnb.com', 'airbnb.com.br', 'agoda.com', 'decolar.com', 'decolar.com.br',
  'guiademoteis.com.br', 'guiademoteis.com', 'moteis.com.br', 'motel.com.br',
  'hoteisbrasil.com.br', 'ferias.tur.br', 'melhoresdestinos.com.br',
  'kayak.com.br', 'kayak.com', 'hurb.com', 'omio.com',
  'google.com', 'google.com.br', 'g.page', 'goo.gl', 'maps.app.goo.gl',
  'sites.google.com', 'business.site', 'negocio.site'
];

export function extractWebsiteFromSummary(aiSummary) {
  const raw = String(aiSummary || '');
  const match = raw.match(/(?:^|\|)\s*Site:\s*([^|]+)/i);
  if (!match || !match[1]) return '';
  return match[1].trim();
}

/**
 * Retorna true somente se o lead possui domínio próprio real.
 * Instagram, Facebook, Linktree, WhatsApp, Google, Booking, Guia de Motéis etc. contam como "sem site próprio".
 */
export function hasOwnWebsite(aiSummary = '', rawWebsite = '') {
  let candidate = String(rawWebsite || extractWebsiteFromSummary(aiSummary) || '').trim();
  if (!candidate) return false;
  if (/^(sem\s+site|n[aã]o\s+informado|n\/a|none|null|-)$/i.test(candidate)) return false;

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return false;
  }

  // Desembrulha redirecionamentos do Google Maps (/url?q=...)
  let host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if ((host === 'google.com' || host === 'google.com.br') && parsed.pathname === '/url') {
    const q = parsed.searchParams.get('q') || parsed.searchParams.get('url');
    if (q) return hasOwnWebsite('', q);
    return false;
  }

  if (!host || !host.includes('.')) return false;

  for (const domain of NON_OWN_SITE_DOMAINS) {
    if (host === domain || host.endsWith(`.${domain}`)) {
      return false;
    }
  }

  return true;
}

const UPPER_KEEP_ACRONYMS = new Set([
  'SP', 'RJ', 'MG', 'PR', 'SC', 'RS', 'ES', 'BA', 'GO', 'DF', 'PE', 'CE',
  'MT', 'MS', 'PA', 'AM', 'RN', 'PB', 'AL', 'SE', 'PI', 'MA', 'TO', 'RO',
  'AC', 'RR', 'AP', 'BR', 'CNC', 'B2B', 'LED', '3D', 'TV', 'PVC', 'MDF',
  'ABC', 'BH', 'JF', 'VIP', 'IT', 'RH', 'TI', 'IA'
]);

const LOWER_PT_CONNECTORS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos',
  'com', 'para', 'por', 'a', 'o', 'as', 'os'
]);

function capitalizePtWord(word, isFirst) {
  if (!word) return '';
  if (word.includes('-')) {
    return word.split('-').map((part, i) => capitalizePtWord(part, isFirst && i === 0)).join('-');
  }
  const cleanUpper = word.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]/g, '').toUpperCase();
  const cleanLower = word.toLowerCase();
  if (UPPER_KEEP_ACRONYMS.has(cleanUpper)) return word.toUpperCase();
  if (!isFirst && LOWER_PT_CONNECTORS.has(cleanLower)) return cleanLower;
  const firstAlpha = word.search(/[A-Za-zÀ-ÖØ-öø-ÿ]/);
  if (firstAlpha === -1) return word;
  return (
    word.slice(0, firstAlpha) +
    word.charAt(firstAlpha).toUpperCase() +
    word.slice(firstAlpha + 1).toLowerCase()
  );
}

/**
 * Limpa nomes vindos do Google Maps:
 * - Remove sufixos de SEO após " - ", " | ", " – ", " — ", " : "
 * - Remove razões sociais no fim (Ltda, ME, EPP, Eireli, S/A)
 * - Converte CAIXA ALTA em Title Case natural em português
 */
export function cleanCompanyName(rawName) {
  let clean = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'sua empresa';

  const parts = clean.split(/\s+[-–—|:]\s+/);
  if (parts[0] && parts[0].trim().length >= 3) {
    clean = parts[0].trim();
  }

  clean = clean
    .replace(/\s*,?\s*\b(LTDA\.?|ME|EPP|EIRELI|S\/A|S\.A\.|SA)\s*$/i, '')
    .trim();

  const lettersOnly = clean.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
  if (lettersOnly.length >= 4 && lettersOnly === lettersOnly.toUpperCase()) {
    clean = clean
      .split(/\s+/)
      .map((w, idx) => capitalizePtWord(w, idx === 0))
      .join(' ');
  }

  return clean || 'sua empresa';
}

/**
 * Limpa o termo de nicho vindo da query de mineração:
 * Ex.: "empresas de empresas de revestimentos em Campinas SP" -> "revestimentos"
 */
export function cleanNicheLabel(rawNiche) {
  let clean = String(rawNiche || '').trim();
  if (!clean) return 'seu segmento';

  if (clean.includes(',')) clean = clean.split(',')[0].trim();
  if (clean.includes('|')) clean = clean.split('|')[0].trim();
  if (clean.includes(';')) clean = clean.split(';')[0].trim();

  clean = clean.replace(/\s+/g, ' ').trim();

  // Remove prefixos redundantes em loop ("empresas de empresas de ...")
  const prefixRe = /^(?:empresas?|lojas?|cl[ií]nicas?|est[uú]dios?|studios?|escrit[oó]rios?|com[eé]rcios?|f[aá]bricas?|distribuidoras?|fornecedores?|prestadores?|servi[cç]os?|atendimento|ag[eê]ncias?)\s+(?:de|da|do|das|dos|para)\s+/i;
  let prev = '';
  while (clean !== prev && prefixRe.test(clean)) {
    prev = clean;
    clean = clean.replace(prefixRe, '').trim();
  }

  // Remove cidade/UF anexada no fim da query ("... em Campinas SP", "... em Barueri - SP")
  clean = clean.replace(/\s+em\s+.+$/i, '').trim();
  clean = clean.replace(/\s*[-–—]\s*[A-Za-z]{2}$/, '').trim();
  clean = clean.replace(/\s+cidade\b.*$/i, '').trim();

  return clean ? clean.toLowerCase() : 'seu segmento';
}

/**
 * Limpa nome da cidade removendo sufixos de UF ("Campinas - SP" -> "Campinas")
 */
export function cleanCityName(rawCity) {
  let clean = String(rawCity || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'sua região';

  clean = clean
    .replace(/\s*[-–—,/]\s*[A-Za-z]{2}\s*$/, '')
    .replace(/\s+(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/, '')
    .trim();

  return clean || 'sua região';
}

/**
 * Divide o template em variações A/B/C usando uma linha contendo apenas "---"
 */
export function parsePitchVariants(rawTemplate) {
  const source = String(rawTemplate || '').trim();
  if (!source) return [];

  const chunks = source
    .split(/^\s*---\s*$/m)
    .map(c => c.trim())
    .filter(Boolean);

  return chunks.map((text, idx) => ({
    label: idx < 26 ? String.fromCharCode(65 + idx) : `V${idx + 1}`,
    text
  }));
}

export function selectNextPitchVariant(rawTemplate, cursor = 0) {
  const variants = parsePitchVariants(rawTemplate);
  if (variants.length === 0) {
    return { label: 'A', text: '', nextCursor: 0, total: 0 };
  }
  const parsedCursor = parseInt(cursor, 10);
  const safeCursor = Number.isFinite(parsedCursor) && parsedCursor >= 0 ? parsedCursor : 0;
  const idx = safeCursor % variants.length;
  return {
    label: variants[idx].label,
    text: variants[idx].text,
    nextCursor: (idx + 1) % variants.length,
    total: variants.length
  };
}

/**
 * Formata dinamicamente o template de disparo frio de WhatsApp substituindo todas as variáveis contextuais
 */
export function formatTemplateMessage(template, lead) {
  if (!template) return '';

  const company = cleanCompanyName(lead.company_name || lead.name || '');
  const name = lead.name || 'tudo bem';
  const niche = cleanNicheLabel(lead.niche || '');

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
    if (matchUf && matchUf[1]) {
      city = cleanCityName(matchUf[1]);
    } else {
      const cepMatch = address.match(/(?:,\s*|\s+)([^,0-9]+?)(?:,\s*|\s+)\d{5}-\d{3}/);
      if (cepMatch && cepMatch[1]) {
        city = cleanCityName(cepMatch[1]);
      }
    }
  } else if (lead.niche) {
    const matchEm = String(lead.niche).match(/\bem\s+([^,|;]+)$/i);
    if (matchEm && matchEm[1]) {
      city = cleanCityName(matchEm[1]);
    } else if (String(lead.niche).includes('cidade')) {
      city = cleanCityName(String(lead.niche).split('cidade')[1]);
    }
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
    this.onlyWithoutWebsite = db.getSetting('whatsapp_only_without_website', '0', this.userId) === '1';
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

  getPendingLeads() {
    try {
      const rows = db.db.prepare(`
        SELECT *
        FROM leads
        WHERE user_id = ?
          AND is_whatsapp_active = 1
          AND phone IS NOT NULL
          AND length(phone) >= 10
          AND (status IS NULL OR status != 'disqualified')
          AND id NOT IN (
            SELECT DISTINCT lead_id
            FROM message_logs
            WHERE user_id = ?
              AND sender_account = 'whatsapp_dispatcher'
          )
        ORDER BY id ASC
      `).all(this.userId, this.userId);

      if (!this.onlyWithoutWebsite) return rows;
      return rows.filter(row => !hasOwnWebsite(row.ai_summary));
    } catch {
      return [];
    }
  }

  getPendingLeadsCount() {
    return this.getPendingLeads().length;
  }

  getNextPendingLead() {
    return this.getPendingLeads()[0] || null;
  }

  getVariantStats() {
    try {
      const rows = db.db.prepare(`
        SELECT
          ml.pitch_variant AS variant,
          COUNT(DISTINCT ml.lead_id) AS sent,
          COUNT(DISTINCT CASE
            WHEN EXISTS (
              SELECT 1 FROM conversation_history ch
              WHERE ch.user_id = ml.user_id
                AND ch.lead_id = ml.lead_id
                AND ch.role = 'user'
            ) THEN ml.lead_id
          END) AS replied,
          COUNT(DISTINCT CASE
            WHEN l.status = 'qualified' THEN ml.lead_id
          END) AS qualified
        FROM message_logs ml
        LEFT JOIN leads l ON l.id = ml.lead_id AND l.user_id = ml.user_id
        WHERE ml.user_id = ?
          AND ml.sender_account = 'whatsapp_dispatcher'
          AND ml.pitch_variant IS NOT NULL
          AND trim(ml.pitch_variant) != ''
        GROUP BY ml.pitch_variant
        ORDER BY ml.pitch_variant ASC
      `).all(this.userId);

      return rows.map(r => {
        const sent = Number(r.sent) || 0;
        const replied = Number(r.replied) || 0;
        const qualified = Number(r.qualified) || 0;
        return {
          variant: r.variant,
          sent,
          replied,
          qualified,
          replyRate: sent > 0 ? Math.round((replied / sent) * 100) : 0
        };
      });
    } catch {
      return [];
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
      onlyWithoutWebsite: this.onlyWithoutWebsite,
      variantStats: this.getVariantStats(),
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
    onlyWithoutWebsite,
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
    if (onlyWithoutWebsite !== undefined) {
      const enabled = String(onlyWithoutWebsite) === '1' || onlyWithoutWebsite === true;
      this.onlyWithoutWebsite = enabled;
      db.setSetting('whatsapp_only_without_website', enabled ? '1' : '0', this.userId);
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

    const company = cleanCompanyName(lead.company_name || lead.name || '');
    const currentVariantCursor = parseInt(db.getSetting('whatsapp_pitch_variant_cursor', '0', this.userId) || '0', 10) || 0;
    const chosenVariant = selectNextPitchVariant(this.pitchTemplate, currentVariantCursor);
    const messageText = formatTemplateMessage(chosenVariant.text || this.pitchTemplate, lead);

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

          db.setSetting('whatsapp_pitch_variant_cursor', String(chosenVariant.nextCursor), this.userId);
          db.logSentMessage(lead.id, 'whatsapp_dispatcher', messageText, this.userId, chosenVariant.label);
          db.addConversationMessage(lead.id, 'assistant', messageText, this.userId);
          db.updateLead(lead.id, { status: 'in_qualification' }, this.userId);

          console.log(`✅ [WhatsApp Dispatcher User #${this.userId}] Enviado [Var ${chosenVariant.label}] para ${company} via Chip #${chip.id} (${chip.session_name}) [${sentToday + 1}/${this.dailyLimit} hoje]`);
          delivered = true;
          break;
        }

        // Apenas HTTP 403 / restrição real da Meta isola o chip (428 no Baileys é queda normal de socket)
        const isMetaRestriction =
          Boolean(sendResult.isRestriction) ||
          Number(sendResult.statusCode) === 403;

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
          errCode === 403 ||
          /\b403\b/.test(String(err.message || ''));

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
  extractWebsiteFromSummary,
  hasOwnWebsite,
  cleanCompanyName,
  cleanNicheLabel,
  cleanCityName,
  parsePitchVariants,
  selectNextPitchVariant,
  getBrasiliaTimeParts,
  isWithinDispatchSchedule
};
