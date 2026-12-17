/**
 * ==============================================================================
 * LEGADO SDR ENGINE — CLIENT DASHBOARD LOGIC (SHADCN / LINEAR DARK UI)
 * ==============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  // Estado local
  let allLeads = [];
  let pollInterval = null;
  let currentUser = null;
  let heartbeatInterval = null;
  let selectedWaSessionId = null;

  // Helper de escuta segura de eventos do DOM (previne exceção se elemento for nulo)
  function safeListen(elem, event, handler) {
    if (elem) {
      elem.addEventListener(event, handler);
    }
  }

  // Interceptador Global de Fetch com Cookie HTTP-only (Same-Origin)
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    let [resource, config] = args;
    config = config ? { ...config } : {};
    config.credentials = 'same-origin';

    const response = await originalFetch(resource, config);

    // Se a rota exigiu autenticação e falhou (sessão expirada / usuário desativado)
    if (response.status === 401) {
      try {
        const clone = response.clone();
        const data = await clone.json();
        if (data.require_auth) {
          currentUser = null;
          hideDashboard();
          showLoginOverlay();
        }
      } catch { }
    }

    return response;
  };

  // Iconografia SVG Inline Oficial (Lucide Style - Strict Zero Emojis)
  const icons = {
    star: `<svg class="icon-star-gold" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    landline: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
    mobile: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>`,
    download: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`,
    eye: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
    file: `<svg class="file-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>`,
    check: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
    mapPin: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>`,
    instagram: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>`,
    message: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
    user: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    bot: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M12 8V4H8"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>`,
    trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
    login: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/></svg>`,
    x: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`
  };

  // Elementos do DOM - KPIs
  const valTotalLeads = document.getElementById('valTotalLeads');
  const valNewLeads = document.getElementById('valNewLeads');
  const valInQualLeads = document.getElementById('valInQualLeads');
  const valQualifiedLeads = document.getElementById('valQualifiedLeads');
  const valLandline = document.getElementById('valLandline');
  const valMobile = document.getElementById('valMobile');
  const valAccounts = document.getElementById('valAccounts');
  const valAccountsDetail = document.getElementById('valAccountsDetail');
  const valSentToday = document.getElementById('valSentToday');
  const kpiAccountsCard = document.getElementById('kpiAccountsCard');
  const btnOpenSettings = document.getElementById('btnOpenSettings');

  // Elementos do DOM - Minerador
  const formMiner = document.getElementById('formMiner');
  const minerQuery = document.getElementById('minerQuery');
  const minerLimit = document.getElementById('minerLimit');
  const btnRunMiner = document.getElementById('btnRunMiner');
  const minerSpinner = document.getElementById('minerSpinner');
  const minerBtnIcon = document.getElementById('minerBtnIcon');
  const minerBtnText = document.getElementById('minerBtnText');
  const minerStatusTag = document.getElementById('minerStatusTag');
  const minerFeedback = document.getElementById('minerFeedback');
  const exportsList = document.getElementById('exportsList');
  const btnRefreshExports = document.getElementById('btnRefreshExports');
  const minerConsoleLines = document.getElementById('minerConsoleLines');
  const minerConsoleStatus = document.getElementById('minerConsoleStatus');

  // Elementos do DOM - Outbound
  const formOutbound = document.getElementById('formOutbound');
  const outboundTarget = document.getElementById('outboundTarget');
  const outboundLimit = document.getElementById('outboundLimit');
  const btnRunOutbound = document.getElementById('btnRunOutbound');
  const outboundSpinner = document.getElementById('outboundSpinner');
  const outboundBtnIcon = document.getElementById('outboundBtnIcon');
  const outboundBtnText = document.getElementById('outboundBtnText');
  const outboundStatusTag = document.getElementById('outboundStatusTag');
  const outboundFeedback = document.getElementById('outboundFeedback');
  const outboundErrorBanner = document.getElementById('outboundErrorBanner');
  const outboundErrorMessage = document.getElementById('outboundErrorMessage');
  const btnErrorOpenSettings = document.getElementById('btnErrorOpenSettings');
  const outboundConsoleLines = document.getElementById('outboundConsoleLines');
  const outboundConsoleStatus = document.getElementById('outboundConsoleStatus');

  // Elementos do DOM - Tabela de Leads & Filtros
  const leadsTableBody = document.getElementById('leadsTableBody');
  const tableCounter = document.getElementById('tableCounter');
  const filterSearch = document.getElementById('filterSearch');
  const filterSource = document.getElementById('filterSource');
  const filterStatus = document.getElementById('filterStatus');
  const btnRefreshAll = document.getElementById('btnRefreshAll');
  const btnClearAllLeads = document.getElementById('btnClearAllLeads');

  // Elementos do DOM - Modal do Lead
  const leadModal = document.getElementById('leadModal');
  const modalClose = document.getElementById('modalClose');
  const modalBtnClose = document.getElementById('modalBtnClose');
  const modalCompanyName = document.getElementById('modalCompanyName');
  const modalIdentifier = document.getElementById('modalIdentifier');
  const modalPhone = document.getElementById('modalPhone');
  const modalPhoneType = document.getElementById('modalPhoneType');
  const modalNiche = document.getElementById('modalNiche');
  const modalRevenue = document.getElementById('modalRevenue');
  const modalSummary = document.getElementById('modalSummary');
  const modalChatHistory = document.getElementById('modalChatHistory');

  // Modal de Configurações & Conexões
  const settingsModal = document.getElementById('settingsModal');
  const settingsModalClose = document.getElementById('settingsModalClose');
  const settingsModalBtnClose = document.getElementById('settingsModalBtnClose');
  const btnTabAccounts = document.getElementById('btnTabAccounts');
  const btnTabApis = document.getElementById('btnTabApis');
  const btnTabClients = document.getElementById('btnTabClients');
  const tabAccountsContent = document.getElementById('tabAccountsContent');
  const tabApisContent = document.getElementById('tabApisContent');
  const tabClientsContent = document.getElementById('tabClientsContent');
  const crmDestinationGroup = document.getElementById('crmDestinationGroup');

  // Aba 3: Gestão de Clientes (Exclusiva Admin)
  const appTopbar = document.getElementById('appTopbar');
  const appMainContainer = document.getElementById('appMainContainer');
  const userRoleBadge = document.getElementById('userRoleBadge');
  const userEmailBadge = document.getElementById('userEmailBadge');
  const btnOpenAdminClients = document.getElementById('btnOpenAdminClients');
  const formCreateUser = document.getElementById('formCreateUser');
  const newUserEmail = document.getElementById('newUserEmail');
  const newUserPassword = document.getElementById('newUserPassword');
  const newUserMaxChips = document.getElementById('newUserMaxChips');
  const newUserRole = document.getElementById('newUserRole');
  const btnCreateUser = document.getElementById('btnCreateUser');
  const createUserFeedback = document.getElementById('createUserFeedback');
  const usersTableBody = document.getElementById('usersTableBody');
  const usersBadgeCount = document.getElementById('usersBadgeCount');
  const btnRefreshUsers = document.getElementById('btnRefreshUsers');
  const editUserBox = document.getElementById('editUserBox');
  const formEditUser = document.getElementById('formEditUser');
  const editUserId = document.getElementById('editUserId');
  const editUserEmailLabel = document.getElementById('editUserEmailLabel');
  const editUserPassword = document.getElementById('editUserPassword');
  const editUserMaxChips = document.getElementById('editUserMaxChips');
  const editUserRole = document.getElementById('editUserRole');
  const btnSaveEditUser = document.getElementById('btnSaveEditUser');
  const btnCancelEditUser = document.getElementById('btnCancelEditUser');
  const editUserFeedback = document.getElementById('editUserFeedback');

  // Aba 1 - Bloco 1: Conta Principal Oficial
  const formOfficialSettings = document.getElementById('formOfficialSettings');
  const cfgOfficialInstagram = document.getElementById('cfgOfficialInstagram');
  const cfgOfficialAiActive = document.getElementById('cfgOfficialAiActive');
  const cfgOfficialIcpCriteria = document.getElementById('cfgOfficialIcpCriteria');
  const btnSaveOfficialConfig = document.getElementById('btnSaveOfficialConfig');
  const officialConfigFeedback = document.getElementById('officialConfigFeedback');
  const btnCopyManyChatWebhook = document.getElementById('btnCopyManyChatWebhook');
  const btnCopyManyChatText = document.getElementById('btnCopyManyChatText');

  // Aba 1 - Bloco 2: Contas Secundárias (Individual & Lote)
  const btnToggleBatchMode = document.getElementById('btnToggleBatchMode');
  const btnToggleBatchText = document.getElementById('btnToggleBatchText');
  const formAddAccount = document.getElementById('formAddAccount');
  const formBatchAccounts = document.getElementById('formBatchAccounts');
  const accUsername = document.getElementById('accUsername');
  const accPassword = document.getElementById('accPassword');
  const accRole = document.getElementById('accRole');
  const accLimit = document.getElementById('accLimit');
  const accProxy = document.getElementById('accProxy');
  const accSessionCookie = document.getElementById('accSessionCookie');
  const btnAddAccount = document.getElementById('btnAddAccount');
  const addAccountFeedback = document.getElementById('addAccountFeedback');
  const accBatchInput = document.getElementById('accBatchInput');
  const btnSubmitBatchAccounts = document.getElementById('btnSubmitBatchAccounts');
  const batchAccountFeedback = document.getElementById('batchAccountFeedback');
  const accountsTableBody = document.getElementById('accountsTableBody');
  const accountsBadgeCount = document.getElementById('accountsBadgeCount');
  const btnRefreshAccounts = document.getElementById('btnRefreshAccounts');

  // Aba 2: Mensagens & WhatsApp do Vendedor
  const btnOpenWaModalFromSettingsBig = document.getElementById('btnOpenWaModalFromSettingsBig');
  const settingsWaPulseDot = document.getElementById('settingsWaPulseDot');
  const settingsWaConnectionStatusText = document.getElementById('settingsWaConnectionStatusText');
  const formApiSettings = document.getElementById('formApiSettings');
  const cfgOpenAiKey = document.getElementById('cfgOpenAiKey');
  const cfgSdrPhone = document.getElementById('cfgSdrPhone');
  const cfgCloserPhone = document.getElementById('cfgCloserPhone');
  const cfgCloserNotifyEnabled = document.getElementById('cfgCloserNotifyEnabled');
  const cfgWaAiAutoReply = document.getElementById('cfgWaAiAutoReply');
  const cfgCrmDestination = document.getElementById('cfgCrmDestination');
  const cfgIcpMinRevenue = document.getElementById('cfgIcpMinRevenue');
  const cfgCrmWebhook = document.getElementById('cfgCrmWebhook');
  const cfgCrmApiKey = document.getElementById('cfgCrmApiKey');
  const cfgWaMinDelay = document.getElementById('cfgWaMinDelay');
  const cfgWaMaxDelay = document.getElementById('cfgWaMaxDelay');
  const cfgWaScheduleStart = document.getElementById('cfgWaScheduleStart');
  const cfgWaScheduleEnd = document.getElementById('cfgWaScheduleEnd');
  const cfgWaScheduleDays = document.getElementById('cfgWaScheduleDays');
  const cfgWaDailyLimit = document.getElementById('cfgWaDailyLimit');
  const cfgWaAutoMineEnabled = document.getElementById('cfgWaAutoMineEnabled');
  const cfgWaAutoMineLimit = document.getElementById('cfgWaAutoMineLimit');
  const cfgWaOnlyWithoutWebsite = document.getElementById('cfgWaOnlyWithoutWebsite');
  const cfgWaAutoMineQueries = document.getElementById('cfgWaAutoMineQueries');
  const waDispatcherIntervalDisplay = document.getElementById('waDispatcherIntervalDisplay');
  const cfgWaPitchTemplate = document.getElementById('cfgWaPitchTemplate');
  const cfgInstaColdTemplate = document.getElementById('cfgInstaColdTemplate');
  const cfgAmandaInbound = document.getElementById('cfgAmandaInbound');
  const cfgAmandaOutbound = document.getElementById('cfgAmandaOutbound');
  const cfgAiAgentName = document.getElementById('cfgAiAgentName');
  const cfgCompanyName = document.getElementById('cfgCompanyName');
  const cfgCompanyContext = document.getElementById('cfgCompanyContext');
  const cfgAiQualificationRules = document.getElementById('cfgAiQualificationRules');
  const btnResetTemplates = document.getElementById('btnResetTemplates');
  const btnSaveConfig = document.getElementById('btnSaveConfig');
  const configFeedback = document.getElementById('configFeedback');
  const btnOpenWaModalFromSettings = document.getElementById('btnOpenWaModalFromSettings');
  const btnValidateLeadsWa = document.getElementById('btnValidateLeadsWa');
  const waValidationFeedback = document.getElementById('waValidationFeedback');
  const btnRevalidateWaTable = document.getElementById('btnRevalidateWaTable');
  const btnRevalidateWaTableText = document.getElementById('btnRevalidateWaTableText');
  const btnSyncCrmLead = document.getElementById('btnSyncCrmLead');
  const btnSyncCrmLeadText = document.getElementById('btnSyncCrmLeadText');
  const btnNotifyCloserLead = document.getElementById('btnNotifyCloserLead');
  const btnNotifyCloserLeadText = document.getElementById('btnNotifyCloserLeadText');
  const btnToggleLeadAi = document.getElementById('btnToggleLeadAi');
  const btnToggleLeadAiText = document.getElementById('btnToggleLeadAiText');
  const modalAiPausedBadge = document.getElementById('modalAiPausedBadge');

  // Elementos do DOM - Login & Logout
  const loginOverlay = document.getElementById('loginOverlay');
  const formLogin = document.getElementById('formLogin');
  const loginEmail = document.getElementById('loginEmail');
  const loginPassword = document.getElementById('loginPassword');
  const btnLoginSubmit = document.getElementById('btnLoginSubmit');
  const btnLoginText = document.getElementById('btnLoginText');
  const loginFeedback = document.getElementById('loginFeedback');
  const btnLogout = document.getElementById('btnLogout');

  // Elementos do DOM - WhatsApp Nativo (Baileys Multi-Chip)
  const btnWaIndicator = document.getElementById('btnWaIndicator');
  const waPulseDot = document.getElementById('waPulseDot');
  const waStatusText = document.getElementById('waStatusText');
  const waStatusMeta = document.getElementById('waStatusMeta');
  const waModal = document.getElementById('waModal');
  const waModalClose = document.getElementById('waModalClose');
  const waSessionSelect = document.getElementById('waSessionSelect');
  const waChipsQuotaBadge = document.getElementById('waChipsQuotaBadge');
  const btnWaAddSession = document.getElementById('btnWaAddSession');
  const btnWaDeleteSession = document.getElementById('btnWaDeleteSession');
  const waStatusBanner = document.getElementById('waStatusBanner');
  const waModalPulseDot = document.getElementById('waModalPulseDot');
  const waModalStatusTitle = document.getElementById('waModalStatusTitle');
  const waModalStatusDesc = document.getElementById('waModalStatusDesc');
  const waQrWrapper = document.getElementById('waQrWrapper');
  const waQrImage = document.getElementById('waQrImage');
  const waQrSpinner = document.getElementById('waQrSpinner');
  const waConnectedNotice = document.getElementById('waConnectedNotice');
  const waConnectedPhoneDisplay = document.getElementById('waConnectedPhoneDisplay');
  const btnWaRefreshQr = document.getElementById('btnWaRefreshQr');
  const btnWaDisconnectSession = document.getElementById('btnWaDisconnectSession');
  let waModalPollInterval = null;
  let waQrEventSource = null;

  // Elementos do DOM - Fila de Disparo Automático WhatsApp
  const waDispatcherStatusBadge = document.getElementById('waDispatcherStatusBadge');
  const waDispatcherPendingCount = document.getElementById('waDispatcherPendingCount');
  const waDispatcherSentToday = document.getElementById('waDispatcherSentToday');
  const waDispatcherVariantsStrip = document.getElementById('waDispatcherVariantsStrip');
  const btnToggleWaDispatcher = document.getElementById('btnToggleWaDispatcher');
  const waDispatcherIcon = document.getElementById('waDispatcherIcon');
  const waDispatcherBtnText = document.getElementById('waDispatcherBtnText');
  const waDispatcherFeedback = document.getElementById('waDispatcherFeedback');

  // Elementos do DOM - Modal de Importação de Cookies (Sessão Instagram)
  const sessionCookieModal = document.getElementById('sessionCookieModal');
  const sessionCookieModalClose = document.getElementById('sessionCookieModalClose');
  const sessionCookieModalBtnCancel = document.getElementById('sessionCookieModalBtnCancel');
  const sessionModalUsername = document.getElementById('sessionModalUsername');
  const sessionModalAccountId = document.getElementById('sessionModalAccountId');
  const formSessionCookie = document.getElementById('formSessionCookie');
  const sessionCookieInput = document.getElementById('sessionCookieInput');
  const btnSaveSessionCookie = document.getElementById('btnSaveSessionCookie');
  const sessionCookieFeedback = document.getElementById('sessionCookieFeedback');

  // ============================================================================
  // FUNÇÃO DE FORMATAÇÃO DE TELEFONE (MÁSCARA BRASIL E.164)
  // ============================================================================
  function formatPhoneBR(raw) {
    if (!raw) return 'Não informado';
    const digits = String(raw).replace(/\D/g, '');

    // Formato internacional com DDI 55
    if (digits.startsWith('55')) {
      const rest = digits.slice(2);
      if (rest.length === 10) {
        return `(${rest.slice(0, 2)}) ${rest.slice(2, 6)}-${rest.slice(6)}`;
      }
      if (rest.length === 11) {
        return `(${rest.slice(0, 2)}) ${rest.slice(2, 7)}-${rest.slice(7)}`;
      }
    }

    if (digits.length === 10) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    if (digits.length === 11) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    }

    return raw;
  }

  // ============================================================================
  // 1. CARREGAMENTO DE ESTATÍSTICAS E KPIS
  // ============================================================================
  async function loadStats() {
    try {
      const res = await fetch('/api/dashboard/stats');
      const data = await res.json();
      if (!data.success) return;

      const s = data.stats;
      valTotalLeads.textContent = s.totalLeads ?? 0;
      valNewLeads.textContent = `${s.newCount ?? 0} novos`;
      valInQualLeads.textContent = `${s.inQualificationCount ?? 0} triagem`;
      valQualifiedLeads.textContent = s.qualifiedLeads ?? 0;
      valLandline.textContent = s.landlineCount ?? 0;
      valMobile.textContent = s.mobileCount ?? 0;
      valAccounts.textContent = s.totalAccounts ?? 0;
      valAccountsDetail.textContent = `${s.scrapersCount ?? 0} Scrapers • ${s.sendersCount ?? 0} Senders`;
      valSentToday.textContent = s.sentToday ?? 0;

      if (s.miner) updateMinerUiStatus(s.miner);
      if (s.outbound) updateOutboundUiStatus(s.outbound);

    } catch (err) {
      console.error('Erro ao carregar stats:', err);
    }
  }

  function updateMinerUiStatus(state) {
    if (state.status === 'running') {
      minerStatusTag.className = 'status-pill running';
      minerStatusTag.textContent = 'Em Execução';
      if (minerConsoleStatus) minerConsoleStatus.textContent = 'RUNNING';
      btnRunMiner.disabled = true;
      minerSpinner.classList.remove('hidden');
      if (minerBtnIcon) minerBtnIcon.classList.add('hidden');
      minerBtnText.textContent = 'Processando no Maps...';
      minerFeedback.textContent = `Varrendo "${state.query}"...`;
      minerFeedback.className = 'feedback-text';
    } else if (state.status === 'completed') {
      minerStatusTag.className = 'status-pill completed';
      minerStatusTag.textContent = 'Concluído';
      if (minerConsoleStatus) minerConsoleStatus.textContent = 'IDLE';
      btnRunMiner.disabled = false;
      minerSpinner.classList.add('hidden');
      if (minerBtnIcon) minerBtnIcon.classList.remove('hidden');
      minerBtnText.textContent = 'Iniciar Mineração no Maps';
      if (state.lastResult) {
        minerFeedback.textContent = `Sucesso: ${state.lastResult.total} empresas mineradas.`;
        minerFeedback.className = 'feedback-text success';
      }
    } else if (state.status === 'error') {
      minerStatusTag.className = 'status-pill error';
      minerStatusTag.textContent = 'Falha';
      if (minerConsoleStatus) minerConsoleStatus.textContent = 'ERROR';
      btnRunMiner.disabled = false;
      minerSpinner.classList.add('hidden');
      if (minerBtnIcon) minerBtnIcon.classList.remove('hidden');
      minerBtnText.textContent = 'Tentar Novamente';
      minerFeedback.textContent = `Erro: ${state.error || 'Falha na extração'}`;
      minerFeedback.className = 'feedback-text error';
    } else {
      minerStatusTag.className = 'status-pill idle';
      minerStatusTag.textContent = 'Pronto';
      if (minerConsoleStatus) minerConsoleStatus.textContent = 'IDLE';
      btnRunMiner.disabled = false;
      minerSpinner.classList.add('hidden');
      if (minerBtnIcon) minerBtnIcon.classList.remove('hidden');
      minerBtnText.textContent = 'Iniciar Mineração no Maps';
    }
  }

  function updateOutboundUiStatus(state) {
    if (state.status === 'running') {
      outboundStatusTag.className = 'status-pill running';
      outboundStatusTag.textContent = 'Disparando';
      if (outboundConsoleStatus) outboundConsoleStatus.textContent = 'RUNNING';
      btnRunOutbound.disabled = true;
      outboundSpinner.classList.remove('hidden');
      if (outboundBtnIcon) outboundBtnIcon.classList.add('hidden');
      outboundBtnText.textContent = 'Disparando DMs...';
      outboundFeedback.textContent = `Auditoria e envio em andamento...`;
      outboundFeedback.className = 'feedback-text';
    } else if (state.status === 'completed') {
      outboundStatusTag.className = 'status-pill completed';
      outboundStatusTag.textContent = 'Concluído';
      if (outboundConsoleStatus) outboundConsoleStatus.textContent = 'IDLE';
      btnRunOutbound.disabled = false;
      outboundSpinner.classList.add('hidden');
      if (outboundBtnIcon) outboundBtnIcon.classList.remove('hidden');
      outboundBtnText.textContent = 'Disparar Outbound com IA';
      outboundFeedback.textContent = 'Disparos humanizados finalizados.';
      outboundFeedback.className = 'feedback-text success';
    } else if (state.status === 'error') {
      outboundStatusTag.className = 'status-pill error';
      outboundStatusTag.textContent = 'Falha';
      if (outboundConsoleStatus) outboundConsoleStatus.textContent = 'ERROR';
      btnRunOutbound.disabled = false;
      outboundSpinner.classList.add('hidden');
      if (outboundBtnIcon) outboundBtnIcon.classList.remove('hidden');
      outboundBtnText.textContent = 'Disparar Outbound com IA';
      outboundFeedback.textContent = `Erro: ${state.error || 'Falha no outbound'}`;
      outboundFeedback.className = 'feedback-text error';
    } else {
      outboundStatusTag.className = 'status-pill idle';
      outboundStatusTag.textContent = 'Pronto';
      if (outboundConsoleStatus) outboundConsoleStatus.textContent = 'IDLE';
      btnRunOutbound.disabled = false;
      outboundSpinner.classList.add('hidden');
      if (outboundBtnIcon) outboundBtnIcon.classList.remove('hidden');
      outboundBtnText.textContent = 'Disparar Outbound com IA';
    }
  }

  // ============================================================================
  // 2. CARREGAMENTO E RENDERIZAÇÃO DA TABELA DE LEADS
  // ============================================================================
  async function loadLeads() {
    try {
      const res = await fetch('/api/dashboard/leads');
      const data = await res.json();
      if (!data.success) {
        leadsTableBody.innerHTML = `<tr><td colspan="8" class="table-msg">Erro ao carregar leads: ${data.error}</td></tr>`;
        return;
      }

      allLeads = data.leads || [];
      renderLeadsTable();
    } catch (err) {
      console.error('Erro ao buscar leads:', err);
      leadsTableBody.innerHTML = `<tr><td colspan="8" class="table-msg">Falha na conexão com o servidor.</td></tr>`;
    }
  }

  function renderLeadsTable() {
    const searchTerm = (filterSearch.value || '').toLowerCase().trim();
    const sourceFilter = filterSource.value;
    const statusFilter = filterStatus.value;

    const filtered = allLeads.filter(lead => {
      if (searchTerm) {
        const textToSearch = [
          lead.name,
          lead.company_name,
          lead.phone,
          lead.niche,
          lead.identifier,
          lead.ai_summary
        ].filter(Boolean).join(' ').toLowerCase();

        if (!textToSearch.includes(searchTerm)) return false;
      }

      if (sourceFilter !== 'all' && lead.source !== sourceFilter) return false;
      if (statusFilter !== 'all') {
        if (statusFilter === 'no_whatsapp') {
          if (lead.status !== 'no_whatsapp' && lead.is_whatsapp_active !== 0) return false;
        } else if (lead.status !== statusFilter) {
          return false;
        }
      }

      return true;
    });

    tableCounter.textContent = `${filtered.length} registros`;

    if (filtered.length === 0) {
      leadsTableBody.innerHTML = `<tr><td colspan="8" class="table-msg">Nenhum registro encontrado para os critérios selecionados.</td></tr>`;
      return;
    }

    leadsTableBody.innerHTML = filtered.map((lead, idx) => {
      // 1. Telefone Formatado com Máscara e Badge
      let phoneDisplay = '<span style="color: var(--text-subtle);">Sem telefone</span>';
      if (lead.phone) {
        const formatted = formatPhoneBR(lead.phone);
        const isLandline = lead.phone_type === 'landline';
        const typeClass = isLandline ? 'phone-landline' : 'phone-mobile';
        const typeIcon = isLandline ? icons.landline : icons.mobile;
        const typeLabel = isLandline ? 'Fixo Comercial' : 'Celular';

        phoneDisplay = `
          <div style="display: flex; flex-direction: column; gap: 4px;">
            <span class="font-mono" style="font-weight: 500; font-size: 0.85rem;">${formatted}</span>
            <span class="badge-ui ${typeClass}">
              ${typeIcon}
              <span>${typeLabel}</span>
            </span>
          </div>
        `;
      }

      // 2. Coluna Empresa / Contato: NÃO repete o telefone embaixo
      let subtext = lead.niche || lead.identifier || '';
      if (lead.ai_summary) {
        if (lead.ai_summary.includes('Minerado GMN:')) {
          const parts = lead.ai_summary.split('|');
          subtext = parts[0].replace('Minerado GMN:', '').trim();
        } else if (lead.ai_summary.includes('Direct/Anúncio:')) {
          subtext = lead.niche || 'Inbound Direct';
        }
      }

      const companyCell = `
        <div class="company-cell">
          <span class="company-name">${escapeHtml(lead.company_name || lead.name || 'Empresa')}</span>
          <span class="company-sub" title="${escapeHtml(subtext)}">${escapeHtml(subtext)}</span>
        </div>
      `;

      // 3. WhatsApp Ativo Badge (Diferenciação: Ativo, Sem WhatsApp e Não verificado)
      let waBadge;
      if (lead.is_whatsapp_active === 1 || lead.is_whatsapp_active === '1') {
        waBadge = `<span class="badge-ui wa-active">${icons.check}<span>Ativo</span></span>`;
      } else if (
        lead.is_whatsapp_active === 0 ||
        lead.is_whatsapp_active === '0' ||
        lead.status === 'no_whatsapp' ||
        lead.status === 'invalid'
      ) {
        waBadge = `<span class="badge-ui wa-none">${icons.x}<span>Sem WhatsApp</span></span>`;
      } else {
        waBadge = `<span class="badge-ui wa-inactive"><span>Não verificado</span></span>`;
      }

      // 4. Avaliação Google (Uma única estrela SVG em linha)
      let ratingCell = `<span style="color: var(--text-subtle);">—</span>`;
      if (lead.ai_summary && lead.ai_summary.includes('Avaliação:')) {
        const match = lead.ai_summary.match(/Avaliação:\s*([\d,\.]+)\s*★?(?:\s*\(([\d\.]+)\s*avaliações\))?/i);
        if (match && match[1]) {
          const score = match[1].trim();
          const reviews = match[2] ? `(${match[2].trim()})` : '';
          ratingCell = `
            <div class="rating-cell">
              ${icons.star}
              <span class="rating-score">${score}</span>
              ${reviews ? `<span class="rating-reviews">${reviews}</span>` : ''}
            </div>
          `;
        }
      }

      // 5. Origem & Canais (Google Maps + @instagram unificados sem duplicação)
      let sourceBadges = [];
      if (lead.source === 'miner_gmn') {
        sourceBadges.push(`<span class="badge-ui source-gmn">${icons.mapPin}<span>Google Maps</span></span>`);
      } else if (lead.source === 'outbound_instagram') {
        sourceBadges.push(`<span class="badge-ui source-insta">${icons.instagram}<span>Instagram</span></span>`);
      } else if (lead.source === 'inbound_official') {
        sourceBadges.push(`<span class="badge-ui source-inbound">${icons.message}<span>Inbound IA</span></span>`);
      }

      if (lead.instagram && lead.source !== 'outbound_instagram') {
        const cleanIg = lead.instagram.replace(/^@/, '');
        sourceBadges.push(`
          <a href="https://instagram.com/${cleanIg}" target="_blank" rel="noopener noreferrer" class="badge-ui source-insta" title="Instagram Oficial: @${cleanIg}" style="text-decoration: none; display: inline-flex; align-items: center; gap: 4px;">
            ${icons.instagram}
            <span class="font-mono">@${cleanIg}</span>
          </a>
        `);
      }

      const sourceDisplay = `<div style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start;">${sourceBadges.join('')}</div>`;

      // 6. Status Badge
      let statusClass = 'status-new';
      let statusText = 'Novo';
      if (lead.status === 'qualified') {
        statusClass = 'status-qualified';
        statusText = 'Qualificado (ICP)';
      } else if (lead.status === 'in_qualification') {
        statusClass = 'status-in-qualification';
        statusText = 'Em Triagem';
      } else if (lead.status === 'disqualified') {
        statusClass = 'status-disqualified';
        statusText = 'Desqualificado';
      } else if (lead.status === 'no_whatsapp') {
        statusClass = 'status-disqualified';
        statusText = 'Sem WhatsApp';
      }
      const statusBadge = `<span class="badge-ui ${statusClass}">${statusText}</span>`;

      return `
        <tr data-lead-id="${lead.id}">
          <td class="font-mono" style="color: var(--text-subtle);">${idx + 1}</td>
          <td>${companyCell}</td>
          <td>${phoneDisplay}</td>
          <td>${waBadge}</td>
          <td>${ratingCell}</td>
          <td>${sourceDisplay}</td>
          <td>${statusBadge}</td>
          <td style="text-align: right; white-space: nowrap;">
            <div style="display: flex; align-items: center; justify-content: flex-end; gap: 6px;">
              <button class="btn btn-secondary btn-sm btn-open-modal" data-lead-id="${lead.id}" type="button" title="Ver dossiê completo">
                ${icons.eye}
                <span>Dossiê</span>
              </button>
              <button class="btn-delete-lead" data-lead-id="${lead.id}" data-name="${escapeHtml(lead.company_name || lead.name || 'Lead')}" type="button" title="Excluir este lead">
                ${icons.trash}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    // Listener para o modal
    document.querySelectorAll('.btn-open-modal').forEach(btn => {
      btn.addEventListener('click', () => {
        const leadId = btn.getAttribute('data-lead-id');
        openLeadModal(leadId);
      });
    });

    // Listener para exclusão de lead individual
    document.querySelectorAll('.btn-delete-lead').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const leadId = btn.getAttribute('data-lead-id');
        const name = btn.getAttribute('data-name');
        if (!confirm(`Deseja realmente excluir o lead "${name}"?`)) return;

        try {
          const res = await fetch(`/api/dashboard/leads/${leadId}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok || !data.success) {
            alert(`Erro ao excluir lead: ${data.error || 'Falha no servidor'}`);
            return;
          }
          await loadLeads();
          await loadStats();
        } catch (err) {
          alert(`Falha de conexão: ${err.message}`);
        }
      });
    });
  }

  // ============================================================================
  // 3. CARREGAMENTO DE EXPORTS (.XLSX)
  // ============================================================================
  async function loadExports() {
    try {
      const res = await fetch('/api/dashboard/exports');
      const data = await res.json();
      if (!data.success || !data.files || data.files.length === 0) {
        exportsList.innerHTML = `<div class="empty-placeholder">Nenhuma planilha gerada ainda.</div>`;
        return;
      }

      exportsList.innerHTML = data.files.map(file => {
        const formattedDate = new Date(file.createdAt).toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        });

        return `
          <div class="file-row">
            <div class="file-meta-group">
              ${icons.file}
              <span class="file-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</span>
              <span class="file-info-sub font-mono">${file.sizeFormatted} &bull; ${formattedDate}</span>
            </div>
            <a href="${file.downloadUrl}" class="btn btn-secondary btn-sm" download style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;">
              ${icons.download}
              <span>Baixar</span>
            </a>
          </div>
        `;
      }).join('');

    } catch (err) {
      console.error('Erro ao carregar exports:', err);
      exportsList.innerHTML = `<div class="empty-placeholder">Erro ao listar planilhas.</div>`;
    }
  }

  // ============================================================================
  // 4. SUBMISSÃO DE MINERAÇÃO NO GOOGLE MAPS
  // ============================================================================
  safeListen(formMiner, 'submit', async (e) => {
    e.preventDefault();
    const query = minerQuery ? minerQuery.value.trim() : '';
    const limit = minerLimit ? minerLimit.value : '5';
    if (!query) return;

    if (btnRunMiner) btnRunMiner.disabled = true;
    if (minerSpinner) minerSpinner.classList.remove('hidden');
    if (minerBtnIcon) minerBtnIcon.classList.add('hidden');
    if (minerBtnText) minerBtnText.textContent = 'Iniciando extração...';
    if (minerFeedback) {
      minerFeedback.textContent = 'Enviando comando para o robô...';
      minerFeedback.className = 'feedback-text';
    }

    try {
      const res = await fetch('/api/dashboard/miner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, limit })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (minerFeedback) {
          minerFeedback.textContent = `Erro: ${data.error || 'Falha ao iniciar mineração'}`;
          minerFeedback.className = 'feedback-text error';
        }
        if (btnRunMiner) btnRunMiner.disabled = false;
        if (minerSpinner) minerSpinner.classList.add('hidden');
        if (minerBtnIcon) minerBtnIcon.classList.remove('hidden');
        if (minerBtnText) minerBtnText.textContent = 'Iniciar Mineração no Maps';
        return;
      }

      if (minerFeedback) {
        minerFeedback.textContent = 'Robô em execução em background...';
        minerFeedback.className = 'feedback-text success';
      }
      startProgressPolling();

    } catch (err) {
      if (minerFeedback) {
        minerFeedback.textContent = `Falha de rede: ${err.message}`;
        minerFeedback.className = 'feedback-text error';
      }
      if (btnRunMiner) btnRunMiner.disabled = false;
      if (minerSpinner) minerSpinner.classList.add('hidden');
      if (minerBtnIcon) minerBtnIcon.classList.remove('hidden');
      if (minerBtnText) minerBtnText.textContent = 'Iniciar Mineração no Maps';
    }
  });

  // ============================================================================
  // 5. SUBMISSÃO DE OUTBOUND COM TRAVA DE SEGURANÇA E BANNER DE ERRO
  // ============================================================================
  safeListen(formOutbound, 'submit', async (e) => {
    e.preventDefault();
    const target = outboundTarget ? outboundTarget.value.trim() : '';
    const limit = outboundLimit ? outboundLimit.value : '25';

    // Reseta banner de erro e feedback anterior
    if (outboundErrorBanner) outboundErrorBanner.classList.add('hidden');
    if (outboundFeedback) {
      outboundFeedback.textContent = 'Verificando contas de Instagram cadastradas...';
      outboundFeedback.className = 'feedback-text';
    }

    // Estado temporário de verificação (NUNCA diz que está disparando antes do backend aprovar)
    if (btnRunOutbound) btnRunOutbound.disabled = true;
    if (outboundBtnText) outboundBtnText.textContent = 'Validando conexões...';

    try {
      const res = await fetch('/api/dashboard/outbound', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, limit })
      });
      const data = await res.json();

      // Trava de segurança: Se o servidor rejeitar (HTTP 400 ou sem contas)
      if (!res.ok || !data.success) {
        const errorMsg = data.error || 'Nenhuma conta Scraper/Sender conectada. Cadastre e autentique suas contas primeiro.';

        // Exibe erro em vermelho vivo e abre banner de alerta
        if (outboundFeedback) {
          outboundFeedback.textContent = errorMsg;
          outboundFeedback.className = 'feedback-text error';
        }
        if (outboundErrorMessage) outboundErrorMessage.textContent = errorMsg;
        if (outboundErrorBanner) outboundErrorBanner.classList.remove('hidden');

        // Reseta o botão para o estado pronto (NUNCA mente dizendo que disparou DMs)
        if (btnRunOutbound) btnRunOutbound.disabled = false;
        if (outboundSpinner) outboundSpinner.classList.add('hidden');
        if (outboundBtnIcon) outboundBtnIcon.classList.remove('hidden');
        if (outboundBtnText) outboundBtnText.textContent = 'Disparar Outbound com IA';

        // Registra log local no console
        appendConsoleLine(outboundConsoleLines, `[BLOQUEIO DE SEGURANÇA] ${errorMsg}`, 'error');
        return;
      }

      // Sucesso real: Inicia disparo
      if (btnRunOutbound) btnRunOutbound.disabled = true;
      if (outboundSpinner) outboundSpinner.classList.remove('hidden');
      if (outboundBtnIcon) outboundBtnIcon.classList.add('hidden');
      if (outboundBtnText) outboundBtnText.textContent = 'Disparando DMs...';
      if (outboundFeedback) {
        outboundFeedback.textContent = 'Auditoria e envio em andamento...';
        outboundFeedback.className = 'feedback-text';
      }

      appendConsoleLine(outboundConsoleLines, `[OUTBOUND INICIADO] Disparando para @${target} (limite ${limit})`, 'info');
      startProgressPolling();

    } catch (err) {
      if (outboundFeedback) {
        outboundFeedback.textContent = `Falha de rede: ${err.message}`;
        outboundFeedback.className = 'feedback-text error';
      }
      if (btnRunOutbound) btnRunOutbound.disabled = false;
      if (outboundSpinner) outboundSpinner.classList.add('hidden');
      if (outboundBtnIcon) outboundBtnIcon.classList.remove('hidden');
      if (outboundBtnText) outboundBtnText.textContent = 'Disparar Outbound com IA';
    }
  });

  // Ação de clique no banner de erro para conectar contas
  safeListen(btnErrorOpenSettings, 'click', () => {
    openSettingsModal('accounts');
  });

  // ============================================================================
  // 6. GERENCIAMENTO DE CONEXÕES & CONTAS INSTAGRAM (MODAL)
  // ============================================================================
  async function loadAccounts() {
    try {
      const res = await fetch('/api/dashboard/accounts');
      const data = await res.json();
      if (!data.success) {
        accountsTableBody.innerHTML = `<tr><td colspan="5" class="table-msg">Erro ao listar contas: ${data.error}</td></tr>`;
        return;
      }

      const accounts = data.accounts || [];
      accountsBadgeCount.textContent = `${accounts.length} ${accounts.length === 1 ? 'conta' : 'contas'}`;
      renderAccounts(accounts);
    } catch (err) {
      console.error('Erro ao carregar contas:', err);
      accountsTableBody.innerHTML = `<tr><td colspan="5" class="table-msg">Falha na conexão com o banco.</td></tr>`;
    }
  }

  function renderAccounts(accounts) {
    if (accounts.length === 0) {
      accountsTableBody.innerHTML = `<tr><td colspan="5" class="table-msg">Nenhuma conta secundária cadastrada. Adicione uma conta individual ou importe em lote acima.</td></tr>`;
      return;
    }

    accountsTableBody.innerHTML = accounts.map(acc => {
      const isScraper = acc.role === 'scraper';
      const roleBadge = isScraper
        ? `<span class="badge-ui badge-role-finder">Busca de Perfis</span>`
        : `<span class="badge-ui badge-role-sender">Disparo de DMs</span>`;

      const isReady = acc.has_session && acc.status === 'active';
      const isRestricted = acc.status === 'challenged';

      let sessionBadge = `<span class="badge-ui session-needs-auth"><span>Pedindo Código / Sessão</span></span>`;
      if (isReady) {
        sessionBadge = `<span class="badge-ui session-active">${icons.check}<span>Ativa e Pronta</span></span>`;
      } else if (isRestricted) {
        sessionBadge = `<span class="badge-ui session-challenged"><span>Restrita pelo Instagram</span></span>`;
      }

      const proxyText = acc.proxy ? `<span class="font-mono text-subtle" title="${escapeHtml(acc.proxy)}" style="display: block; font-size: 0.7rem;">Proxy ativo</span>` : '';
      const cookieBtnClass = isReady ? 'btn btn-secondary btn-xs btn-cookie-acc' : 'btn btn-primary-gold btn-xs btn-cookie-acc';
      const cookieBtnText = isReady ? 'Atualizar Sessão' : 'Colar Sessão';

      return `
        <tr data-acc-id="${acc.id}">
          <td>
            <div style="display: flex; flex-direction: column;">
              <span class="font-mono" style="font-weight: 600; color: var(--text-primary);">@${escapeHtml(acc.username)}</span>
              ${proxyText}
            </div>
          </td>
          <td>${roleBadge}</td>
          <td class="font-mono">${acc.sent_today} de ${acc.daily_limit || 25}</td>
          <td>${sessionBadge}</td>
          <td style="text-align: right;">
            <div style="display: flex; align-items: center; justify-content: flex-end; gap: 6px;">
              <button class="${cookieBtnClass}" data-id="${acc.id}" data-username="${escapeHtml(acc.username)}" type="button" title="Colar Cookie sessionid ou JSON do StorageState">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
                  <line x1="12" y1="22.08" x2="12" y2="12"/>
                </svg>
                <span>${cookieBtnText}</span>
              </button>
              <button class="btn btn-secondary btn-xs btn-login-acc" data-id="${acc.id}" data-username="${escapeHtml(acc.username)}" type="button" title="Abrir Chromium e fazer login">
                ${icons.login}
                <span>Navegador</span>
              </button>
              <button class="btn-delete-acc" data-id="${acc.id}" data-username="${escapeHtml(acc.username)}" type="button" title="Remover conta">
                ${icons.trash}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    // Wire up Cookie Import handlers
    document.querySelectorAll('.btn-cookie-acc').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const username = btn.getAttribute('data-username');
        openSessionCookieModal(id, username);
      });
    });

    // Wire up Login handlers
    document.querySelectorAll('.btn-login-acc').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const username = btn.getAttribute('data-username');
        handleAccountLogin(id, username, btn);
      });
    });

    // Wire up Delete handlers
    document.querySelectorAll('.btn-delete-acc').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const username = btn.getAttribute('data-username');
        handleAccountDelete(id, username);
      });
    });
  }

  // Formulário de Cadastro de Conta
  safeListen(formAddAccount, 'submit', async (e) => {
    e.preventDefault();
    const username = accUsername ? accUsername.value.trim().replace(/^@/, '') : '';
    const password = accPassword ? accPassword.value.trim() : '';
    const sessionCookie = accSessionCookie ? accSessionCookie.value.trim() : '';
    const role = accRole ? accRole.value : undefined;
    const daily_limit = parseInt(accLimit ? accLimit.value : '25', 10) || 25;
    const proxy = accProxy ? accProxy.value.trim() : '';

    if (!username) {
      if (addAccountFeedback) {
        addAccountFeedback.textContent = 'O nome de usuário é obrigatório.';
        addAccountFeedback.className = 'feedback-text error';
      }
      return;
    }

    if (!password && !sessionCookie) {
      if (addAccountFeedback) {
        addAccountFeedback.textContent = 'Informe a senha ou o cookie de sessão para cadastrar.';
        addAccountFeedback.className = 'feedback-text error';
      }
      return;
    }

    if (btnAddAccount) btnAddAccount.disabled = true;
    if (addAccountFeedback) {
      addAccountFeedback.textContent = 'Cadastrando conta no SQLite...';
      addAccountFeedback.className = 'feedback-text';
    }

    try {
      const res = await fetch('/api/dashboard/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password: password || undefined,
          sessionid: sessionCookie || undefined,
          role,
          daily_limit,
          proxy
        })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (addAccountFeedback) {
          addAccountFeedback.textContent = `Erro: ${data.error || 'Falha ao cadastrar conta'}`;
          addAccountFeedback.className = 'feedback-text error';
        }
        if (btnAddAccount) btnAddAccount.disabled = false;
        return;
      }

      if (addAccountFeedback) {
        const msg = data.sessionSaved
          ? 'Conta cadastrada e ativada imediatamente com cookies!'
          : 'Conta cadastrada com sucesso! Clique em "Colar Sessão" ou "Navegador" para ativar.';
        addAccountFeedback.textContent = msg;
        addAccountFeedback.className = 'feedback-text success';
      }
      formAddAccount.reset();
      if (btnAddAccount) btnAddAccount.disabled = false;

      await loadAccounts();
      await loadStats();

    } catch (err) {
      if (addAccountFeedback) {
        addAccountFeedback.textContent = `Falha de conexão: ${err.message}`;
        addAccountFeedback.className = 'feedback-text error';
      }
      if (btnAddAccount) btnAddAccount.disabled = false;
    }
  });

  // Alternar entre Cadastro Individual e Em Lote
  safeListen(btnToggleBatchMode, 'click', () => {
    if (!formBatchAccounts || !formAddAccount) return;
    const isBatchHidden = formBatchAccounts.classList.contains('hidden');
    if (isBatchHidden) {
      formBatchAccounts.classList.remove('hidden');
      formAddAccount.classList.add('hidden');
      if (btnToggleBatchText) btnToggleBatchText.textContent = 'Cadastrar Conta Individual';
      if (accBatchInput) accBatchInput.focus();
    } else {
      formBatchAccounts.classList.add('hidden');
      formAddAccount.classList.remove('hidden');
      if (btnToggleBatchText) btnToggleBatchText.textContent = 'Cadastrar Várias em Lote';
    }
  });

  // Cadastro de Contas em Lote
  safeListen(formBatchAccounts, 'submit', async (e) => {
    e.preventDefault();
    const rawList = accBatchInput ? accBatchInput.value.trim() : '';
    if (!rawList) {
      if (batchAccountFeedback) {
        batchAccountFeedback.textContent = 'Cole ao menos uma conta na lista (uma por linha).';
        batchAccountFeedback.className = 'feedback-text error';
      }
      return;
    }

    if (btnSubmitBatchAccounts) btnSubmitBatchAccounts.disabled = true;
    if (batchAccountFeedback) {
      batchAccountFeedback.textContent = 'Importando contas e distribuindo funções...';
      batchAccountFeedback.className = 'feedback-text';
    }

    try {
      const res = await fetch('/api/dashboard/accounts/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawList })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (batchAccountFeedback) {
          batchAccountFeedback.textContent = `Erro: ${data.error || 'Falha ao processar lote'}`;
          batchAccountFeedback.className = 'feedback-text error';
        }
        return;
      }

      if (batchAccountFeedback) {
        const errMsg = data.errorCount > 0 ? ` (${data.errorCount} ignoradas ou com erro)` : '';
        batchAccountFeedback.textContent = `${data.createdCount} contas cadastradas com sucesso!${errMsg}`;
        batchAccountFeedback.className = 'feedback-text success';
      }
      if (accBatchInput) accBatchInput.value = '';
      await loadAccounts();
      await loadStats();

    } catch (err) {
      if (batchAccountFeedback) {
        batchAccountFeedback.textContent = `Erro de conexão: ${err.message}`;
        batchAccountFeedback.className = 'feedback-text error';
      }
    } finally {
      if (btnSubmitBatchAccounts) btnSubmitBatchAccounts.disabled = false;
    }
  });

  // Copiar URL do Webhook do ManyChat para a Conta Oficial
  safeListen(btnCopyManyChatWebhook, 'click', async () => {
    const webhookUrl = `${window.location.origin}/api/inbound/webhook`;
    try {
      await navigator.clipboard.writeText(webhookUrl);
      if (btnCopyManyChatText) btnCopyManyChatText.textContent = 'Link Copiado!';
      setTimeout(() => {
        if (btnCopyManyChatText) btnCopyManyChatText.textContent = 'Ver Link de Integração ManyChat';
      }, 2500);
    } catch (_) {
      prompt('Copie a URL do Webhook do ManyChat abaixo:', webhookUrl);
    }
  });

  // Salvar Configurações da Conta Principal da Agência
  safeListen(formOfficialSettings, 'submit', async (e) => {
    e.preventDefault();
    if (btnSaveOfficialConfig) btnSaveOfficialConfig.disabled = true;
    if (officialConfigFeedback) {
      officialConfigFeedback.textContent = 'Salvando conta principal no SQLite...';
      officialConfigFeedback.className = 'feedback-text';
    }

    const payload = {
      OFFICIAL_INSTAGRAM_USER: cfgOfficialInstagram ? cfgOfficialInstagram.value.trim().replace(/^@/, '') : '',
      OFFICIAL_AI_ENABLED: cfgOfficialAiActive ? cfgOfficialAiActive.value : '1',
      OFFICIAL_ICP_CRITERIA: cfgOfficialIcpCriteria ? cfgOfficialIcpCriteria.value.trim() : ''
    };

    try {
      const res = await fetch('/api/dashboard/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (officialConfigFeedback) {
          officialConfigFeedback.textContent = `Erro ao salvar: ${data.error || 'Falha no servidor'}`;
          officialConfigFeedback.className = 'feedback-text error';
        }
        return;
      }

      if (officialConfigFeedback) {
        officialConfigFeedback.textContent = 'Configurações da conta principal salvas com sucesso!';
        officialConfigFeedback.className = 'feedback-text success';
      }
    } catch (err) {
      if (officialConfigFeedback) {
        officialConfigFeedback.textContent = `Erro de conexão: ${err.message}`;
        officialConfigFeedback.className = 'feedback-text error';
      }
    } finally {
      if (btnSaveOfficialConfig) btnSaveOfficialConfig.disabled = false;
    }
  });

  // Login Interativo Playwright (Modo Visível com preenchimento automático)
  async function handleAccountLogin(id, username, btn) {
    const originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="btn-spinner"></span><span>Abrindo Chromium...</span>`;
    addAccountFeedback.textContent = `Chromium aberto para @${username}. Digite ou aprove 2FA se solicitado na janela...`;
    addAccountFeedback.className = 'feedback-text';

    try {
      const res = await fetch(`/api/dashboard/accounts/${id}/login`, { method: 'POST' });
      const data = await res.json();

      if (!res.ok || !data.success) {
        addAccountFeedback.textContent = `Erro de login: ${data.error || 'Falha ao autenticar'}`;
        addAccountFeedback.className = 'feedback-text error';
        btn.disabled = false;
        btn.innerHTML = originalHtml;
        await loadAccounts();
        return;
      }

      addAccountFeedback.textContent = `Sucesso! Sessão salva para @${username} em data/sessions/${username}.json.`;
      addAccountFeedback.className = 'feedback-text success';
      btn.disabled = false;
      btn.innerHTML = originalHtml;

      await loadAccounts();
      await loadStats();

    } catch (err) {
      addAccountFeedback.textContent = `Erro: ${err.message}`;
      addAccountFeedback.className = 'feedback-text error';
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }

  // Remoção de Conta
  async function handleAccountDelete(id, username) {
    if (!confirm(`Deseja remover a conta @${username}? A sessão de cookies também será excluída.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/dashboard/accounts/${id}`, { method: 'DELETE' });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(`Erro ao remover conta: ${data.error}`);
        return;
      }

      addAccountFeedback.textContent = `Conta @${username} removida com sucesso.`;
      addAccountFeedback.className = 'feedback-text';
      await loadAccounts();
      await loadStats();
    } catch (err) {
      alert(`Erro de conexão: ${err.message}`);
    }
  }

  // ============================================================================
  // IMPORTAÇÃO DE COOKIES / SESSIONID (HEADLESS & VPS COMPATIBLE)
  // ============================================================================
  function openSessionCookieModal(accountId, username) {
    if (!sessionCookieModal) return;
    sessionModalAccountId.value = accountId;
    sessionModalUsername.textContent = `@${username}`;
    sessionCookieInput.value = '';
    sessionCookieFeedback.textContent = '';
    sessionCookieFeedback.className = 'feedback-text';
    btnSaveSessionCookie.disabled = false;
    sessionCookieModal.classList.remove('hidden');
    setTimeout(() => sessionCookieInput.focus(), 100);
  }

  function closeSessionCookieModal() {
    if (!sessionCookieModal) return;
    sessionCookieModal.classList.add('hidden');
  }

  if (sessionCookieModalClose) sessionCookieModalClose.addEventListener('click', closeSessionCookieModal);
  if (sessionCookieModalBtnCancel) sessionCookieModalBtnCancel.addEventListener('click', closeSessionCookieModal);
  if (sessionCookieModal) {
    sessionCookieModal.addEventListener('click', (e) => {
      if (e.target === sessionCookieModal) closeSessionCookieModal();
    });
  }

  if (formSessionCookie) {
    formSessionCookie.addEventListener('submit', async (e) => {
      e.preventDefault();
      const accountId = sessionModalAccountId.value;
      const rawInput = sessionCookieInput.value.trim();

      if (!rawInput) {
        sessionCookieFeedback.textContent = 'Cole o cookie sessionid ou o JSON da sessão.';
        sessionCookieFeedback.className = 'feedback-text error';
        return;
      }

      btnSaveSessionCookie.disabled = true;
      sessionCookieFeedback.textContent = 'Salvando e validando sessão...';
      sessionCookieFeedback.className = 'feedback-text';

      try {
        const res = await fetch(`/api/dashboard/accounts/${accountId}/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionid: rawInput })
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          sessionCookieFeedback.textContent = `Erro: ${data.error || 'Falha ao salvar sessão'}`;
          sessionCookieFeedback.className = 'feedback-text error';
          btnSaveSessionCookie.disabled = false;
          return;
        }

        sessionCookieFeedback.textContent = 'Sessão salva com sucesso!';
        sessionCookieFeedback.className = 'feedback-text success';
        btnSaveSessionCookie.disabled = false;

        await loadAccounts();
        await loadStats();

        setTimeout(() => {
          closeSessionCookieModal();
        }, 1200);

      } catch (err) {
        sessionCookieFeedback.textContent = `Erro de rede: ${err.message}`;
        sessionCookieFeedback.className = 'feedback-text error';
        btnSaveSessionCookie.disabled = false;
      }
    });
  }

  safeListen(btnRefreshAccounts, 'click', loadAccounts);

  // ============================================================================
  // 7. CONFIGURAÇÕES DE APIS, CRON & TEMPLATES (SQLITE & .ENV)
  // ============================================================================
  async function loadConfig() {
    try {
      // 1. Carregar lista de Kanbans/Destinos do CRM via Supabase (somente Admin)
      try {
        const destRes = await fetch('/api/dashboard/crm-destinations');
        const destData = await destRes.json();
        if (destData.success && Array.isArray(destData.destinations) && destData.destinations.length > 0 && cfgCrmDestination) {
          if (crmDestinationGroup) crmDestinationGroup.classList.remove('hidden');
          cfgCrmDestination.innerHTML = '';
          destData.destinations.forEach(d => {
            const opt = document.createElement('option');
            opt.value = d.token;
            opt.textContent = d.label || `${d.name || d.title || 'Legado Performance'} — ${d.email || 'atendimento@legadomidia.com'}`;
            if (d.user_id) opt.dataset.userId = d.user_id;
            cfgCrmDestination.appendChild(opt);
          });
        } else if (crmDestinationGroup) {
          crmDestinationGroup.classList.add('hidden');
          if (cfgCrmDestination) cfgCrmDestination.innerHTML = '';
        }
      } catch (e) {
        console.warn('Erro ao carregar destinos CRM:', e);
      }

      const res = await fetch('/api/dashboard/config');
      const data = await res.json();
      if (!data.success || !data.config) return;

      const c = data.config;
      if (cfgAiAgentName && c.AI_AGENT_NAME !== undefined) cfgAiAgentName.value = c.AI_AGENT_NAME;
      if (cfgCompanyName && c.COMPANY_NAME !== undefined) cfgCompanyName.value = c.COMPANY_NAME;
      if (cfgCompanyContext && c.COMPANY_CONTEXT !== undefined) cfgCompanyContext.value = c.COMPANY_CONTEXT;
      if (cfgAiQualificationRules && c.AI_QUALIFICATION_RULES !== undefined) cfgAiQualificationRules.value = c.AI_QUALIFICATION_RULES;
      if (c.OPENAI_API_KEY && cfgOpenAiKey) cfgOpenAiKey.value = c.OPENAI_API_KEY;
      if (c.SDR_NOTIFICATION_PHONE && cfgSdrPhone) cfgSdrPhone.value = c.SDR_NOTIFICATION_PHONE;
      if (cfgCloserPhone) cfgCloserPhone.value = c.CLOSER_WHATSAPP_PHONE || '';
      if (cfgCloserNotifyEnabled && c.CLOSER_NOTIFY_ENABLED !== undefined) cfgCloserNotifyEnabled.value = String(c.CLOSER_NOTIFY_ENABLED);
      if (cfgWaAiAutoReply && c.WHATSAPP_AI_AUTOREPLY_ENABLED !== undefined) cfgWaAiAutoReply.value = String(c.WHATSAPP_AI_AUTOREPLY_ENABLED);
      if (c.CRM_WEBHOOK_URL && cfgCrmWebhook) cfgCrmWebhook.value = c.CRM_WEBHOOK_URL;
      if (cfgCrmApiKey && c.CRM_API_KEY) cfgCrmApiKey.value = c.CRM_API_KEY;
      if (cfgWaMinDelay && c.WHATSAPP_MIN_DELAY) cfgWaMinDelay.value = c.WHATSAPP_MIN_DELAY;
      if (cfgWaMaxDelay && c.WHATSAPP_MAX_DELAY) cfgWaMaxDelay.value = c.WHATSAPP_MAX_DELAY;
      if (cfgWaScheduleStart && c.WHATSAPP_SCHEDULE_START) cfgWaScheduleStart.value = c.WHATSAPP_SCHEDULE_START;
      if (cfgWaScheduleEnd && c.WHATSAPP_SCHEDULE_END) cfgWaScheduleEnd.value = c.WHATSAPP_SCHEDULE_END;
      if (cfgWaScheduleDays && c.WHATSAPP_SCHEDULE_DAYS) cfgWaScheduleDays.value = c.WHATSAPP_SCHEDULE_DAYS;
      if (cfgWaDailyLimit && c.WHATSAPP_DAILY_LIMIT) cfgWaDailyLimit.value = c.WHATSAPP_DAILY_LIMIT;
      if (cfgWaAutoMineEnabled && c.WHATSAPP_AUTO_MINE_ENABLED !== undefined) cfgWaAutoMineEnabled.value = String(c.WHATSAPP_AUTO_MINE_ENABLED);
      if (cfgWaAutoMineLimit && c.WHATSAPP_AUTO_MINE_LIMIT) cfgWaAutoMineLimit.value = c.WHATSAPP_AUTO_MINE_LIMIT;
      if (cfgWaOnlyWithoutWebsite && c.WHATSAPP_ONLY_WITHOUT_WEBSITE !== undefined) cfgWaOnlyWithoutWebsite.value = String(c.WHATSAPP_ONLY_WITHOUT_WEBSITE);
      if (cfgWaAutoMineQueries && c.WHATSAPP_AUTO_MINE_QUERIES !== undefined) cfgWaAutoMineQueries.value = c.WHATSAPP_AUTO_MINE_QUERIES;
      if (cfgWaPitchTemplate && (c.WHATSAPP_COLD_PITCH_TEMPLATE || c.WHATSAPP_PITCH_TEMPLATE)) {
        cfgWaPitchTemplate.value = c.WHATSAPP_COLD_PITCH_TEMPLATE || c.WHATSAPP_PITCH_TEMPLATE;
      }
      if (cfgInstaColdTemplate && c.INSTAGRAM_COLD_PITCH_TEMPLATE) {
        cfgInstaColdTemplate.value = c.INSTAGRAM_COLD_PITCH_TEMPLATE;
      }
      if (cfgAmandaInbound && c.AMANDA_INBOUND_INSTRUCTIONS) {
        cfgAmandaInbound.value = c.AMANDA_INBOUND_INSTRUCTIONS;
      }
      if (cfgAmandaOutbound && c.AMANDA_OUTBOUND_INSTRUCTIONS) {
        cfgAmandaOutbound.value = c.AMANDA_OUTBOUND_INSTRUCTIONS;
      }
      if (cfgIcpMinRevenue && c.ICP_MIN_REVENUE) {
        cfgIcpMinRevenue.value = c.ICP_MIN_REVENUE;
      }
      if (cfgCrmDestination && c.CRM_DESTINATION_TOKEN) {
        cfgCrmDestination.value = c.CRM_DESTINATION_TOKEN;
      } else if (cfgCrmDestination && c.CRM_WEBHOOK_URL) {
        const parts = c.CRM_WEBHOOK_URL.split('/api/capture/');
        if (parts[1]) {
          cfgCrmDestination.value = parts[1].trim();
        }
      }

      // Configurações da Conta Principal Oficial (Meta / Inbound)
      if (cfgOfficialInstagram && c.OFFICIAL_INSTAGRAM_USER) cfgOfficialInstagram.value = c.OFFICIAL_INSTAGRAM_USER;
      if (cfgOfficialAiActive && c.OFFICIAL_AI_ENABLED !== undefined) cfgOfficialAiActive.value = String(c.OFFICIAL_AI_ENABLED);
      if (cfgOfficialIcpCriteria && c.OFFICIAL_ICP_CRITERIA) cfgOfficialIcpCriteria.value = c.OFFICIAL_ICP_CRITERIA;
    } catch (err) {
      console.error('Erro ao carregar configurações:', err);
    }
  }

  // Atualiza automaticamente o webhook do CRM ao trocar o Kanban no select
  safeListen(cfgCrmDestination, 'change', () => {
    if (!cfgCrmDestination || !cfgCrmWebhook) return;
    const token = cfgCrmDestination.value;
    if (token) {
      cfgCrmWebhook.value = `https://central.legadomidia.com/api/capture/${token}`;
    }
  });

  safeListen(formApiSettings, 'submit', async (e) => {
    e.preventDefault();
    if (btnSaveConfig) btnSaveConfig.disabled = true;
    if (configFeedback) {
      configFeedback.textContent = 'Gravando parâmetros no SQLite e .env...';
      configFeedback.className = 'feedback-text';
    }

    const payload = {
      AI_AGENT_NAME: cfgAiAgentName ? cfgAiAgentName.value.trim() : '',
      COMPANY_NAME: cfgCompanyName ? cfgCompanyName.value.trim() : '',
      COMPANY_CONTEXT: cfgCompanyContext ? cfgCompanyContext.value.trim() : '',
      AI_QUALIFICATION_RULES: cfgAiQualificationRules ? cfgAiQualificationRules.value.trim() : '',
      OPENAI_API_KEY: cfgOpenAiKey ? cfgOpenAiKey.value.trim() : '',
      SDR_NOTIFICATION_PHONE: cfgSdrPhone ? cfgSdrPhone.value.trim() : '',
      CLOSER_WHATSAPP_PHONE: cfgCloserPhone ? cfgCloserPhone.value.trim() : '',
      CLOSER_NOTIFY_ENABLED: cfgCloserNotifyEnabled ? cfgCloserNotifyEnabled.value : '0',
      WHATSAPP_AI_AUTOREPLY_ENABLED: cfgWaAiAutoReply ? cfgWaAiAutoReply.value : '1',
      CRM_WEBHOOK_URL: cfgCrmWebhook ? cfgCrmWebhook.value.trim() : '',
      CRM_API_KEY: cfgCrmApiKey ? cfgCrmApiKey.value.trim() : '',
      CRM_DESTINATION_TOKEN: cfgCrmDestination ? cfgCrmDestination.value.trim() : '',
      ICP_MIN_REVENUE: cfgIcpMinRevenue ? parseInt(cfgIcpMinRevenue.value, 10) || 30000 : 30000,
      WHATSAPP_MIN_DELAY: cfgWaMinDelay ? parseInt(cfgWaMinDelay.value, 10) : 300,
      WHATSAPP_MAX_DELAY: cfgWaMaxDelay ? parseInt(cfgWaMaxDelay.value, 10) : 600,
      WHATSAPP_DAILY_LIMIT: cfgWaDailyLimit ? parseInt(cfgWaDailyLimit.value, 10) || 20 : 20,
      WHATSAPP_SCHEDULE_START: cfgWaScheduleStart ? cfgWaScheduleStart.value : '09:00',
      WHATSAPP_SCHEDULE_END: cfgWaScheduleEnd ? cfgWaScheduleEnd.value : '18:00',
      WHATSAPP_SCHEDULE_DAYS: cfgWaScheduleDays ? cfgWaScheduleDays.value : '1,2,3,4,5',
      WHATSAPP_AUTO_MINE_ENABLED: cfgWaAutoMineEnabled ? cfgWaAutoMineEnabled.value : '0',
      WHATSAPP_AUTO_MINE_LIMIT: cfgWaAutoMineLimit ? parseInt(cfgWaAutoMineLimit.value, 10) || 25 : 25,
      WHATSAPP_ONLY_WITHOUT_WEBSITE: cfgWaOnlyWithoutWebsite ? cfgWaOnlyWithoutWebsite.value : '0',
      WHATSAPP_AUTO_MINE_QUERIES: cfgWaAutoMineQueries ? cfgWaAutoMineQueries.value.trim() : '',
      WHATSAPP_PITCH_TEMPLATE: cfgWaPitchTemplate ? cfgWaPitchTemplate.value.trim() : '',
      WHATSAPP_COLD_PITCH_TEMPLATE: cfgWaPitchTemplate ? cfgWaPitchTemplate.value.trim() : '',
      INSTAGRAM_COLD_PITCH_TEMPLATE: cfgInstaColdTemplate ? cfgInstaColdTemplate.value.trim() : '',
      AMANDA_INBOUND_INSTRUCTIONS: cfgAmandaInbound ? cfgAmandaInbound.value.trim() : '',
      AMANDA_OUTBOUND_INSTRUCTIONS: cfgAmandaOutbound ? cfgAmandaOutbound.value.trim() : ''
    };

    try {
      const res = await fetch('/api/dashboard/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (configFeedback) {
          configFeedback.textContent = `Erro ao salvar: ${data.error || 'Falha no servidor'}`;
          configFeedback.className = 'feedback-text error';
        }
        if (btnSaveConfig) btnSaveConfig.disabled = false;
        return;
      }

      if (configFeedback) {
        configFeedback.textContent = 'Configurações salvas no SQLite e .env com sucesso!';
        configFeedback.className = 'feedback-text success';
      }
      if (btnSaveConfig) btnSaveConfig.disabled = false;

      await loadWaDispatcherStatus();

    } catch (err) {
      if (configFeedback) {
        configFeedback.textContent = `Erro de conexão: ${err.message}`;
        configFeedback.className = 'feedback-text error';
      }
      if (btnSaveConfig) btnSaveConfig.disabled = false;
    }
  });

  // Restaurar templates de mensagens e instruções da IA para os padrões de fábrica
  safeListen(btnResetTemplates, 'click', async () => {
    if (!confirm('Deseja restaurar os textos e instruções padrão da IA para sua conta?')) {
      return;
    }
    if (btnResetTemplates) btnResetTemplates.disabled = true;
    try {
      const res = await fetch('/api/dashboard/config/reset-templates', { method: 'POST' });
      const data = await res.json();
      if (data.success && data.templates) {
        const t = data.templates;
        if (cfgAiAgentName && t.AI_AGENT_NAME) cfgAiAgentName.value = t.AI_AGENT_NAME;
        if (cfgCompanyName && t.COMPANY_NAME) cfgCompanyName.value = t.COMPANY_NAME;
        if (cfgCompanyContext && t.COMPANY_CONTEXT) cfgCompanyContext.value = t.COMPANY_CONTEXT;
        if (cfgAiQualificationRules && t.AI_QUALIFICATION_RULES) cfgAiQualificationRules.value = t.AI_QUALIFICATION_RULES;
        if (cfgWaPitchTemplate) cfgWaPitchTemplate.value = t.WHATSAPP_COLD_PITCH_TEMPLATE || t.whatsapp_cold_pitch_template || '';
        if (cfgInstaColdTemplate) cfgInstaColdTemplate.value = t.INSTAGRAM_COLD_PITCH_TEMPLATE || t.instagram_cold_pitch_template || '';
        if (cfgAmandaInbound) cfgAmandaInbound.value = t.AMANDA_INBOUND_INSTRUCTIONS || t.amanda_inbound_instructions || '';
        if (cfgAmandaOutbound) cfgAmandaOutbound.value = t.AMANDA_OUTBOUND_INSTRUCTIONS || t.amanda_outbound_instructions || '';
        if (cfgIcpMinRevenue) cfgIcpMinRevenue.value = t.ICP_MIN_REVENUE || t.icp_min_revenue || 30000;
        if (configFeedback) {
          configFeedback.textContent = 'Textos e instruções restaurados para o padrão original com sucesso!';
          configFeedback.className = 'feedback-text success';
        }
      }
    } catch (err) {
      alert('Erro ao restaurar textos padrão: ' + err.message);
    } finally {
      if (btnResetTemplates) btnResetTemplates.disabled = false;
    }
  });

  // Validação Ativa de WhatsApp dos Leads (wa-checker.js Baileys Nativo)
  safeListen(btnValidateLeadsWa, 'click', async () => {
    if (btnValidateLeadsWa) btnValidateLeadsWa.disabled = true;
    if (waValidationFeedback) {
      waValidationFeedback.textContent = 'Consultando o WhatsApp Baileys Nativo para validar leads (fixos e celulares)...';
      waValidationFeedback.className = 'feedback-text';
    }

    try {
      const res = await fetch('/api/dashboard/validate-leads-wa', { method: 'POST' });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (waValidationFeedback) {
          waValidationFeedback.textContent = `Erro: ${data.error || 'Falha ao validar WhatsApp'}`;
          waValidationFeedback.className = 'feedback-text error';
        }
        if (btnValidateLeadsWa) btnValidateLeadsWa.disabled = false;
        return;
      }

      if (waValidationFeedback) {
        waValidationFeedback.textContent = data.message || 'Leads validados com sucesso!';
        waValidationFeedback.className = 'feedback-text success';
      }
      if (btnValidateLeadsWa) btnValidateLeadsWa.disabled = false;

      await loadLeads();
      await loadStats();

    } catch (err) {
      if (waValidationFeedback) {
        waValidationFeedback.textContent = `Falha de rede: ${err.message}`;
        waValidationFeedback.className = 'feedback-text error';
      }
      if (btnValidateLeadsWa) btnValidateLeadsWa.disabled = false;
    }
  });

  // Revalidação Rápida de WhatsApp diretamente no cabeçalho da tabela de leads
  safeListen(btnRevalidateWaTable, 'click', async () => {
    if (btnRevalidateWaTable) btnRevalidateWaTable.disabled = true;
    if (btnRevalidateWaTableText) btnRevalidateWaTableText.textContent = 'Validando no WhatsApp...';

    try {
      const res = await fetch('/api/dashboard/revalidate-whatsapp', { method: 'POST' });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.error || 'Falha ao revalidar WhatsApp. Certifique-se de que o WhatsApp está conectado.');
        return;
      }

      await loadLeads();
      await loadStats();
      alert(data.message || 'Leads revalidados com sucesso!');
    } catch (err) {
      alert(`Falha de conexão: ${err.message}`);
    } finally {
      if (btnRevalidateWaTable) btnRevalidateWaTable.disabled = false;
      if (btnRevalidateWaTableText) btnRevalidateWaTableText.textContent = 'Revalidar WhatsApp';
    }
  });

  // ============================================================================
  // 8. LOGS EM TEMPO REAL (MINI-CONSOLES)
  // ============================================================================
  async function pollLogs() {
    try {
      const res = await fetch('/api/dashboard/logs?limit=50');
      const data = await res.json();
      if (!data.success || !data.logs) return;

      const logs = data.logs;
      const minerLogs = logs.filter(l => l.module === 'miner');
      const outboundLogs = logs.filter(l => l.module === 'outbound');

      if (minerLogs.length > 0 && minerConsoleLines) {
        renderConsole(minerConsoleLines, minerLogs);
      }
      if (outboundLogs.length > 0 && outboundConsoleLines) {
        renderConsole(outboundConsoleLines, outboundLogs);
      }
    } catch (err) {
      // Falha silenciosa no log polling
    }
  }

  function renderConsole(container, logs) {
    container.innerHTML = logs.map(l => {
      let cls = 'text-muted';
      if (l.level === 'error') cls = 'text-error';
      else if (l.level === 'warn') cls = 'text-warn';
      else if (l.level === 'success') cls = 'text-success';
      else if (l.level === 'info') cls = 'text-info';

      const timeStr = l.timestamp || '';
      return `<div class="console-line ${cls}">[${timeStr}] ${escapeHtml(l.message)}</div>`;
    }).join('');
    container.scrollTop = container.scrollHeight;
  }

  function appendConsoleLine(container, message, level = 'info') {
    if (!container) return;
    const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    let cls = 'text-muted';
    if (level === 'error') cls = 'text-error';
    else if (level === 'success') cls = 'text-success';
    else if (level === 'info') cls = 'text-info';

    const div = document.createElement('div');
    div.className = `console-line ${cls}`;
    div.textContent = `[${time}] ${message}`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  // ============================================================================
  // 9. NAVEGAÇÃO DE ABAS E CONTROLE DOS MODAIS
  // ============================================================================
  function openSettingsModal(defaultTab = 'accounts') {
    if (settingsModal) settingsModal.classList.remove('hidden');
    switchSettingsTab(defaultTab);
    loadAccounts();
    loadConfig();
    if (currentUser && currentUser.role === 'admin') {
      loadAdminUsers();
    }
  }

  function closeSettingsModal() {
    if (settingsModal) settingsModal.classList.add('hidden');
  }

  function switchSettingsTab(tab) {
    const isAdmin = Boolean(currentUser && currentUser.role === 'admin');
    const targetTab = (tab === 'clients' && !isAdmin) ? 'accounts' : tab;

    if (btnTabAccounts) btnTabAccounts.classList.toggle('active', targetTab === 'accounts');
    if (btnTabApis) btnTabApis.classList.toggle('active', targetTab === 'apis');
    if (btnTabClients) btnTabClients.classList.toggle('active', targetTab === 'clients');

    if (tabAccountsContent) tabAccountsContent.classList.toggle('hidden', targetTab !== 'accounts');
    if (tabApisContent) tabApisContent.classList.toggle('hidden', targetTab !== 'apis');
    if (tabClientsContent) tabClientsContent.classList.toggle('hidden', targetTab !== 'clients');

    if (targetTab === 'clients' && isAdmin) {
      loadAdminUsers();
    }
  }

  safeListen(btnOpenSettings, 'click', () => openSettingsModal('accounts'));
  safeListen(btnOpenAdminClients, 'click', () => openSettingsModal('clients'));
  safeListen(kpiAccountsCard, 'click', () => openSettingsModal('accounts'));
  safeListen(settingsModalClose, 'click', closeSettingsModal);
  safeListen(settingsModalBtnClose, 'click', closeSettingsModal);
  safeListen(btnTabAccounts, 'click', () => switchSettingsTab('accounts'));
  safeListen(btnTabApis, 'click', () => switchSettingsTab('apis'));
  safeListen(btnTabClients, 'click', () => switchSettingsTab('clients'));
  safeListen(btnRefreshUsers, 'click', () => loadAdminUsers());

  // ============================================================================
  // 9.1 GESTÃO DE CLIENTES SAAS (SOMENTE ADMIN)
  // ============================================================================
  async function loadAdminUsers() {
    if (!currentUser || currentUser.role !== 'admin' || !usersTableBody) return;
    try {
      const res = await fetch('/api/admin/users');
      const data = await res.json();
      if (!res.ok || !data.success) return;

      const users = data.users || [];
      if (usersBadgeCount) usersBadgeCount.textContent = `${users.length} usuário${users.length === 1 ? '' : 's'}`;

      if (users.length === 0) {
        usersTableBody.innerHTML = '<tr><td colspan="6" class="table-msg">Nenhum usuário cadastrado.</td></tr>';
        return;
      }

      usersTableBody.innerHTML = users.map(u => {
        const isAdminRow = u.role === 'admin';
        const isActive = Number(u.active) === 1;
        const statusPill = isActive
          ? '<span class="status-pill running">Ativo</span>'
          : '<span class="status-pill" style="background: rgba(239,68,68,0.12); color: var(--red); border-color: rgba(239,68,68,0.3);">Inativo</span>';
        const roleBadge = isAdminRow
          ? '<span class="badge-official" style="font-size: 10px;">ADMIN</span>'
          : '<span class="records-pill font-mono">USER</span>';
        const editBtn = `<button type="button" class="btn btn-secondary btn-xs btn-edit-user" data-user-id="${u.id}" data-user-email="${escapeHtml(u.email)}" data-max-chips="${u.max_chips}" data-role="${u.role}">Editar</button>`;
        const toggleBtn = isAdminRow
          ? '<span style="font-size: 11px; color: var(--text-muted);">Admin Protegido</span>'
          : `<button type="button" class="btn ${isActive ? 'btn-secondary' : 'btn-emerald'} btn-xs btn-toggle-user-active" data-user-id="${u.id}" data-next-active="${isActive ? '0' : '1'}" style="${isActive ? 'color: var(--red); border-color: var(--red-border);' : ''}">
               ${isActive ? 'Desativar' : 'Ativar'}
             </button>`;

        return `
          <tr>
            <td class="font-mono" style="font-size: 12px;">${escapeHtml(u.email)}</td>
            <td>${roleBadge}</td>
            <td class="font-mono">${u.connected_chips || 0} / ${u.max_chips}</td>
            <td class="font-mono">${u.leads_count || 0}</td>
            <td>${statusPill}</td>
            <td style="text-align: right;">
              <div style="display: inline-flex; align-items: center; gap: 6px;">
                ${editBtn}
                ${toggleBtn}
              </div>
            </td>
          </tr>
        `;
      }).join('');

      usersTableBody.querySelectorAll('.btn-edit-user').forEach(btn => {
        btn.addEventListener('click', () => {
          if (!editUserBox) return;
          if (editUserId) editUserId.value = btn.dataset.userId || '';
          if (editUserEmailLabel) editUserEmailLabel.textContent = btn.dataset.userEmail || '';
          if (editUserPassword) editUserPassword.value = '';
          if (editUserMaxChips) editUserMaxChips.value = btn.dataset.maxChips || '1';
          if (editUserRole) {
            const isTargetAdmin = btn.dataset.role === 'admin';
            editUserRole.value = btn.dataset.role || 'user';
            editUserRole.disabled = isTargetAdmin;
          }
          if (editUserFeedback) {
            editUserFeedback.textContent = '';
            editUserFeedback.className = 'feedback-text';
          }
          editUserBox.classList.remove('hidden');
          editUserBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      });

      usersTableBody.querySelectorAll('.btn-toggle-user-active').forEach(btn => {
        btn.addEventListener('click', async () => {
          const targetId = btn.dataset.userId;
          const nextActive = btn.dataset.nextActive === '1';
          btn.disabled = true;
          try {
            const resToggle = await fetch(`/api/admin/users/${targetId}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ active: nextActive })
            });
            const dataToggle = await resToggle.json();
            if (!resToggle.ok || !dataToggle.success) {
              alert(dataToggle.error || 'Erro ao atualizar acesso do usuário.');
            }
            await loadAdminUsers();
          } catch (err) {
            alert('Falha de rede: ' + err.message);
          } finally {
            btn.disabled = false;
          }
        });
      });
    } catch (err) {
      console.error('Erro ao carregar clientes SaaS:', err);
    }
  }

  safeListen(formCreateUser, 'submit', async (e) => {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'admin') return;
    if (btnCreateUser) btnCreateUser.disabled = true;
    if (createUserFeedback) {
      createUserFeedback.textContent = 'Criando conta de cliente...';
      createUserFeedback.className = 'feedback-text';
    }

    try {
      const payload = {
        email: newUserEmail ? newUserEmail.value.trim() : '',
        password: newUserPassword ? newUserPassword.value : '',
        max_chips: newUserMaxChips ? parseInt(newUserMaxChips.value, 10) || 1 : 1,
        role: newUserRole ? newUserRole.value : 'user'
      };
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (createUserFeedback) {
          createUserFeedback.textContent = data.error || 'Erro ao criar usuário.';
          createUserFeedback.className = 'feedback-text error';
        }
      } else {
        if (createUserFeedback) {
          createUserFeedback.textContent = `Cliente ${data.user.email} criado com sucesso (max_chips=${data.user.max_chips})!`;
          createUserFeedback.className = 'feedback-text success';
        }
        formCreateUser.reset();
        if (newUserMaxChips) newUserMaxChips.value = 1;
        await loadAdminUsers();
      }
    } catch (err) {
      if (createUserFeedback) {
        createUserFeedback.textContent = 'Erro de conexão: ' + err.message;
        createUserFeedback.className = 'feedback-text error';
      }
    } finally {
      if (btnCreateUser) btnCreateUser.disabled = false;
    }
  });

  safeListen(btnCancelEditUser, 'click', () => {
    if (editUserBox) editUserBox.classList.add('hidden');
    if (editUserPassword) editUserPassword.value = '';
    if (editUserFeedback) editUserFeedback.textContent = '';
  });

  safeListen(formEditUser, 'submit', async (e) => {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'admin') return;
    const targetId = editUserId ? Number(editUserId.value) : 0;
    if (!targetId) return;

    if (btnSaveEditUser) btnSaveEditUser.disabled = true;
    if (editUserFeedback) {
      editUserFeedback.textContent = 'Salvando alterações...';
      editUserFeedback.className = 'feedback-text';
    }

    try {
      const payload = {
        max_chips: editUserMaxChips ? Math.max(1, parseInt(editUserMaxChips.value, 10) || 1) : 1
      };
      if (editUserRole && !editUserRole.disabled) {
        payload.role = editUserRole.value;
      }
      const nextPass = editUserPassword ? editUserPassword.value : '';
      if (nextPass && nextPass.trim() !== '') {
        payload.password = nextPass;
      }

      const res = await fetch(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (editUserFeedback) {
          editUserFeedback.textContent = data.error || 'Erro ao atualizar cliente.';
          editUserFeedback.className = 'feedback-text error';
        }
      } else {
        if (editUserFeedback) {
          editUserFeedback.textContent = `Cliente atualizado com sucesso (max_chips=${data.user.max_chips})!`;
          editUserFeedback.className = 'feedback-text success';
        }
        if (editUserPassword) editUserPassword.value = '';
        await loadAdminUsers();
        if (Number(targetId) === Number(currentUser.id)) {
          currentUser.max_chips = data.user.max_chips;
          fetchWhatsAppStatus();
        }
      }
    } catch (err) {
      if (editUserFeedback) {
        editUserFeedback.textContent = 'Erro de conexão: ' + err.message;
        editUserFeedback.className = 'feedback-text error';
      }
    } finally {
      if (btnSaveEditUser) btnSaveEditUser.disabled = false;
    }
  });
  safeListen(btnOpenWaModalFromSettings, 'click', () => {
    closeSettingsModal();
    openWhatsAppModal();
  });
  safeListen(btnOpenWaModalFromSettingsBig, 'click', () => {
    closeSettingsModal();
    openWhatsAppModal();
  });

  safeListen(settingsModal, 'click', (e) => {
    if (e.target === settingsModal) closeSettingsModal();
  });

  // Modal do Lead
  let currentModalLeadId = null;
  let currentModalLeadAiPaused = false;

  function renderLeadAiState(isPaused) {
    currentModalLeadAiPaused = Boolean(isPaused);
    if (modalAiPausedBadge) {
      if (currentModalLeadAiPaused) {
        modalAiPausedBadge.textContent = 'IA Pausada (Humano)';
        modalAiPausedBadge.className = 'status-pill';
        modalAiPausedBadge.style.cssText = 'font-size: 11px; background: rgba(245,158,11,0.16); color: var(--amber); border-color: rgba(245,158,11,0.4);';
      } else {
        modalAiPausedBadge.textContent = 'IA Ativa';
        modalAiPausedBadge.className = 'status-pill running';
        modalAiPausedBadge.style.cssText = 'font-size: 11px;';
      }
    }
    if (btnToggleLeadAiText) {
      btnToggleLeadAiText.textContent = currentModalLeadAiPaused ? 'Retomar IA' : 'Pausar IA';
    }
  }

  async function openLeadModal(leadId) {
    currentModalLeadId = leadId;
    if (btnSyncCrmLead) {
      btnSyncCrmLead.disabled = false;
      if (btnSyncCrmLeadText) btnSyncCrmLeadText.textContent = 'Enviar Dossiê para o CRM';
    }
    if (btnNotifyCloserLead) {
      btnNotifyCloserLead.disabled = false;
      if (btnNotifyCloserLeadText) btnNotifyCloserLeadText.textContent = 'Notificar Closer';
    }
    renderLeadAiState(false);
    leadModal.classList.remove('hidden');
    modalCompanyName.textContent = 'Carregando...';
    modalIdentifier.textContent = '';
    modalPhone.textContent = '-';
    modalPhoneType.textContent = '-';
    modalNiche.textContent = '-';
    modalRevenue.textContent = '-';
    modalSummary.textContent = '-';
    modalChatHistory.innerHTML = `<div class="table-msg">Resgatando histórico no SQLite WAL...</div>`;

    try {
      const res = await fetch(`/api/dashboard/leads/${leadId}/history`);
      const data = await res.json();

      if (!data.success || !data.lead) {
        modalCompanyName.textContent = 'Erro ao carregar';
        modalChatHistory.innerHTML = `<div class="empty-placeholder">Lead não encontrado no banco.</div>`;
        return;
      }

      const lead = data.lead;
      renderLeadAiState(Number(lead.ai_paused) === 1);
      modalCompanyName.textContent = lead.company_name || lead.name || 'Lead Cadastrado';
      modalIdentifier.textContent = lead.identifier || '';
      modalPhone.textContent = formatPhoneBR(lead.phone);
      modalPhoneType.textContent = lead.phone_type === 'landline' ? 'Fixo Comercial (B2B)' : (lead.phone_type === 'mobile' ? 'Celular Móvel' : 'Não classificado');
      modalNiche.textContent = lead.niche || 'Geral';
      modalRevenue.textContent = lead.revenue_range || 'Não informado';
      modalSummary.textContent = lead.ai_summary || 'Sem resumo cadastrado';

      const history = data.history || [];
      if (history.length === 0) {
        modalChatHistory.innerHTML = `
          <div class="empty-placeholder">
            Nenhuma conversa de chat iniciada ainda.<br>
            <span style="font-size: 0.74rem; color: var(--text-muted); margin-top: 4px; display: inline-block;">
              Lead de origem <strong>${lead.source}</strong> cadastrado e pronto para abordagem.
            </span>
          </div>
        `;
      } else {
        modalChatHistory.innerHTML = history.map(msg => {
          const isAssistant = msg.role === 'assistant';
          const author = isAssistant ? `${icons.bot} Amanda (SDR IA)` : `${icons.user} Lead`;
          const time = new Date(msg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          return `
            <div class="chat-entry ${isAssistant ? 'assistant' : 'user'}">
              <span class="entry-sender">${author}</span>
              <span class="entry-content">${escapeHtml(msg.content)}</span>
              <span class="entry-time">${time}</span>
            </div>
          `;
        }).join('');
      }

    } catch (err) {
      console.error('Erro ao abrir modal do lead:', err);
      modalCompanyName.textContent = 'Erro de Conexão';
      modalChatHistory.innerHTML = `<div class="empty-placeholder">Falha ao resgatar histórico.</div>`;
    }
  }

  function closeLeadModal() {
    leadModal.classList.add('hidden');
  }

  safeListen(modalClose, 'click', closeLeadModal);
  safeListen(modalBtnClose, 'click', closeLeadModal);
  safeListen(leadModal, 'click', (e) => {
    if (e.target === leadModal) closeLeadModal();
  });

  // Ação manual: Enviar Dossiê Rico do Lead selecionado diretamente ao CRM e chat
  safeListen(btnSyncCrmLead, 'click', async () => {
    if (!currentModalLeadId) return;
    if (btnSyncCrmLead) btnSyncCrmLead.disabled = true;
    if (btnSyncCrmLeadText) btnSyncCrmLeadText.textContent = 'Enviando Dossiê ao CRM...';

    try {
      const res = await fetch(`/api/dashboard/leads/${currentModalLeadId}/sync-crm`, {
        method: 'POST'
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(`Erro ao sincronizar com CRM: ${data.error || 'Falha no servidor'}`);
        if (btnSyncCrmLeadText) btnSyncCrmLeadText.textContent = 'Erro ao Enviar';
      } else {
        if (btnSyncCrmLeadText) btnSyncCrmLeadText.textContent = 'Dossiê Enviado ao CRM!';
        await loadLeads();
      }
    } catch (err) {
      alert(`Erro de conexão: ${err.message}`);
      if (btnSyncCrmLeadText) btnSyncCrmLeadText.textContent = 'Falha de Conexão';
    } finally {
      setTimeout(() => {
        if (btnSyncCrmLead) btnSyncCrmLead.disabled = false;
        if (btnSyncCrmLeadText) btnSyncCrmLeadText.textContent = 'Enviar Dossiê para o CRM';
      }, 3000);
    }
  });

  // Ação manual: Disparar notificação específica para o Closer (ex.: Léo)
  safeListen(btnNotifyCloserLead, 'click', async () => {
    if (!currentModalLeadId) return;
    if (btnNotifyCloserLead) btnNotifyCloserLead.disabled = true;
    if (btnNotifyCloserLeadText) btnNotifyCloserLeadText.textContent = 'Notificando Closer...';

    try {
      const res = await fetch(`/api/dashboard/leads/${currentModalLeadId}/notify-closer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(`Erro ao notificar Closer: ${data.error || 'Verifique se o WhatsApp está conectado e o número do Closer está salvo.'}`);
        if (btnNotifyCloserLeadText) btnNotifyCloserLeadText.textContent = 'Erro ao Notificar';
      } else {
        if (btnNotifyCloserLeadText) btnNotifyCloserLeadText.textContent = 'Closer Notificado!';
      }
    } catch (err) {
      alert(`Erro de conexão: ${err.message}`);
      if (btnNotifyCloserLeadText) btnNotifyCloserLeadText.textContent = 'Falha de Conexão';
    } finally {
      setTimeout(() => {
        if (btnNotifyCloserLead) btnNotifyCloserLead.disabled = false;
        if (btnNotifyCloserLeadText) btnNotifyCloserLeadText.textContent = 'Notificar Closer';
      }, 3000);
    }
  });

  // Ação manual: Pausar ou retomar IA para o lead selecionado
  safeListen(btnToggleLeadAi, 'click', async () => {
    if (!currentModalLeadId) return;
    if (btnToggleLeadAi) btnToggleLeadAi.disabled = true;
    try {
      const res = await fetch(`/api/dashboard/leads/${currentModalLeadId}/toggle-ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: !currentModalLeadAiPaused })
      });
      const data = await res.json();
      if (res.ok && data.success && data.lead) {
        renderLeadAiState(Number(data.lead.ai_paused) === 1);
      } else {
        alert(data.error || 'Não foi possível alterar estado da IA.');
      }
    } catch (err) {
      alert(`Erro de conexão: ${err.message}`);
    } finally {
      if (btnToggleLeadAi) btnToggleLeadAi.disabled = false;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!leadModal.classList.contains('hidden')) closeLeadModal();
      if (!settingsModal.classList.contains('hidden')) closeSettingsModal();
      if (waModal && !waModal.classList.contains('hidden')) closeWhatsAppModal();
    }
  });

  // ============================================================================
  // 9. GERENCIAMENTO DO WHATSAPP BAILEYS NATIVO (MODAL, QR CODE & STATUS)
  // ============================================================================
  function renderWaSessionsDropdown(sessions, maxChips, activeSessionId) {
    if (waSessionSelect && Array.isArray(sessions)) {
      const targetId = activeSessionId || selectedWaSessionId || (sessions[0] && sessions[0].id) || null;
      waSessionSelect.innerHTML = '';
      sessions.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = String(s.id);
        const phoneSuffix = s.phone_number ? ` (+${s.phone_number})` : '';
        let statusSuffix = '';
        if (s.state === 'RESTRITO') statusSuffix = ' [RESTRITO]';
        else if (s.connected) statusSuffix = ' • Online';
        else if (s.state === 'QR_READY') statusSuffix = ' • Ler QR';
        opt.textContent = `${s.session_name}${phoneSuffix}${statusSuffix}`;
        if (targetId && Number(s.id) === Number(targetId)) {
          opt.selected = true;
        }
        waSessionSelect.appendChild(opt);
      });
      if (targetId) selectedWaSessionId = Number(targetId);
    }

    if (waChipsQuotaBadge && Array.isArray(sessions)) {
      const limit = maxChips ?? (currentUser && currentUser.max_chips) ?? 1;
      waChipsQuotaBadge.textContent = `${sessions.length}/${limit} chips`;
    }

    if (btnWaAddSession && Array.isArray(sessions)) {
      const limit = maxChips ?? (currentUser && currentUser.max_chips) ?? 1;
      btnWaAddSession.disabled = sessions.length >= limit;
      btnWaAddSession.title = sessions.length >= limit
        ? `Limite de ${limit} chip(s) atingido para sua conta`
        : 'Adicionar novo chip WhatsApp dentro do seu limite';
    }

    if (btnWaDeleteSession && Array.isArray(sessions)) {
      btnWaDeleteSession.disabled = sessions.length === 0 || !selectedWaSessionId;
    }
  }

  async function fetchWhatsAppStatus() {
    try {
      const qs = selectedWaSessionId ? `?sessionId=${encodeURIComponent(selectedWaSessionId)}` : '';
      const res = await fetch(`/api/whatsapp/status${qs}`);
      const data = await res.json();
      if (!data.success) return null;
      if (data.activeSession && data.activeSession.id) {
        selectedWaSessionId = Number(data.activeSession.id);
      }
      renderWaSessionsDropdown(data.sessions, data.maxChips, selectedWaSessionId);
      renderWhatsAppStatus(data);
      return data;
    } catch (err) {
      console.warn('Erro ao consultar status WhatsApp:', err.message);
      return null;
    }
  }

  async function fetchWhatsAppQr() {
    try {
      const qs = selectedWaSessionId ? `?sessionId=${encodeURIComponent(selectedWaSessionId)}` : '';
      const res = await fetch(`/api/whatsapp/qr${qs}`);
      const data = await res.json();
      if (!data.success) return null;
      if (data.activeSession && data.activeSession.id) {
        selectedWaSessionId = Number(data.activeSession.id);
      }
      renderWaSessionsDropdown(data.sessions, data.maxChips, selectedWaSessionId);
      renderWhatsAppStatus(data, data.qr);
      return data;
    } catch (err) {
      console.warn('Erro ao obter QR Code do WhatsApp:', err.message);
      return null;
    }
  }

  function renderWhatsAppStatus(status, qrDataUrl = null) {
    if (!status) return;
    const qr = qrDataUrl || status.qrCode;

    // 1. Atualiza indicador da Topbar & Card da Aba de Mensagens
    if (status.connected) {
      if (waPulseDot) {
        waPulseDot.style.backgroundColor = 'var(--emerald)';
        waPulseDot.style.boxShadow = '0 0 6px var(--emerald)';
      }
      if (waStatusText) {
        waStatusText.textContent = 'WhatsApp: Conectado';
        waStatusText.style.color = 'var(--emerald)';
      }
      if (waStatusMeta) {
        waStatusMeta.textContent = status.user ? `+${status.user}` : 'Ativo';
      }
      if (settingsWaPulseDot) {
        settingsWaPulseDot.style.backgroundColor = 'var(--emerald)';
        settingsWaPulseDot.style.boxShadow = '0 0 6px var(--emerald)';
      }
      if (settingsWaConnectionStatusText) {
        settingsWaConnectionStatusText.textContent = status.user
          ? `Conectado ao número +${status.user}. Alertas e disparos operando normalmente.`
          : 'Conectado e ativo para envio de alertas e abordagens.';
        settingsWaConnectionStatusText.style.color = 'var(--emerald)';
      }
    } else if (status.state === 'QR_READY') {
      if (waPulseDot) {
        waPulseDot.style.backgroundColor = 'var(--amber)';
        waPulseDot.style.boxShadow = '0 0 6px var(--amber)';
      }
      if (waStatusText) {
        waStatusText.textContent = 'WhatsApp: Ler QR Code';
        waStatusText.style.color = 'var(--amber)';
      }
      if (waStatusMeta) {
        waStatusMeta.textContent = 'Aguardando';
      }
      if (settingsWaPulseDot) {
        settingsWaPulseDot.style.backgroundColor = 'var(--amber)';
        settingsWaPulseDot.style.boxShadow = '0 0 6px var(--amber)';
      }
      if (settingsWaConnectionStatusText) {
        settingsWaConnectionStatusText.textContent = 'Aguardando leitura do QR Code no celular. Clique no botão ao lado para escanear.';
        settingsWaConnectionStatusText.style.color = 'var(--amber)';
      }
    } else if (status.state === 'CONNECTING') {
      if (waPulseDot) {
        waPulseDot.style.backgroundColor = 'var(--blue)';
        waPulseDot.style.boxShadow = '0 0 6px var(--blue)';
      }
      if (waStatusText) {
        waStatusText.textContent = 'WhatsApp: Conectando...';
        waStatusText.style.color = 'var(--blue)';
      }
      if (waStatusMeta) {
        waStatusMeta.textContent = 'Aguarde';
      }
      if (settingsWaPulseDot) {
        settingsWaPulseDot.style.backgroundColor = 'var(--blue)';
        settingsWaPulseDot.style.boxShadow = '0 0 6px var(--blue)';
      }
      if (settingsWaConnectionStatusText) {
        settingsWaConnectionStatusText.textContent = 'Inicializando socket local Baileys...';
        settingsWaConnectionStatusText.style.color = 'var(--blue)';
      }
    } else {
      if (waPulseDot) {
        waPulseDot.style.backgroundColor = 'var(--red)';
        waPulseDot.style.boxShadow = '0 0 6px var(--red)';
      }
      if (waStatusText) {
        waStatusText.textContent = 'WhatsApp: Desconectado';
        waStatusText.style.color = 'var(--red)';
      }
      if (waStatusMeta) {
        waStatusMeta.textContent = 'Ler QR';
      }
      if (settingsWaPulseDot) {
        settingsWaPulseDot.style.backgroundColor = 'var(--red)';
        settingsWaPulseDot.style.boxShadow = '0 0 6px var(--red)';
      }
      if (settingsWaConnectionStatusText) {
        settingsWaConnectionStatusText.textContent = 'WhatsApp desconectado. Clique no botão ao lado para ler o QR Code.';
        settingsWaConnectionStatusText.style.color = 'var(--text-secondary)';
      }
    }

    // 2. Atualiza Modal se estiver aberto
    if (waModal && !waModal.classList.contains('hidden')) {
      waStatusBanner.className = 'wa-status-box';

      if (status.connected) {
        waStatusBanner.classList.add('connected');
        if (waModalPulseDot) {
          waModalPulseDot.style.backgroundColor = 'var(--emerald)';
          waModalPulseDot.style.boxShadow = '0 0 6px var(--emerald)';
        }
        if (waModalStatusTitle) {
          waModalStatusTitle.textContent = 'Conectado com Sucesso!';
          waModalStatusTitle.style.color = 'var(--emerald)';
        }
        if (waModalStatusDesc) {
          waModalStatusDesc.textContent = `Operando número +${status.user || 'autenticado'}. Disparos e validações ativos.`;
        }

        if (waQrImage) waQrImage.style.display = 'none';
        if (waQrSpinner) waQrSpinner.style.display = 'none';
        if (waConnectedNotice) waConnectedNotice.style.display = 'flex';
        if (waConnectedPhoneDisplay) waConnectedPhoneDisplay.textContent = status.user ? `+${status.user}` : 'Número Conectado';
      } else if (status.state === 'QR_READY' && qr) {
        waStatusBanner.classList.add('qr-ready');
        if (waModalPulseDot) {
          waModalPulseDot.style.backgroundColor = 'var(--amber)';
          waModalPulseDot.style.boxShadow = '0 0 6px var(--amber)';
        }
        if (waModalStatusTitle) {
          waModalStatusTitle.textContent = 'QR Code Pronto para Leitura';
          waModalStatusTitle.style.color = 'var(--amber)';
        }
        if (waModalStatusDesc) {
          waModalStatusDesc.textContent = 'Aponte a câmera do WhatsApp para autenticar.';
        }

        if (waConnectedNotice) waConnectedNotice.style.display = 'none';
        if (waQrSpinner) waQrSpinner.style.display = 'none';
        if (waQrImage) {
          waQrImage.src = qr;
          waQrImage.style.display = 'block';
        }
      } else if (status.state === 'CONNECTING') {
        waStatusBanner.classList.add('connecting');
        if (waModalPulseDot) {
          waModalPulseDot.style.backgroundColor = 'var(--blue)';
          waModalPulseDot.style.boxShadow = '0 0 6px var(--blue)';
        }
        if (waModalStatusTitle) {
          waModalStatusTitle.textContent = 'Conectando ao WhatsApp...';
          waModalStatusTitle.style.color = 'var(--blue)';
        }
        if (waModalStatusDesc) {
          waModalStatusDesc.textContent = 'Inicializando socket local Baileys...';
        }

        if (waConnectedNotice) waConnectedNotice.style.display = 'none';
        if (waQrImage) waQrImage.style.display = 'none';
        if (waQrSpinner) waQrSpinner.style.display = 'flex';
      } else if (status.state === 'RESTRITO') {
        waStatusBanner.classList.add('disconnected');
        if (waModalPulseDot) {
          waModalPulseDot.style.backgroundColor = 'var(--red)';
          waModalPulseDot.style.boxShadow = '0 0 6px var(--red)';
        }
        if (waModalStatusTitle) {
          waModalStatusTitle.textContent = 'Chip Restrito pela Meta';
          waModalStatusTitle.style.color = 'var(--red)';
        }
        if (waModalStatusDesc) {
          waModalStatusDesc.textContent = 'Este chip atingiu restrição (401/403/428) e foi isolado da fila. Clique em "Regerar QR / Reconectar" ou exclua o chip.';
        }

        if (waConnectedNotice) waConnectedNotice.style.display = 'none';
        if (waQrImage) waQrImage.style.display = 'none';
        if (waQrSpinner) waQrSpinner.style.display = 'flex';
      } else {
        waStatusBanner.classList.add('disconnected');
        if (waModalPulseDot) {
          waModalPulseDot.style.backgroundColor = 'var(--red)';
          waModalPulseDot.style.boxShadow = '0 0 6px var(--red)';
        }
        if (waModalStatusTitle) {
          waModalStatusTitle.textContent = 'Sessão Desconectada';
          waModalStatusTitle.style.color = 'var(--red)';
        }
        if (waModalStatusDesc) {
          waModalStatusDesc.textContent = 'Inicializando ou clique em "Regerar QR / Reconectar" para gerar o QR Code.';
        }

        if (waConnectedNotice) waConnectedNotice.style.display = 'none';
        if (waQrImage) waQrImage.style.display = 'none';
        if (waQrSpinner) waQrSpinner.style.display = 'flex';
      }
    }
  }

  function closeWaQrStream() {
    if (waQrEventSource) {
      try {
        waQrEventSource.close();
      } catch { }
      waQrEventSource = null;
    }
    if (waModalPollInterval) {
      clearInterval(waModalPollInterval);
      waModalPollInterval = null;
    }
  }

  function startWaQrStream() {
    closeWaQrStream();
    if (!waModal || waModal.classList.contains('hidden')) return;

    const targetChipId = selectedWaSessionId;
    const qs = targetChipId ? `&sessionId=${encodeURIComponent(targetChipId)}` : '';

    if (typeof window.EventSource === 'function') {
      waQrEventSource = new EventSource(`/api/whatsapp/qr?stream=1${qs}`);
      waQrEventSource.addEventListener('qr', (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!data || !data.success || data.deleted) return;
          if (selectedWaSessionId && data.activeSession && Number(data.activeSession.id) !== Number(selectedWaSessionId)) {
            return;
          }
          if (data.activeSession && data.activeSession.id) {
            selectedWaSessionId = Number(data.activeSession.id);
          }
          renderWaSessionsDropdown(data.sessions, data.maxChips, selectedWaSessionId);
          renderWhatsAppStatus(data, data.qr);
        } catch { }
      });
      waQrEventSource.onerror = () => {
        if (!waModalPollInterval && waModal && !waModal.classList.contains('hidden')) {
          waModalPollInterval = setInterval(fetchWhatsAppQr, 2500);
        }
      };
    }

    // Fallback leve de segurança caso proxy segure SSE
    waModalPollInterval = setInterval(() => {
      if (!waModal || waModal.classList.contains('hidden')) return;
      fetchWhatsAppQr();
    }, 3500);
  }

  function openWhatsAppModal() {
    if (!waModal) return;
    waModal.classList.remove('hidden');
    fetchWhatsAppQr().then(() => {
      startWaQrStream();
    });
  }

  function closeWhatsAppModal() {
    if (!waModal) return;
    waModal.classList.add('hidden');
    closeWaQrStream();
  }

  safeListen(btnWaIndicator, 'click', openWhatsAppModal);
  safeListen(btnWaIndicator, 'keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openWhatsAppModal();
    }
  });
  safeListen(waModalClose, 'click', closeWhatsAppModal);
  safeListen(waModal, 'click', (e) => {
    if (e.target === waModal) closeWhatsAppModal();
  });

  safeListen(waSessionSelect, 'change', async () => {
    const val = Number(waSessionSelect.value);
    if (!Number.isNaN(val) && val > 0) {
      selectedWaSessionId = val;
      if (waQrImage) waQrImage.style.display = 'none';
      if (waConnectedNotice) waConnectedNotice.style.display = 'none';
      if (waQrSpinner) waQrSpinner.style.display = 'flex';
      if (waModalStatusTitle) waModalStatusTitle.textContent = 'Carregando sessão do chip...';
      await fetchWhatsAppQr();
      startWaQrStream();
    }
  });

  safeListen(btnWaAddSession, 'click', async () => {
    const suggestedName = `Chip ${(waSessionSelect?.options?.length || 0) + 1}`;
    const sessionName = prompt('Digite um nome identificador para o novo chip WhatsApp:', suggestedName);
    if (!sessionName || !sessionName.trim()) return;

    if (waQrImage) waQrImage.style.display = 'none';
    if (waConnectedNotice) waConnectedNotice.style.display = 'none';
    if (waQrSpinner) waQrSpinner.style.display = 'flex';
    if (waModalStatusTitle) waModalStatusTitle.textContent = 'Criando instância e gerando QR Code...';

    try {
      const res = await fetch('/api/whatsapp/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_name: sessionName.trim() })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'Não foi possível criar o novo chip.');
        return;
      }
      selectedWaSessionId = Number(data.session.id);
      renderWaSessionsDropdown(data.sessions, data.maxChips, selectedWaSessionId);
      await fetchWhatsAppQr();
      startWaQrStream();
    } catch (err) {
      alert(`Erro ao criar chip: ${err.message}`);
    }
  });

  safeListen(btnWaDeleteSession, 'click', async () => {
    if (!selectedWaSessionId) return;
    const selectedLabel = waSessionSelect?.options?.[waSessionSelect.selectedIndex]?.textContent || `Chip #${selectedWaSessionId}`;
    if (!confirm(`Deseja excluir permanentemente "${selectedLabel}" e apagar sua pasta de sessão?`)) {
      return;
    }

    try {
      closeWaQrStream();
      const res = await fetch(`/api/whatsapp/sessions/${encodeURIComponent(selectedWaSessionId)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'Não foi possível excluir este chip.');
        startWaQrStream();
        return;
      }
      selectedWaSessionId = null;
      await fetchWhatsAppQr();
      startWaQrStream();
    } catch (err) {
      alert(`Erro ao excluir chip: ${err.message}`);
    }
  });

  safeListen(btnWaRefreshQr, 'click', async () => {
    if (waModalStatusTitle) waModalStatusTitle.textContent = 'Reiniciando motor Baileys...';
    if (waQrImage) waQrImage.style.display = 'none';
    if (waConnectedNotice) waConnectedNotice.style.display = 'none';
    if (waQrSpinner) waQrSpinner.style.display = 'flex';
    try {
      await fetch('/api/whatsapp/reconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: selectedWaSessionId })
      });
      startWaQrStream();
      setTimeout(fetchWhatsAppQr, 900);
    } catch (err) {
      console.error('Erro ao reconectar WhatsApp:', err);
    }
  });

  safeListen(btnWaDisconnectSession, 'click', async () => {
    if (!confirm('Deseja realmente desconectar este chip WhatsApp e limpar as credenciais salvas?')) {
      return;
    }
    try {
      await fetch('/api/whatsapp/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: selectedWaSessionId })
      });
      await fetchWhatsAppQr();
      await fetchWhatsAppStatus();
    } catch (err) {
      console.error('Erro ao desconectar WhatsApp:', err);
    }
  });

  // ============================================================================
  // FILA DE DISPARO AUTOMÁTICO WHATSAPP (BAILEYS NATIVO)
  // ============================================================================
  async function loadWaDispatcherStatus() {
    if (!waDispatcherStatusBadge) return;
    try {
      const res = await fetch('/api/dashboard/whatsapp-dispatcher/status');
      const data = await res.json();
      if (!data.success || !data.status) return;

      const s = data.status;
      if (waDispatcherPendingCount) waDispatcherPendingCount.textContent = s.pendingCount || 0;
      if (waDispatcherSentToday) waDispatcherSentToday.textContent = `${s.sentToday || 0} / ${s.dailyLimit || 20}`;
      if (waDispatcherIntervalDisplay) {
        const minLabel = (s.minDelaySeconds >= 60 && s.minDelaySeconds % 60 === 0) ? `${s.minDelaySeconds / 60}m` : `${s.minDelaySeconds}s`;
        const maxLabel = (s.maxDelaySeconds >= 60 && s.maxDelaySeconds % 60 === 0) ? `${s.maxDelaySeconds / 60}m` : `${s.maxDelaySeconds}s`;
        waDispatcherIntervalDisplay.textContent = `${s.scheduleStart || '09:00'}–${s.scheduleEnd || '18:00'} • ${minLabel}–${maxLabel}`;
      }

      if (waDispatcherVariantsStrip) {
        if (Array.isArray(s.variantStats) && s.variantStats.length > 0) {
          waDispatcherVariantsStrip.style.display = 'flex';
          waDispatcherVariantsStrip.innerHTML = s.variantStats.map(v => {
            const label = escapeHtml(String(v.variant || 'A'));
            const sent = Number(v.sent) || 0;
            const replied = Number(v.replied) || 0;
            const rate = Number(v.replyRate) || 0;
            const qual = Number(v.qualified) || 0;
            const qualPart = qual > 0 ? ` • ${qual} qual` : '';
            return `<span class="font-mono" style="background: rgba(56,189,248,0.08); border: 1px solid rgba(56,189,248,0.22); color: var(--text-secondary); padding: 2px 8px; border-radius: 999px;">${label}: ${sent} env / ${replied} resp (${rate}%)${qualPart}</span>`;
          }).join('');
        } else {
          waDispatcherVariantsStrip.style.display = 'none';
          waDispatcherVariantsStrip.innerHTML = '';
        }
      }

      if (s.isRunning) {
        if (s.waitingReason) {
          waDispatcherStatusBadge.className = 'status-pill';
          waDispatcherStatusBadge.style.cssText = 'background: rgba(245,158,11,0.16); color: var(--amber); border-color: rgba(245,158,11,0.4);';
          waDispatcherStatusBadge.textContent = s.sentToday >= s.dailyLimit
            ? `Meta ${s.sentToday}/${s.dailyLimit}`
            : `Aguardando ${s.scheduleStart || '09:00'}`;
        } else {
          waDispatcherStatusBadge.className = 'status-pill running';
          waDispatcherStatusBadge.style.cssText = '';
          waDispatcherStatusBadge.textContent = 'Ativa (Enviando)';
        }
        if (waDispatcherBtnText) waDispatcherBtnText.textContent = 'Pausar Fila de Disparo';
        if (btnToggleWaDispatcher) btnToggleWaDispatcher.className = 'btn btn-secondary-dark btn-sm';
        if (waDispatcherIcon) {
          waDispatcherIcon.innerHTML = '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>';
        }
      } else {
        waDispatcherStatusBadge.className = 'status-pill idle';
        waDispatcherStatusBadge.style.cssText = '';
        waDispatcherStatusBadge.textContent = 'Pausada';
        if (waDispatcherBtnText) waDispatcherBtnText.textContent = 'Ligar Fila de Disparo';
        if (btnToggleWaDispatcher) btnToggleWaDispatcher.className = 'btn btn-secondary btn-sm';
        if (waDispatcherIcon) {
          waDispatcherIcon.innerHTML = '<polygon points="5 3 19 12 5 21 5 3"></polygon>';
        }
      }

      if (s.lastError) {
        waDispatcherFeedback.textContent = s.lastError;
        waDispatcherFeedback.className = 'feedback-text error';
      } else if (s.isRunning && s.waitingReason) {
        waDispatcherFeedback.textContent = s.waitingReason;
        waDispatcherFeedback.className = 'feedback-text';
      } else if (s.isRunning) {
        waDispatcherFeedback.textContent = s.currentLead ? `Abordando: ${s.currentLead.company_name || s.currentLead.phone}...` : 'Aguardando próximo ciclo seguro...';
        waDispatcherFeedback.className = 'feedback-text success';
      } else {
        waDispatcherFeedback.textContent = '';
      }
    } catch (err) {
      console.error('Erro ao consultar status da fila WhatsApp:', err);
    }
  }

  safeListen(btnToggleWaDispatcher, 'click', async () => {
    if (btnToggleWaDispatcher) btnToggleWaDispatcher.disabled = true;
    try {
      const res = await fetch('/api/dashboard/whatsapp-dispatcher/toggle', { method: 'POST' });
      const data = await res.json();
      if (data.success && data.status) {
        await loadWaDispatcherStatus();
      }
    } catch (err) {
      console.error('Erro ao alternar fila WhatsApp:', err);
    } finally {
      if (btnToggleWaDispatcher) btnToggleWaDispatcher.disabled = false;
    }
  });

  // ============================================================================
  // 10. POLLING & ATUALIZAÇÕES PERIÓDICAS
  // ============================================================================
  function startProgressPolling() {
    if (pollInterval) clearInterval(pollInterval);
    pollInterval = setInterval(async () => {
      await loadStats();
      await loadLeads();
      await loadExports();
      await pollLogs();
      await loadWaDispatcherStatus();
    }, 2500);
  }

  safeListen(filterSearch, 'input', renderLeadsTable);
  safeListen(filterSource, 'change', renderLeadsTable);
  safeListen(filterStatus, 'change', renderLeadsTable);

  safeListen(btnClearAllLeads, 'click', async () => {
    if (!confirm('Deseja realmente LIMPAR TODOS os leads cadastrados e seus históricos de conversa? Esta ação não pode ser desfeita.')) {
      return;
    }
    try {
      const res = await fetch('/api/dashboard/leads', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(`Erro ao limpar leads: ${data.error || 'Falha no servidor'}`);
        return;
      }
      await loadLeads();
      await loadStats();
    } catch (err) {
      alert(`Falha de conexão: ${err.message}`);
    }
  });

  safeListen(btnRefreshAll, 'click', async () => {
    if (btnRefreshAll) btnRefreshAll.style.opacity = '0.5';
    await loadStats();
    await loadLeads();
    await loadExports();
    await pollLogs();
    await fetchWhatsAppStatus();
    await loadWaDispatcherStatus();
    if (btnRefreshAll) btnRefreshAll.style.opacity = '1';
  });

  safeListen(btnRefreshExports, 'click', loadExports);

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // ============================================================================
  // AUTENTICAÇÃO DO PAINEL OPERACIONAL (ADMIN_PASSWORD) & CONSTELAÇÃO VISUAL
  // ============================================================================
  let constellationInitialized = false;
  function initConstellationBackground() {
    if (constellationInitialized) return;
    const canvas = document.getElementById('loginConstellationCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    constellationInitialized = true;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    const nodes = [];
    for (let i = 0; i < 75; i++) {
      nodes.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
      });
    }

    function animate() {
      if (loginOverlay && loginOverlay.classList.contains('hidden')) {
        requestAnimationFrame(animate);
        return;
      }
      ctx.fillStyle = 'rgba(5, 7, 11, 0.35)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      nodes.forEach((node, i) => {
        node.x += node.vx;
        node.y += node.vy;
        if (node.x < 0 || node.x > canvas.width) node.vx *= -1;
        if (node.y < 0 || node.y > canvas.height) node.vy *= -1;

        ctx.beginPath();
        ctx.arc(node.x, node.y, 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 149, 255, 0.6)';
        ctx.fill();

        for (let j = i + 1; j < nodes.length; j++) {
          const other = nodes[j];
          const dist = Math.sqrt((node.x - other.x) ** 2 + (node.y - other.y) ** 2);
          if (dist < 140) {
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(other.x, other.y);
            ctx.strokeStyle = `rgba(0, 149, 255, ${(1 - dist / 140) * 0.22})`;
            ctx.lineWidth = 0.5;
            ctx.stroke();
          }
        }
      });
      requestAnimationFrame(animate);
    }
    animate();
  }

  function showDashboard(user) {
    currentUser = user;
    const isAdmin = Boolean(user && user.role === 'admin');

    if (appTopbar) appTopbar.classList.remove('hidden');
    if (appMainContainer) appMainContainer.classList.remove('hidden');

    if (userRoleBadge) {
      userRoleBadge.textContent = isAdmin ? 'Admin' : 'Cliente';
      userRoleBadge.style.color = isAdmin ? 'var(--gold)' : 'var(--emerald)';
    }
    if (userEmailBadge) {
      userEmailBadge.textContent = user?.email || '';
    }

    if (btnOpenAdminClients) btnOpenAdminClients.classList.toggle('hidden', !isAdmin);
    if (btnTabClients) btnTabClients.classList.toggle('hidden', !isAdmin);

    loadStats();
    loadLeads();
    loadExports();
    loadConfig();
    loadAccounts();
    pollLogs();
    fetchWhatsAppStatus();
    loadWaDispatcherStatus();
    refreshInboxBadgeOnly();

    if (heartbeatInterval) clearInterval(heartbeatInterval);
    heartbeatInterval = setInterval(() => {
      if (!currentUser || (loginOverlay && !loginOverlay.classList.contains('hidden'))) return;
      loadStats();
      pollLogs();
      fetchWhatsAppStatus();
      loadWaDispatcherStatus();
      if (activeMainView !== 'atendimento') refreshInboxBadgeOnly();
    }, 3000);
  }

  function hideDashboard() {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
    closeSettingsModal();
    closeWhatsAppModal();
    closeLeadModal();
    closeSessionCookieModal();

    if (appTopbar) appTopbar.classList.add('hidden');
    if (appMainContainer) appMainContainer.classList.add('hidden');
    if (btnOpenAdminClients) btnOpenAdminClients.classList.add('hidden');
    if (btnTabClients) btnTabClients.classList.add('hidden');
    if (usersTableBody) usersTableBody.innerHTML = '';
    selectedWaSessionId = null;
  }

  function showLoginOverlay() {
    if (!loginOverlay) return;
    hideDashboard();
    loginOverlay.classList.remove('hidden');
    initConstellationBackground();
    if (loginPassword) loginPassword.value = '';
    setTimeout(() => {
      if (loginEmail && !loginEmail.value.trim()) {
        loginEmail.focus();
      } else if (loginPassword) {
        loginPassword.focus();
      }
    }, 150);
  }

  function hideLoginOverlay() {
    if (!loginOverlay) return;
    loginOverlay.classList.add('hidden');
  }

  safeListen(formLogin, 'submit', async (e) => {
    e.preventDefault();
    const email = loginEmail ? loginEmail.value.trim() : '';
    const password = loginPassword ? loginPassword.value : '';
    if (!email || !password) return;

    if (btnLoginSubmit) btnLoginSubmit.disabled = true;
    if (loginFeedback) {
      loginFeedback.textContent = 'Verificando credenciais...';
      loginFeedback.className = 'login-feedback-text';
    }

    try {
      const res = await originalFetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();

      if (!res.ok || !data.success || !data.user) {
        if (loginFeedback) {
          loginFeedback.textContent = data.error || 'E-mail ou senha inválidos.';
          loginFeedback.className = 'login-feedback-text error';
        }
        if (btnLoginSubmit) btnLoginSubmit.disabled = false;
        return;
      }

      if (loginFeedback) {
        loginFeedback.textContent = 'Autenticado com sucesso!';
        loginFeedback.className = 'login-feedback-text success';
      }

      setTimeout(() => {
        hideLoginOverlay();
        if (btnLoginSubmit) btnLoginSubmit.disabled = false;
        if (loginFeedback) loginFeedback.textContent = '';
        showDashboard(data.user);
      }, 250);

    } catch (err) {
      if (loginFeedback) {
        loginFeedback.textContent = `Erro de conexão: ${err.message}`;
        loginFeedback.className = 'login-feedback-text error';
      }
      if (btnLoginSubmit) btnLoginSubmit.disabled = false;
    }
  });

  safeListen(btnLogout, 'click', async () => {
    if (!confirm('Deseja encerrar a sessão do painel operacional?')) return;
    stopInboxPolling();
    cancelAudioRecording();
    try {
      await originalFetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } catch { }
    currentUser = null;
    showLoginOverlay();
  });

  // ============================================================================
  // ABA ATENDIMENTO — INBOX AO VIVO (LISTA + CHAT + PAUSA IA + TEXTO & ÁUDIO PTT)
  // ============================================================================
  const btnTopbarAtendimento = document.getElementById('btnTopbarAtendimento');
  const topbarInboxBadge = document.getElementById('topbarInboxBadge');
  const btnViewOverview = document.getElementById('btnViewOverview');
  const btnViewAtendimento = document.getElementById('btnViewAtendimento');
  const inboxAwaitingBadge = document.getElementById('inboxAwaitingBadge');
  const viewOverview = document.getElementById('viewOverview');
  const viewAtendimento = document.getElementById('viewAtendimento');

  const inboxTotalLabel = document.getElementById('inboxTotalLabel');
  const inboxSearchInput = document.getElementById('inboxSearchInput');
  const inboxFilterRow = document.getElementById('inboxFilterRow');
  const inboxConversationList = document.getElementById('inboxConversationList');

  const inboxEmptyState = document.getElementById('inboxEmptyState');
  const inboxThreadPanel = document.getElementById('inboxThreadPanel');
  const inboxLeadAvatar = document.getElementById('inboxLeadAvatar');
  const inboxLeadName = document.getElementById('inboxLeadName');
  const inboxOriginBadge = document.getElementById('inboxOriginBadge');
  const inboxStatusBadge = document.getElementById('inboxStatusBadge');
  const inboxLeadMeta = document.getElementById('inboxLeadMeta');
  const btnInboxToggleAi = document.getElementById('btnInboxToggleAi');
  const btnInboxNotifyCloser = document.getElementById('btnInboxNotifyCloser');
  const btnInboxSendCrm = document.getElementById('btnInboxSendCrm');

  const inboxMessagesList = document.getElementById('inboxMessagesList');
  const inboxComposerRow = document.getElementById('inboxComposerRow');
  const inboxComposerText = document.getElementById('inboxComposerText');
  const btnInboxRecordAudio = document.getElementById('btnInboxRecordAudio');
  const btnInboxSendText = document.getElementById('btnInboxSendText');
  const inboxRecordingBar = document.getElementById('inboxRecordingBar');
  const inboxRecordingTimer = document.getElementById('inboxRecordingTimer');
  const btnInboxCancelAudio = document.getElementById('btnInboxCancelAudio');
  const btnInboxSendAudio = document.getElementById('btnInboxSendAudio');
  const inboxComposerFeedback = document.getElementById('inboxComposerFeedback');

  let activeMainView = 'overview';
  let activeInboxFilter = 'all';
  let selectedInboxLeadId = null;
  let selectedInboxLead = null;
  let inboxPollTimer = null;
  let inboxSearchTimer = null;
  let inboxMediaRecorder = null;
  let inboxMediaStream = null;
  let inboxAudioChunks = [];
  let inboxRecTimerInterval = null;
  let inboxRecSeconds = 0;

  function setInboxFeedback(msg, isError = false) {
    if (!inboxComposerFeedback) return;
    inboxComposerFeedback.textContent = msg || '';
    inboxComposerFeedback.className = isError ? 'feedback-text error' : 'feedback-text success';
  }

  function getLeadInitials(name) {
    const clean = String(name || 'LD').trim().split(/\s+/).filter(Boolean);
    if (clean.length === 0) return 'LD';
    if (clean.length === 1) return clean[0].slice(0, 2).toUpperCase();
    return (clean[0][0] + clean[1][0]).toUpperCase();
  }

  function formatInboxTime(rawTs) {
    if (!rawTs) return '';
    const iso = String(rawTs).includes('T') ? String(rawTs) : `${String(rawTs).replace(' ', 'T')}Z`;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const brNow = new Date(Date.now() - 3 * 3600 * 1000);
    const brDate = new Date(d.getTime() - 3 * 3600 * 1000);
    const hh = String(brDate.getUTCHours()).padStart(2, '0');
    const mm = String(brDate.getUTCMinutes()).padStart(2, '0');
    if (
      brNow.getUTCFullYear() === brDate.getUTCFullYear() &&
      brNow.getUTCMonth() === brDate.getUTCMonth() &&
      brNow.getUTCDate() === brDate.getUTCDate()
    ) {
      return `${hh}:${mm}`;
    }
    const dd = String(brDate.getUTCDate()).padStart(2, '0');
    const mo = String(brDate.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mo} ${hh}:${mm}`;
  }

  function statusLabelPt(status) {
    if (status === 'qualified') return { text: 'Qualificado', cls: 'status-pill running' };
    if (status === 'disqualified') return { text: 'Desqualificado', cls: 'status-pill error' };
    if (status === 'in_qualification') return { text: 'Em Triagem', cls: 'status-pill idle' };
    return { text: 'Novo', cls: 'status-pill idle' };
  }

  function updateInboxBadges(awaitingCount) {
    const n = Number(awaitingCount) || 0;
    [inboxAwaitingBadge, topbarInboxBadge].forEach(el => {
      if (!el) return;
      el.textContent = n > 99 ? '99+' : String(n);
      el.classList.toggle('hidden', n <= 0);
    });
  }

  async function refreshInboxBadgeOnly() {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/dashboard/inbox?filter=all');
      const data = await res.json();
      if (data.success && data.counts) {
        updateInboxBadges(data.counts.awaiting);
      }
    } catch { }
  }

  function stopInboxPolling() {
    if (inboxPollTimer) {
      clearInterval(inboxPollTimer);
      inboxPollTimer = null;
    }
  }

  function startInboxPolling() {
    stopInboxPolling();
    inboxPollTimer = setInterval(() => {
      if (document.hidden || activeMainView !== 'atendimento' || !currentUser) return;
      loadInboxList({ silent: true });
      if (selectedInboxLeadId) {
        loadInboxMessages(selectedInboxLeadId, { silent: true });
      }
    }, 4000);
  }

  function switchMainView(view) {
    activeMainView = view === 'atendimento' ? 'atendimento' : 'overview';
    const isInbox = activeMainView === 'atendimento';

    if (viewOverview) viewOverview.classList.toggle('hidden', isInbox);
    if (viewAtendimento) viewAtendimento.classList.toggle('hidden', !isInbox);
    if (btnViewOverview) btnViewOverview.classList.toggle('active', !isInbox);
    if (btnViewAtendimento) btnViewAtendimento.classList.toggle('active', isInbox);

    if (isInbox) {
      loadInboxList();
      startInboxPolling();
    } else {
      stopInboxPolling();
      cancelAudioRecording();
    }
  }

  function renderInboxThreadHeader(lead) {
    if (!lead) return;
    const displayName = lead.company_name || lead.name || lead.phone || `Lead #${lead.id}`;
    if (inboxLeadAvatar) inboxLeadAvatar.textContent = getLeadInitials(displayName);
    if (inboxLeadName) inboxLeadName.textContent = displayName;
    if (inboxOriginBadge) inboxOriginBadge.textContent = lead.origin_label || (lead.source === 'inbound_official' ? 'Inbound' : 'Lead Orgânico');

    const st = statusLabelPt(lead.status);
    if (inboxStatusBadge) {
      inboxStatusBadge.textContent = st.text;
      inboxStatusBadge.className = st.cls;
    }

    const parts = [];
    if (lead.phone) parts.push(lead.phone);
    if (lead.niche) parts.push(lead.niche);
    if (lead.ai_paused) parts.push('IA Pausada');
    if (inboxLeadMeta) inboxLeadMeta.textContent = parts.join(' • ') || '-';

    if (btnInboxToggleAi) {
      const paused = Number(lead.ai_paused) === 1;
      btnInboxToggleAi.textContent = paused ? 'Retomar IA' : 'Pausar IA';
      btnInboxToggleAi.className = paused ? 'btn btn-secondary btn-sm' : 'btn btn-secondary-dark btn-sm';
      btnInboxToggleAi.style.cssText = paused
        ? 'border-color: rgba(16,185,129,0.45); color: #34d399;'
        : 'border-color: rgba(245,158,11,0.45); color: #fbbf24;';
    }
    if (btnInboxSendCrm) {
      btnInboxSendCrm.textContent = Number(lead.crm_synced) === 1 ? 'Reenviar CRM' : 'Enviar CRM';
    }
  }

  function renderInboxMessages(messages, preserveScroll = false) {
    if (!inboxMessagesList) return;
    const wasNearBottom = (inboxMessagesList.scrollHeight - inboxMessagesList.scrollTop - inboxMessagesList.clientHeight) < 90;

    if (!Array.isArray(messages) || messages.length === 0) {
      inboxMessagesList.innerHTML = '<div class="inbox-empty-list">Nenhuma mensagem trocada ainda para este lead.</div>';
      return;
    }

    inboxMessagesList.innerHTML = messages.map(m => {
      const kind = m.sender_kind || (m.role === 'user' ? 'lead' : 'ai');
      const senderLabel = kind === 'lead' ? 'Cliente' : (kind === 'human' ? 'Você (Manual)' : 'IA');
      const safeText = escapeHtml(String(m.content || ''));
      const audioHtml = (m.media_type === 'audio' && m.media_url)
        ? `<audio class="inbox-audio-player" controls preload="metadata" src="${escapeHtml(m.media_url)}"></audio>`
        : '';
      const timeLabel = formatInboxTime(m.created_at);
      return `
        <div class="inbox-msg-row ${escapeHtml(kind)}">
          <span class="inbox-msg-sender">${escapeHtml(senderLabel)}</span>
          <div class="inbox-msg-bubble">
            ${safeText ? `<div>${safeText}</div>` : ''}
            ${audioHtml}
          </div>
          <span class="inbox-msg-time font-mono">${escapeHtml(timeLabel)}</span>
        </div>
      `;
    }).join('');

    if (!preserveScroll || wasNearBottom) {
      inboxMessagesList.scrollTop = inboxMessagesList.scrollHeight;
    }
  }

  async function loadInboxList({ silent = false } = {}) {
    if (!inboxConversationList) return;
    try {
      const q = inboxSearchInput ? inboxSearchInput.value.trim() : '';
      const params = new URLSearchParams({ filter: activeInboxFilter });
      if (q) params.set('search', q);
      const res = await fetch(`/api/dashboard/inbox?${params.toString()}`);
      const data = await res.json();
      if (!data.success) return;

      const list = Array.isArray(data.conversations) ? data.conversations : [];
      if (data.counts) {
        updateInboxBadges(data.counts.awaiting);
        if (inboxTotalLabel) inboxTotalLabel.textContent = `${data.counts.total} conversa${data.counts.total === 1 ? '' : 's'}`;
      }

      if (list.length === 0) {
        inboxConversationList.innerHTML = '<div class="inbox-empty-list">Nenhuma conversa encontrada para este filtro.</div>';
        return;
      }

      inboxConversationList.innerHTML = list.map(c => {
        const isActive = Number(c.id) === Number(selectedInboxLeadId);
        const prefix = c.last_sender_kind === 'lead' ? '' : (c.last_sender_kind === 'human' ? 'Você: ' : 'IA: ');
        const preview = escapeHtml(`${prefix}${c.last_message || ''}`.slice(0, 80));
        const pausedTag = Number(c.ai_paused) === 1
          ? '<span class="inbox-badge-organic inbox-tag-paused">IA Pausada</span>'
          : '';
        const replyTag = c.awaiting_reply
          ? '<span class="inbox-badge-organic inbox-tag-reply">Respondeu</span>'
          : '';
        const qualTag = c.status === 'qualified'
          ? '<span class="inbox-badge-organic">Qualificado</span>'
          : '';
        return `
          <button type="button" class="inbox-conv-item ${isActive ? 'active' : ''}" data-lead-id="${Number(c.id)}">
            <div class="inbox-avatar">${escapeHtml(getLeadInitials(c.company_name))}</div>
            <div class="inbox-conv-body">
              <div class="inbox-conv-top">
                <span class="inbox-conv-name">${escapeHtml(c.company_name)}</span>
                <span class="inbox-conv-time font-mono">${escapeHtml(formatInboxTime(c.last_message_at))}</span>
              </div>
              <div class="inbox-conv-preview">${preview || 'Sem mensagens ainda'}</div>
              <div class="inbox-conv-tags">
                <span class="inbox-badge-organic">${escapeHtml(c.origin_label || 'Lead Orgânico')}</span>
                ${replyTag}
                ${pausedTag}
                ${qualTag}
              </div>
            </div>
          </button>
        `;
      }).join('');
    } catch (err) {
      if (!silent) {
        inboxConversationList.innerHTML = '<div class="inbox-empty-list">Erro ao carregar conversas.</div>';
      }
    }
  }

  async function loadInboxMessages(leadId, { silent = false } = {}) {
    if (!leadId) return;
    try {
      const res = await fetch(`/api/dashboard/inbox/${Number(leadId)}/messages`);
      const data = await res.json();
      if (!data.success) return;
      selectedInboxLead = data.lead;
      if (inboxEmptyState) inboxEmptyState.classList.add('hidden');
      if (inboxThreadPanel) inboxThreadPanel.classList.remove('hidden');
      renderInboxThreadHeader(data.lead);
      renderInboxMessages(data.messages || [], silent);
    } catch (err) {
      if (!silent) setInboxFeedback('Erro ao carregar histórico.', true);
    }
  }

  function openInboxThread(leadId) {
    selectedInboxLeadId = Number(leadId);
    setInboxFeedback('');
    document.querySelectorAll('.inbox-conv-item').forEach(el => {
      el.classList.toggle('active', Number(el.dataset.leadId) === selectedInboxLeadId);
    });
    loadInboxMessages(selectedInboxLeadId, { silent: false });
  }

  async function sendInboxText() {
    if (!selectedInboxLeadId || !inboxComposerText) return;
    const text = inboxComposerText.value.trim();
    if (!text) return;

    if (btnInboxSendText) btnInboxSendText.disabled = true;
    setInboxFeedback('Enviando pelo WhatsApp...');
    try {
      const res = await fetch(`/api/dashboard/inbox/${selectedInboxLeadId}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setInboxFeedback(data.error || 'Falha ao enviar mensagem.', true);
        return;
      }
      inboxComposerText.value = '';
      inboxComposerText.style.height = '40px';
      selectedInboxLead = data.lead;
      setInboxFeedback('Mensagem enviada — IA pausada automaticamente.');
      await Promise.all([loadInboxMessages(selectedInboxLeadId), loadInboxList({ silent: true })]);
    } catch (err) {
      setInboxFeedback(`Erro ao enviar: ${err.message}`, true);
    } finally {
      if (btnInboxSendText) btnInboxSendText.disabled = false;
    }
  }

  function cancelAudioRecording() {
    if (inboxRecTimerInterval) {
      clearInterval(inboxRecTimerInterval);
      inboxRecTimerInterval = null;
    }
    inboxRecSeconds = 0;
    if (inboxMediaRecorder && inboxMediaRecorder.state !== 'inactive') {
      try {
        inboxMediaRecorder.ondataavailable = null;
        inboxMediaRecorder.onstop = null;
        inboxMediaRecorder.stop();
      } catch { }
    }
    inboxMediaRecorder = null;
    if (inboxMediaStream) {
      try { inboxMediaStream.getTracks().forEach(t => t.stop()); } catch { }
      inboxMediaStream = null;
    }
    inboxAudioChunks = [];
    if (inboxRecordingBar) inboxRecordingBar.classList.add('hidden');
    if (inboxComposerRow) inboxComposerRow.classList.remove('hidden');
  }

  async function startAudioRecording() {
    if (!selectedInboxLeadId) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setInboxFeedback('Seu navegador não suporta gravação de áudio.', true);
      return;
    }
    try {
      inboxMediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus') ? 'audio/ogg;codecs=opus' : '');
      inboxMediaRecorder = preferredMime
        ? new MediaRecorder(inboxMediaStream, { mimeType: preferredMime })
        : new MediaRecorder(inboxMediaStream);
      inboxAudioChunks = [];
      inboxMediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) inboxAudioChunks.push(ev.data);
      };
      inboxMediaRecorder.start();

      inboxRecSeconds = 0;
      if (inboxRecordingTimer) inboxRecordingTimer.textContent = '00:00';
      if (inboxComposerRow) inboxComposerRow.classList.add('hidden');
      if (inboxRecordingBar) inboxRecordingBar.classList.remove('hidden');
      setInboxFeedback('');

      inboxRecTimerInterval = setInterval(() => {
        inboxRecSeconds++;
        const mm = String(Math.floor(inboxRecSeconds / 60)).padStart(2, '0');
        const ss = String(inboxRecSeconds % 60).padStart(2, '0');
        if (inboxRecordingTimer) inboxRecordingTimer.textContent = `${mm}:${ss}`;
      }, 1000);
    } catch (err) {
      setInboxFeedback(`Permissão de microfone negada ou indisponível: ${err.message}`, true);
      cancelAudioRecording();
    }
  }

  async function finishAndSendAudioRecording() {
    if (!inboxMediaRecorder || !selectedInboxLeadId) return;
    const rec = inboxMediaRecorder;
    const mimeType = rec.mimeType || 'audio/webm';
    if (btnInboxSendAudio) btnInboxSendAudio.disabled = true;
    setInboxFeedback('Convertendo e enviando áudio PTT...');

    rec.onstop = async () => {
      try {
        const blob = new Blob(inboxAudioChunks, { type: mimeType });
        cancelAudioRecording();
        if (blob.size < 256) {
          setInboxFeedback('Áudio muito curto. Grave novamente.', true);
          return;
        }
        const res = await fetch(`/api/dashboard/inbox/${selectedInboxLeadId}/send-audio`, {
          method: 'POST',
          headers: { 'Content-Type': mimeType.split(';')[0] || 'audio/webm' },
          body: blob
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setInboxFeedback(data.error || 'Falha ao enviar áudio.', true);
          return;
        }
        setInboxFeedback('Áudio enviado — IA pausada automaticamente.');
        await Promise.all([loadInboxMessages(selectedInboxLeadId), loadInboxList({ silent: true })]);
      } catch (err) {
        setInboxFeedback(`Erro ao enviar áudio: ${err.message}`, true);
      } finally {
        if (btnInboxSendAudio) btnInboxSendAudio.disabled = false;
      }
    };

    try {
      rec.stop();
    } catch (err) {
      cancelAudioRecording();
      if (btnInboxSendAudio) btnInboxSendAudio.disabled = false;
      setInboxFeedback(`Erro ao finalizar gravação: ${err.message}`, true);
    }
  }

  safeListen(btnViewOverview, 'click', () => switchMainView('overview'));
  safeListen(btnViewAtendimento, 'click', () => switchMainView('atendimento'));
  safeListen(btnTopbarAtendimento, 'click', () => switchMainView('atendimento'));

  safeListen(inboxConversationList, 'click', (e) => {
    const item = e.target.closest('.inbox-conv-item');
    if (item && item.dataset.leadId) {
      openInboxThread(item.dataset.leadId);
    }
  });

  safeListen(inboxFilterRow, 'click', (e) => {
    const chip = e.target.closest('.inbox-filter-chip');
    if (!chip) return;
    activeInboxFilter = chip.dataset.filter || 'all';
    document.querySelectorAll('.inbox-filter-chip').forEach(el => {
      el.classList.toggle('active', el === chip);
    });
    loadInboxList();
  });

  safeListen(inboxSearchInput, 'input', () => {
    clearTimeout(inboxSearchTimer);
    inboxSearchTimer = setTimeout(() => loadInboxList(), 250);
  });

  safeListen(btnInboxSendText, 'click', sendInboxText);
  safeListen(inboxComposerText, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendInboxText();
    }
  });
  safeListen(inboxComposerText, 'input', () => {
    inboxComposerText.style.height = '40px';
    inboxComposerText.style.height = `${Math.min(120, inboxComposerText.scrollHeight)}px`;
  });

  safeListen(btnInboxRecordAudio, 'click', startAudioRecording);
  safeListen(btnInboxCancelAudio, 'click', () => {
    cancelAudioRecording();
    setInboxFeedback('Gravação cancelada.');
  });
  safeListen(btnInboxSendAudio, 'click', finishAndSendAudioRecording);

  safeListen(btnInboxToggleAi, 'click', async () => {
    if (!selectedInboxLeadId || !selectedInboxLead) return;
    const nextPaused = Number(selectedInboxLead.ai_paused) !== 1;
    btnInboxToggleAi.disabled = true;
    try {
      const res = await fetch(`/api/dashboard/leads/${selectedInboxLeadId}/toggle-ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: nextPaused })
      });
      const data = await res.json();
      if (data.success && data.lead) {
        selectedInboxLead = { ...selectedInboxLead, ...data.lead };
        renderInboxThreadHeader(selectedInboxLead);
        setInboxFeedback(nextPaused ? 'IA pausada para este contato.' : 'IA retomada para este contato.');
        loadInboxList({ silent: true });
      }
    } finally {
      btnInboxToggleAi.disabled = false;
    }
  });

  safeListen(btnInboxNotifyCloser, 'click', async () => {
    if (!selectedInboxLeadId) return;
    btnInboxNotifyCloser.disabled = true;
    try {
      const res = await fetch(`/api/dashboard/leads/${selectedInboxLeadId}/notify-closer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      setInboxFeedback(data.success ? 'Closer notificado com sucesso!' : (data.error || 'Falha ao notificar Closer.'), !data.success);
    } finally {
      btnInboxNotifyCloser.disabled = false;
    }
  });

  safeListen(btnInboxSendCrm, 'click', async () => {
    if (!selectedInboxLeadId) return;
    btnInboxSendCrm.disabled = true;
    try {
      const res = await fetch(`/api/dashboard/leads/${selectedInboxLeadId}/sync-crm`, {
        method: 'POST'
      });
      const data = await res.json();
      if (data.success && selectedInboxLead) {
        selectedInboxLead.crm_synced = 1;
        renderInboxThreadHeader(selectedInboxLead);
      }
      setInboxFeedback(data.success ? 'Dossiê enviado ao CRM!' : (data.error || 'Falha ao enviar para o CRM.'), !data.success);
    } finally {
      btnInboxSendCrm.disabled = false;
    }
  });

  // Inicialização com Verificação de Autenticação (JWT Cookie HTTP-only)
  async function checkInitialAuth() {
    initConstellationBackground();

    try {
      const res = await originalFetch('/api/auth/verify', {
        credentials: 'same-origin'
      });
      const data = await res.json();
      if (!res.ok || !data.authenticated || !data.user) {
        showLoginOverlay();
        return;
      }

      hideLoginOverlay();
      showDashboard(data.user);
    } catch {
      showLoginOverlay();
    }
  }

  checkInitialAuth();
});

