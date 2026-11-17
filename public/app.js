/**
 * FormAuto — Client Application Controller
 * Light, quiet, professional dashboard for automated form testing.
 */

(() => {
  'use strict';

  /* ------------------------------------------------------------------ *
   * CONSTANTS & STORAGE KEYS
   * ------------------------------------------------------------------ */
  const STORAGE_KEYS = {
    CLIENT_ID: 'form_filler_client_id',
    GROQ_KEY: 'form_filler_groq_key',
    SETTINGS: 'form_filler_settings',
    HISTORY: 'form_filler_history',
    PERMISSION: 'form_filler_permission_granted',
    LAST_FORM_URL: 'form_filler_last_form_url',
    THEME: 'form_filler_theme',
  };

  function apiUrl(path) {
    const base = (window.APP_CONFIG && window.APP_CONFIG.API_BASE) || '';
    if (!base) return path;
    return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  }

  const DEFAULT_SETTINGS = {
    apiKey: '',
    defaultModel: 'openai/gpt-oss-20b',
    defaultRegion: 'india',
    defaultHinglish: 'off',
    defaultMinDelay: 3,
    defaultMaxDelay: 7,
    mockMode: false,
    typingMin: 30,
    typingMax: 90,
    isolatedContext: true,
    clearCookies: false,
  };

  /* ------------------------------------------------------------------ *
   * CLIENT ID INITIALIZATION
   * ------------------------------------------------------------------ */
  function getOrCreateClientId() {
    let id = localStorage.getItem(STORAGE_KEYS.CLIENT_ID);
    if (!id || id.length < 10) {
      id = 'client-' + (crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36));
      localStorage.setItem(STORAGE_KEYS.CLIENT_ID, id);
    }
    return id;
  }

  const CLIENT_ID = getOrCreateClientId();

  /* ------------------------------------------------------------------ *
   * APPLICATION STATE
   * ------------------------------------------------------------------ */
  const state = {
    currentView: 'new-batch',
    settings: { ...DEFAULT_SETTINGS },
    history: [],
    usage: { used: 0, limit: 400, remaining: 400, maxPerBatch: 50 },
    parsedQuestions: [],
    hasIdentityFields: { name: false, email: false, phone: false, age: false, city: false },
    parsedFormUrl: '',
    parsedTitle: '',
    activeBatch: null,
    timerInterval: null,
    sseSource: null,
    reconnectTimer: null,
    bannerGraceTimer: null,
    logFilter: 'all',
    logSearch: '',
    selectedResult: null,
    isServerless: Boolean(window.location.hostname.includes('vercel.app') || window.location.hostname.includes('netlify.app') || window.location.hostname.includes('.functions.net')),
  };

  window.__formAutoState = state;

  /* ------------------------------------------------------------------ *
   * DOM ELEMENTS CACHE
   * ------------------------------------------------------------------ */
  const el = {
    // Nav & Sidebar
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    closeSidebarBtn: document.getElementById('closeSidebarBtn'),
    brandHomeLink: document.getElementById('brandHomeLink'),
    menuToggleBtn: document.getElementById('menuToggleBtn'),
    pageTitleBreadcrumb: document.getElementById('pageTitleBreadcrumb'),
    pageDescriptionText: document.getElementById('pageDescriptionText'),
    healthBadge: document.getElementById('healthBadge'),
    healthLabel: document.getElementById('healthLabel'),
    reconnectingBanner: document.getElementById('reconnectingBanner'),
    liveActiveDot: document.getElementById('liveActiveDot'),
    historyCountBadge: document.getElementById('historyCountBadge'),
    sidebarUsageText: document.getElementById('sidebarUsageText'),
    sidebarUsageBar: document.getElementById('sidebarUsageBar'),
    sidebarKeyStatus: document.getElementById('sidebarKeyStatus'),
    themeBtns: document.querySelectorAll('.theme-btn'),
    backendBanner: document.getElementById('backendBanner'),

    // Landing Hero Elements
    landingAutomateBtn: document.getElementById('landingAutomateBtn'),
    landingMockCardTrigger: document.getElementById('landingMockCardTrigger'),

    // Views
    views: {
      'landing': document.getElementById('view-landing'),
      'new-batch': document.getElementById('view-new-batch'),
      'live-run': document.getElementById('view-live-run'),
      'history': document.getElementById('view-history'),
      'settings': document.getElementById('view-settings'),
    },

    // Step 1: Form URL & Preview
    formUrlInput: document.getElementById('formUrlInput'),
    pasteUrlBtn: document.getElementById('pasteUrlBtn'),
    parseFormBtn: document.getElementById('parseFormBtn'),
    quickFillMockBtn: document.getElementById('quickFillMockBtn'),
    urlValidationMsg: document.getElementById('urlValidationMsg'),
    parseStatusText: document.getElementById('parseStatusText'),
    formPreviewWrap: document.getElementById('formPreviewWrap'),
    previewHeaderTitle: document.getElementById('previewHeaderTitle'),
    previewQuestionCountBadge: document.getElementById('previewQuestionCountBadge'),
    previewQuestionsList: document.getElementById('previewQuestionsList'),
    parseErrorWrap: document.getElementById('parseErrorWrap'),
    parseErrorMessage: document.getElementById('parseErrorMessage'),
    retryParseBtn: document.getElementById('retryParseBtn'),

    // Step 2: Response Count
    responseCountInput: document.getElementById('responseCountInput'),
    responseCountSlider: document.getElementById('responseCountSlider'),
    stepperMinusBtn: document.getElementById('stepperMinusBtn'),
    stepperPlusBtn: document.getElementById('stepperPlusBtn'),
    quotaRemainingBadge: document.getElementById('quotaRemainingBadge'),
    countChips: document.querySelectorAll('.count-chip'),
    countPresetsControl: document.getElementById('countPresetsControl'),
    countPresetBtns: document.querySelectorAll('.count-preset-btn, #countPresetsControl button, .segmented-btn[data-count]'),

    // Step indicators
    stepBadge1: document.getElementById('stepBadge1'),
    stepStatus1: document.getElementById('stepStatus1'),
    stepBadge2: document.getElementById('stepBadge2'),
    stepBadge3: document.getElementById('stepBadge3'),
    stepBadge4: document.getElementById('stepBadge4'),

    // Permission Checkbox
    permissionCheckbox: document.getElementById('permissionCheckbox'),

    // Step 3: Persona Context
    contextInput: document.getElementById('contextInput'),
    charCount: document.getElementById('charCount'),
    presetChips: document.querySelectorAll('.preset-chip'),

    // Step 4: Advanced Persona Settings
    advancedAccordion: document.getElementById('advancedAccordion'),
    accordionToggleBtn: document.getElementById('accordionToggleBtn'),
    regionFlavorControl: document.getElementById('regionFlavorControl'),
    hinglishControl: document.getElementById('hinglishControl'),
    ageMinInput: document.getElementById('ageMinInput'),
    ageMaxInput: document.getElementById('ageMaxInput'),
    delayMinInput: document.getElementById('delayMinInput'),
    delayMaxInput: document.getElementById('delayMaxInput'),
    randomizeMixBtn: document.getElementById('randomizeMixBtn'),
    chaosSlider: document.getElementById('chaosSlider'),
    chaosVal: document.getElementById('chaosVal'),
    archetypeTotalLine: document.getElementById('archetypeTotalLine'),
    archetypeTotalVal: document.getElementById('archetypeTotalVal'),

    // Archetype sliders
    archetypes: {
      unaware: { slider: document.getElementById('weightUnaware'), val: document.getElementById('weightUnawareVal') },
      casual: { slider: document.getElementById('weightCasual'), val: document.getElementById('weightCasualVal') },
      savvy: { slider: document.getElementById('weightSavvy'), val: document.getElementById('weightSavvyVal') },
      pastVictim: { slider: document.getElementById('weightPastVictim'), val: document.getElementById('weightPastVictimVal') },
      wildcard: { slider: document.getElementById('weightWildcard'), val: document.getElementById('weightWildcardVal') },
    },

    // Action buttons & notices
    missingKeyNotice: document.getElementById('missingKeyNotice'),
    linkToSettingsFromNotice: document.getElementById('linkToSettingsFromNotice'),
    startBatchBtn: document.getElementById('startBatchBtn'),
    dryRunPreviewBtn: document.getElementById('dryRunPreviewBtn'),
    batchSummaryLine: document.getElementById('batchSummaryLine'),

    // Live Run Panel & Run Preview Card
    liveEmptyState: document.getElementById('liveIdleState'),
    previewSummaryForm: document.getElementById('previewSummaryForm'),
    previewSummaryCount: document.getElementById('previewSummaryCount'),
    previewSummaryEta: document.getElementById('previewSummaryEta'),
    previewSummaryQuota: document.getElementById('previewSummaryQuota'),
    previewSummaryMethod: document.getElementById('previewSummaryMethod'),
    previewSummaryModeBadge: document.getElementById('previewSummaryModeBadge'),
    personaStackedBar: document.getElementById('personaStackedBar'),
    personaMixTotal: document.getElementById('personaMixTotal'),
    personaMixLegend: document.getElementById('personaMixLegend'),
    previewSampleBtn: document.getElementById('previewSampleBtn'),
    sampleSkeleton: document.getElementById('sampleSkeleton'),
    sampleOutputWrap: document.getElementById('sampleOutputWrap'),
    samplePersonaName: document.getElementById('samplePersonaName'),
    samplePersonaArchetype: document.getElementById('samplePersonaArchetype'),
    sampleAnswersList: document.getElementById('sampleAnswersList'),
    liveActiveWrap: document.getElementById('liveActiveWrap'),
    liveRunFormTitle: document.getElementById('liveRunFormTitle'),
    liveRunBatchId: document.getElementById('liveRunBatchId'),
    liveStartTime: document.getElementById('liveStartTime'),
    batchIdCopyBtn: document.getElementById('batchIdCopyBtn'),
    liveCompletedActions: document.getElementById('liveCompletedActions'),
    downloadResultsBtn: document.getElementById('downloadResultsBtn'),
    runAgainBtn: document.getElementById('runAgainBtn'),
    statModeBadge: document.getElementById('statModeBadge'),
    statProgressVal: document.getElementById('statProgressVal'),
    statProgressSubtext: document.getElementById('statProgressSubtext'),
    statProgressPct: document.getElementById('statProgressPct'),
    circularProgressRing: document.getElementById('circularProgressRing'),
    metricCompletedCount: document.getElementById('metricCompletedCount'),
    metricFailedCount: document.getElementById('metricFailedCount'),
    metricCardFailed: document.getElementById('metricCardFailed'),
    metricRemainingCount: document.getElementById('metricRemainingCount'),
    statElapsedVal: document.getElementById('statElapsedVal'),
    statEtaVal: document.getElementById('statEtaVal'),
    statFailuresVal: document.getElementById('statFailuresVal'),
    liveProgressBar: document.getElementById('liveProgressBar'),
    liveStatusDot: document.getElementById('liveStatusDot'),
    liveStatusLabel: document.getElementById('liveStatusLabel'),
    pauseBatchBtn: document.getElementById('pauseBatchBtn'),
    pauseBtnLabel: document.getElementById('pauseBtnLabel'),
    stopBatchBtn: document.getElementById('stopBatchBtn'),
    liveIdleState: document.getElementById('liveIdleState'),
    liveGoNewBatchBtn: document.getElementById('liveGoNewBatchBtn'),

    // Live Run Tabs
    tabBtns: document.querySelectorAll('.tab-btn'),
    tabPanes: document.querySelectorAll('.tab-pane'),
    responsesTabCount: document.getElementById('responsesTabCount'),
    responsesTable: document.getElementById('responsesTable'),
    responsesTableHead: document.getElementById('responsesTableHead'),
    responsesTableBody: document.getElementById('responsesTableBody'),
    distributionContainer: document.getElementById('distributionContainer'),

    // Terminal Log
    terminalBody: document.getElementById('terminalBody'),
    terminalFilterBtns: document.querySelectorAll('.term-btn[data-filter]'),
    logFilterSelect: document.getElementById('logFilterSelect'),
    logSearchInput: document.getElementById('logSearchInput'),
    copyLogsBtn: document.getElementById('copyLogsBtn'),
    clearLogsBtn: document.getElementById('clearLogsBtn'),
    clearLogBtn: document.getElementById('clearLogBtn'),
    downloadLogBtn: document.getElementById('downloadLogBtn'),

    // Drawer & Modal
    drawerBackdrop: document.getElementById('drawerBackdrop'),
    respondentDrawer: document.getElementById('respondentDrawer'),
    drawerTitle: document.getElementById('drawerTitle'),
    drawerBody: document.getElementById('drawerBody'),
    closeDrawerBtn: document.getElementById('closeDrawerBtn'),
    modalBackdrop: document.getElementById('modalBackdrop'),
    modalTitle: document.getElementById('modalTitle'),
    modalMessage: document.getElementById('modalMessage'),
    modalCancelBtn: document.getElementById('modalCancelBtn'),
    modalConfirmBtn: document.getElementById('modalConfirmBtn'),

    // History View
    historyListContainer: document.getElementById('historyListContainer'),
    historySearchInput: document.getElementById('historySearchInput'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),

    // Settings View
    settingsApiKey: document.getElementById('settingsApiKey'),
    toggleApiKeyVisibilityBtn: document.getElementById('toggleShowKeyBtn') || document.getElementById('toggleApiKeyVisibilityBtn'),
    testApiKeyBtn: document.getElementById('testApiKeyBtn'),
    keyStatusDot: document.getElementById('keyStatusDot'),
    keyStatusText: document.getElementById('keyStatusText'),
    settingsDefaultModel: document.getElementById('settingsDefaultModel'),
    settingsDefaultRegion: document.getElementById('settingsDefaultRegion'),
    mockModeToggle: document.getElementById('mockModeToggle'),
    settingsTypingMin: document.getElementById('settingsTypingMin'),
    settingsTypingMax: document.getElementById('settingsTypingMax'),
    settingsDelayMin: document.getElementById('settingsDelayMin'),
    settingsDelayMax: document.getElementById('settingsDelayMax'),
    settingsIsolatedContext: document.getElementById('settingsIsolatedContext'),
    settingsClearCookies: document.getElementById('settingsClearCookies'),
    settingsUsageText: document.getElementById('settingsUsageText'),
    settingsUsageBar: document.getElementById('settingsUsageBar'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    clearAllDataBtn: document.getElementById('clearAllDataBtn'),
    toastContainer: document.getElementById('toastContainer'),
  };

  /* ------------------------------------------------------------------ *
   * INITIALIZATION
   * ------------------------------------------------------------------ */
  async function initApp() {
    setupThemeSystem();
    loadSettings();
    loadHistory();
    setupNavigation();
    setupFormControls();
    setupArchetypeControls();
    setupRunPreviewControls();
    setupLiveRunControls();
    setupDrawerAndModal();
    setupSettingsView();
    updateSidebarKeyStatus();
    startHealthPolling();
    await fetchUsage();
    await checkActiveBatch();
  }

  /* ------------------------------------------------------------------ *
   * THEME MANAGEMENT (Light, Dark, System)
   * ------------------------------------------------------------------ */
  function setupThemeSystem() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'system';
    applyTheme(savedTheme, false);

    if (el.themeBtns) {
      el.themeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          applyTheme(btn.dataset.theme, true);
        });
      });
    }

    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        const current = localStorage.getItem(STORAGE_KEYS.THEME) || 'system';
        if (current === 'system') {
          applyTheme('system', false);
        }
      });
    } catch (_) {}
  }

  function applyTheme(theme, persist = true) {
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEYS.THEME, theme);
      } catch (_) {}
    }

    let effective = theme;
    if (theme === 'system') {
      try {
        effective = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      } catch (_) {
        effective = 'light';
      }
    }

    document.documentElement.setAttribute('data-theme', effective);
    document.documentElement.style.colorScheme = effective;

    if (el.themeBtns) {
      el.themeBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.theme === theme);
      });
    }
  }

  function updateSidebarKeyStatus() {
    if (!el.sidebarKeyStatus) return;
    const dot = el.sidebarKeyStatus.querySelector('.key-status-dot');
    const text = el.sidebarKeyStatus.querySelector('.key-status-text');
    const userKey = getActiveApiKey();
    if (userKey) {
      if (dot) dot.className = 'key-status-dot active';
      if (text) text.textContent = 'Using your key (Unlimited)';
    } else {
      if (dot) dot.className = 'key-status-dot active';
      if (text) text.textContent = 'Using server key (400 limit)';
    }
  }

  /* ------------------------------------------------------------------ *
   * SETTINGS & LOCAL STORAGE
   * ------------------------------------------------------------------ */
  function loadSettings() {
    const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (saved) {
      try {
        state.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
      } catch (e) {
        state.settings = { ...DEFAULT_SETTINGS };
      }
    }
    const savedKey = localStorage.getItem(STORAGE_KEYS.GROQ_KEY);
    if (savedKey) {
      state.settings.apiKey = savedKey;
      if (el.settingsApiKey) el.settingsApiKey.value = savedKey;
    }

    if (el.settingsDefaultModel) el.settingsDefaultModel.value = state.settings.defaultModel || 'openai/gpt-oss-20b';
    if (el.settingsDefaultRegion) el.settingsDefaultRegion.value = state.settings.defaultRegion || 'india';
    if (el.mockModeToggle) el.mockModeToggle.checked = Boolean(state.settings.mockMode);
    if (el.settingsTypingMin) el.settingsTypingMin.value = state.settings.typingMin || 30;
    if (el.settingsTypingMax) el.settingsTypingMax.value = state.settings.typingMax || 90;
    if (el.settingsDelayMin) el.settingsDelayMin.value = state.settings.defaultMinDelay || 3;
    if (el.settingsDelayMax) el.settingsDelayMax.value = state.settings.defaultMaxDelay || 7;
    if (el.settingsIsolatedContext) el.settingsIsolatedContext.checked = state.settings.isolatedContext !== false;
    if (el.settingsClearCookies) el.settingsClearCookies.checked = Boolean(state.settings.clearCookies);

    // Permission checkbox initialization
    const lastUrl = localStorage.getItem(STORAGE_KEYS.LAST_FORM_URL) || '';
    if (lastUrl && el.formUrlInput) el.formUrlInput.value = lastUrl;
    if (el.permissionCheckbox) el.permissionCheckbox.checked = localStorage.getItem(STORAGE_KEYS.PERMISSION) === 'true';

    updateArchetypeSliderTracks();
    updateBatchSummary();
  }

  function getActiveApiKey() {
    return (state.settings.apiKey || '').trim();
  }

  /* ------------------------------------------------------------------ *
   * QUOTA & USAGE SERVICE
   * ------------------------------------------------------------------ */
  async function fetchUsage() {
    try {
      const userKey = getActiveApiKey();
      const res = await fetch(apiUrl('/api/usage'), {
        headers: {
          'X-Client-Id': CLIENT_ID,
          ...(userKey ? { 'X-Groq-Key': userKey } : {}),
        },
      });
      if (res.ok) {
        const data = await res.json();
        state.usage = {
          used: data.used || 0,
          limit: data.limit || 400,
          remaining: data.remaining !== undefined ? data.remaining : 400,
          maxPerBatch: data.maxPerBatch || 50,
          isUnlimited: Boolean(data.isUnlimited || userKey),
        };
        renderUsageMeters();
        updateCountPresetsQuota();
        updateBatchSummary();
      }
    } catch (err) {
      console.warn('Could not fetch quota usage:', err);
    }
  }

  function renderUsageMeters() {
    const userKey = getActiveApiKey();
    const isUnlimited = Boolean(userKey || state.usage?.isUnlimited);
    const { used, limit, remaining, maxPerBatch } = state.usage;

    el.sidebarUsageBar.className = 'usage-bar-fill';
    el.settingsUsageBar.className = 'usage-bar-fill';

    if (isUnlimited) {
      el.sidebarUsageText.textContent = 'Unlimited (Your API key)';
      el.sidebarUsageBar.style.width = '100%';
      el.sidebarUsageBar.classList.add('unlimited');

      el.settingsUsageText.textContent = 'Unlimited responses (Using your own Groq API key)';
      el.settingsUsageBar.style.width = '100%';
      el.settingsUsageBar.classList.add('unlimited');

      el.quotaRemainingBadge.textContent = 'Quota: Unlimited (BYO key)';
      el.quotaRemainingBadge.style.color = 'var(--success)';

      el.responseCountInput.max = maxPerBatch;
      el.responseCountSlider.max = maxPerBatch;
      el.startBatchBtn.disabled = false;
    } else {
      const pct = Math.min(100, Math.round((used / limit) * 100));
      const statusText = `${used} of ${limit} used`;
      el.sidebarUsageText.textContent = statusText;
      el.sidebarUsageBar.style.width = `${pct}%`;

      el.settingsUsageText.textContent = `${used} of ${limit} responses used (${remaining} remaining)`;
      el.settingsUsageBar.style.width = `${pct}%`;

      if (pct >= 100) {
        el.sidebarUsageBar.classList.add('danger');
        el.settingsUsageBar.classList.add('danger');
      } else if (pct >= 80) {
        el.sidebarUsageBar.classList.add('warning');
        el.settingsUsageBar.classList.add('warning');
      }

      el.quotaRemainingBadge.textContent = `Remaining quota: ${remaining}`;

      // Clamp count inputs to min(maxPerBatch, remaining)
      const maxAllowed = Math.max(1, Math.min(maxPerBatch, remaining));
      el.responseCountInput.max = maxAllowed;
      el.responseCountSlider.max = maxAllowed;

      if (parseInt(el.responseCountInput.value, 10) > maxAllowed) {
        el.responseCountInput.value = maxAllowed;
        el.responseCountSlider.value = maxAllowed;
      }

      if (remaining <= 0) {
        el.startBatchBtn.disabled = true;
        el.quotaRemainingBadge.style.color = 'var(--error)';
        el.quotaRemainingBadge.textContent = 'Server quota reached (0 remaining). Add your key in Settings for unlimited!';
      } else {
        el.quotaRemainingBadge.style.color = '';
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * NAVIGATION & VIEWS
   * ------------------------------------------------------------------ */
  function openMobileSidebar() {
    if (el.sidebar) el.sidebar.classList.add('open');
    if (el.sidebarBackdrop) el.sidebarBackdrop.classList.add('open');
    document.body.classList.add('sidebar-open-locked');
  }

  function closeMobileSidebar() {
    if (el.sidebar) el.sidebar.classList.remove('open');
    if (el.sidebarBackdrop) el.sidebarBackdrop.classList.remove('open');
    document.body.classList.remove('sidebar-open-locked');
  }

  function toggleMobileSidebar() {
    if (el.sidebar && el.sidebar.classList.contains('open')) {
      closeMobileSidebar();
    } else {
      openMobileSidebar();
    }
  }

  function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach((link) => {
      link.addEventListener('click', () => {
        const view = link.dataset.view;
        switchView(view);
      });
    });

    if (el.landingAutomateBtn) {
      el.landingAutomateBtn.addEventListener('click', () => switchView('new-batch'));
    }

    if (el.landingMockCardTrigger) {
      el.landingMockCardTrigger.addEventListener('click', () => switchView('new-batch'));
    }

    if (el.brandHomeLink) {
      el.brandHomeLink.addEventListener('click', (e) => {
        e.preventDefault();
        switchView('landing');
      });
    }

    if (el.menuToggleBtn) {
      el.menuToggleBtn.addEventListener('click', toggleMobileSidebar);
    }

    if (el.closeSidebarBtn) {
      el.closeSidebarBtn.addEventListener('click', closeMobileSidebar);
    }

    if (el.sidebarBackdrop) {
      el.sidebarBackdrop.addEventListener('click', closeMobileSidebar);
    }

    if (el.linkToSettingsFromNotice) {
      el.linkToSettingsFromNotice.addEventListener('click', (e) => {
        e.preventDefault();
        switchView('settings');
      });
    }

    if (el.liveGoNewBatchBtn) {
      el.liveGoNewBatchBtn.addEventListener('click', () => switchView('new-batch'));
    }

    const histBtn = document.getElementById('historyStartBtn');
    if (histBtn) {
      histBtn.addEventListener('click', () => switchView('new-batch'));
    }

    if (el.historySearchInput) {
      el.historySearchInput.addEventListener('input', () => renderHistoryList());
    }
  }

  function switchView(viewName) {
    state.currentView = viewName;

    document.querySelectorAll('.nav-link').forEach((link) => {
      link.classList.toggle('active', link.dataset.view === viewName);
    });

    Object.entries(el.views).forEach(([name, container]) => {
      if (container) {
        const isActive = name === viewName;
        container.classList.toggle('active', isActive);
        container.style.display = isActive ? 'block' : 'none';
      }
    });

    if (viewName === 'landing') {
      el.pageTitleBreadcrumb.textContent = 'Overview';
      el.pageDescriptionText.textContent = 'Simulate realistic audiences for any Google Form with autonomous AI personas';
    } else if (viewName === 'new-batch') {
      const title = state.parsedTitle || (state.parsedQuestions.length ? 'Target Form' : 'Mock Google Form');
      const qText = state.parsedQuestions.length ? `${state.parsedQuestions.length} questions` : '6 questions';
      const quotaText = getActiveApiKey() ? 'Unlimited responses (BYO key)' : `${state.usage.remaining} responses left`;
      el.pageTitleBreadcrumb.textContent = 'New Batch Setup';
      el.pageDescriptionText.textContent = `${title}, ${qText}, ${quotaText}`;
      if (el.liveIdleState && !state.activeBatch) el.liveIdleState.style.display = 'flex';
      updateBatchSummary();
    } else if (viewName === 'live-run') {
      el.pageTitleBreadcrumb.textContent = 'Live Run';
      const hasBatch = state.activeBatch;
      if (hasBatch) {
        const id = (state.activeBatch.id || state.activeBatch.batchId || '').slice(0, 8);
        const count = state.activeBatch.total || state.activeBatch.count || 5;
        const startTimeStr = state.activeBatch.startTime ? new Date(state.activeBatch.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now';
        el.pageDescriptionText.textContent = `Batch ID: ${id} · ${count} responses · Started ${startTimeStr}`;
        if (el.liveActiveWrap) el.liveActiveWrap.style.display = 'block';
        if (el.liveIdleState) el.liveIdleState.style.display = 'none';
      } else {
        el.pageDescriptionText.textContent = 'Real-time execution, logs, and live submission monitoring';
        if (el.liveActiveWrap) el.liveActiveWrap.style.display = 'none';
        if (el.liveIdleState) el.liveIdleState.style.display = 'flex';
      }
    } else if (viewName === 'history') {
      el.pageTitleBreadcrumb.textContent = 'History';
      el.pageDescriptionText.textContent = 'All your form automation runs';
      renderHistoryList();
    } else if (viewName === 'settings') {
      el.pageTitleBreadcrumb.textContent = 'Settings';
      el.pageDescriptionText.textContent = 'Configure your AI key, model and execution preferences';
    }

    closeMobileSidebar();
  }

  /* ------------------------------------------------------------------ *
   * STEP 1-4: FORM SETUP CONTROLS
   * ------------------------------------------------------------------ */
  function setupFormControls() {
    // Form URL change: uncheck permission if URL changes
    el.formUrlInput.addEventListener('input', () => {
      const currentUrl = el.formUrlInput.value.trim();
      const lastUrl = localStorage.getItem(STORAGE_KEYS.LAST_FORM_URL) || '';
      if (currentUrl !== lastUrl) {
        el.permissionCheckbox.checked = false;
        localStorage.removeItem(STORAGE_KEYS.PERMISSION);
        localStorage.setItem(STORAGE_KEYS.LAST_FORM_URL, currentUrl);
      }
      validateFormUrl();
      updateBatchSummary();
    });

    el.permissionCheckbox.addEventListener('change', () => {
      localStorage.setItem(STORAGE_KEYS.PERMISSION, el.permissionCheckbox.checked ? 'true' : 'false');
    });

    el.pasteUrlBtn.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          el.formUrlInput.value = text.trim();
          el.formUrlInput.dispatchEvent(new Event('input'));
          showToast('URL pasted from clipboard', 'info');
        }
      } catch (err) {
        showToast('Unable to read clipboard. Please paste manually.', 'warning');
      }
    });

    el.quickFillMockBtn.addEventListener('click', () => {
      const mockUrl = `${window.location.origin}/mock-form`;
      el.formUrlInput.value = mockUrl;
      el.formUrlInput.dispatchEvent(new Event('input'));
      el.permissionCheckbox.checked = true;
      localStorage.setItem(STORAGE_KEYS.PERMISSION, 'true');
      parseFormUrl();
    });

    el.parseFormBtn.addEventListener('click', parseFormUrl);
    el.retryParseBtn.addEventListener('click', parseFormUrl);

    // Response count stepper & slider
    const clampCount = (val) => {
      const maxAllowed = Math.max(1, Math.min(state.usage.maxPerBatch, state.usage.remaining));
      return Math.min(Math.max(parseInt(val, 10) || 1, 1), maxAllowed);
    };

    el.responseCountInput.addEventListener('input', () => {
      const raw = el.responseCountInput.value;
      if (raw !== '') {
        const val = parseInt(raw, 10);
        const maxAllowed = Math.max(1, Math.min(state.usage.maxPerBatch, state.usage.remaining));
        if (!isNaN(val) && val > maxAllowed) {
          el.responseCountInput.value = maxAllowed;
        }
      }
      const clamped = clampCount(el.responseCountInput.value);
      el.responseCountSlider.value = clamped;
      updateCountChips(clamped);
      updateBatchSummary();
    });

    el.responseCountInput.addEventListener('blur', () => {
      el.responseCountInput.value = clampCount(el.responseCountInput.value);
      updateBatchSummary();
    });

    el.responseCountSlider.addEventListener('input', () => {
      el.responseCountInput.value = el.responseCountSlider.value;
      updateCountChips(parseInt(el.responseCountSlider.value, 10));
      updateBatchSummary();
    });

    el.stepperMinusBtn.addEventListener('click', () => {
      const current = parseInt(el.responseCountInput.value, 10) || 5;
      const next = clampCount(current - 1);
      el.responseCountInput.value = next;
      el.responseCountSlider.value = next;
      updateCountChips(next);
      updateBatchSummary();
    });

    el.stepperPlusBtn.addEventListener('click', () => {
      const current = parseInt(el.responseCountInput.value, 10) || 5;
      const next = clampCount(current + 1);
      el.responseCountInput.value = next;
      el.responseCountSlider.value = next;
      updateCountChips(next);
      updateBatchSummary();
    });

    el.countChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const count = clampCount(chip.dataset.count);
        el.responseCountInput.value = count;
        el.responseCountSlider.value = count;
        updateCountChips(count);
        updateBatchSummary();
      });
    });

    if (el.countPresetBtns) {
      el.countPresetBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          const count = clampCount(btn.dataset.count);
          el.responseCountInput.value = count;
          el.responseCountSlider.value = count;
          updateCountChips(count);
          updateBatchSummary();
        });
      });
    }

    if (el.countPresetsControl) {
      el.countPresetsControl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-count]');
        if (!btn || btn.disabled) return;
        const count = clampCount(btn.dataset.count);
        el.responseCountInput.value = count;
        el.responseCountSlider.value = count;
        updateCountChips(count);
        updateBatchSummary();
      });
    }

    // Persona Context text area
    el.contextInput.addEventListener('input', () => {
      el.charCount.textContent = `${el.contextInput.value.length}/300`;
      updateStepIndicators();
    });

    el.presetChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const text = chip.dataset.preset || chip.dataset.text || chip.textContent.trim();
        el.contextInput.value = text;
        el.contextInput.dispatchEvent(new Event('input'));
      });
    });

    // Accordion toggle
    el.accordionToggleBtn.addEventListener('click', () => {
      const isHidden = el.advancedAccordion.style.display === 'none' || !el.advancedAccordion.style.display;
      el.advancedAccordion.style.display = isHidden ? 'block' : 'none';
      el.accordionToggleBtn.classList.toggle('expanded', isHidden);
    });

    el.accordionToggleBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.accordionToggleBtn.click();
      }
    });

    // Segmented controls: Region
    el.regionFlavorControl.querySelectorAll('.segmented-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        el.regionFlavorControl.querySelectorAll('.segmented-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateBatchSummary();
      });
    });

    // Segmented controls: Hinglish
    el.hinglishControl.querySelectorAll('.segmented-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        el.hinglishControl.querySelectorAll('.segmented-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Chaos slider
    el.chaosSlider.addEventListener('input', () => {
      el.chaosVal.textContent = `${el.chaosSlider.value}%`;
      updateSliderTracks();
    });
  }

  function validateFormUrl() {
    const val = el.formUrlInput.value.trim();
    if (!val) {
      el.urlValidationMsg.textContent = 'Enter a valid Google Forms or forms.gle link';
      el.urlValidationMsg.style.color = '';
      return false;
    }
    const isGoogle = val.includes('docs.google.com/forms') || val.includes('forms.gle');
    const isMock = val.includes('/mock-form') || val.includes('localhost');
    if (!isGoogle && !isMock) {
      el.urlValidationMsg.textContent = 'Expected Google Forms (docs.google.com/forms/...) or forms.gle URL.';
      el.urlValidationMsg.style.color = 'var(--warning)';
      return false;
    }
    el.urlValidationMsg.textContent = 'Valid form link format.';
    el.urlValidationMsg.style.color = 'var(--success)';
    return true;
  }

  function updateCountChips(currentVal) {
    el.countChips.forEach((chip) => {
      chip.classList.toggle('active', parseInt(chip.dataset.count, 10) === currentVal);
    });
    if (el.countPresetBtns) {
      el.countPresetBtns.forEach((btn) => {
        btn.classList.toggle('active', parseInt(btn.dataset.count, 10) === currentVal);
      });
    }
  }

  function updateCountPresetsQuota() {
    const isUnlimited = Boolean(getActiveApiKey());
    const count = parseInt(el.responseCountInput.value, 10) || 5;
    if (el.countPresetBtns) {
      el.countPresetBtns.forEach((btn) => {
        const val = parseInt(btn.dataset.count, 10);
        const exceeds = !isUnlimited && val > state.usage.remaining;
        btn.disabled = exceeds;
        btn.classList.toggle('active', !exceeds && val === count);
      });
    }
  }

  function updateStepIndicators() {
    const isUnlimited = Boolean(getActiveApiKey());
    // Step 1: Target Google Form
    const s1Done = state.parsedQuestions && state.parsedQuestions.length > 0;
    if (el.stepBadge1) {
      el.stepBadge1.classList.toggle('completed', s1Done);
      el.stepBadge1.classList.toggle('active', !s1Done);
      if (el.stepStatus1) {
        el.stepStatus1.textContent = s1Done ? `${state.parsedQuestions.length} extracted` : 'Unparsed';
      }
    }

    // Step 2: Response Count
    const count = parseInt(el.responseCountInput.value, 10) || 0;
    const s2Done = count > 0 && (isUnlimited || count <= state.usage.remaining);
    if (el.stepBadge2) {
      el.stepBadge2.classList.toggle('completed', s2Done);
      el.stepBadge2.classList.toggle('active', s1Done && !s2Done);
    }

    // Step 3: Audience Persona Context
    const s3Done = Boolean(el.contextInput.value.trim().length > 0);
    if (el.stepBadge3) {
      el.stepBadge3.classList.toggle('completed', s3Done);
      el.stepBadge3.classList.toggle('active', s2Done && !s3Done);
    }

    // Step 4: Persona & Archetype Distribution
    const total = Object.values(el.archetypes).reduce((acc, curr) => acc + (parseInt(curr.slider.value, 10) || 0), 0);
    const s4Done = total === 100;
    if (el.stepBadge4) {
      el.stepBadge4.classList.toggle('completed', s4Done);
      el.stepBadge4.classList.toggle('active', s3Done && !s4Done);
    }
  }

  function updatePersonaStackedBar() {
    if (!el.personaStackedBar) return;
    const weights = {
      unaware: parseInt(el.archetypes.unaware.slider.value, 10) || 0,
      casual: parseInt(el.archetypes.casual.slider.value, 10) || 0,
      savvy: parseInt(el.archetypes.savvy.slider.value, 10) || 0,
      victim: parseInt(el.archetypes.pastVictim.slider.value, 10) || 0,
      wildcard: parseInt(el.archetypes.wildcard.slider.value, 10) || 0,
    };
    const total = weights.unaware + weights.casual + weights.savvy + weights.victim + weights.wildcard;

    if (el.personaMixTotal) {
      el.personaMixTotal.textContent = `Total: ${total}%`;
      el.personaMixTotal.style.color = total === 100 ? 'var(--text-muted)' : 'var(--error)';
    }

    const segUnaware = el.personaStackedBar.querySelector('.segment-unaware');
    const segCasual = el.personaStackedBar.querySelector('.segment-casual');
    const segSavvy = el.personaStackedBar.querySelector('.segment-savvy');
    const segVictim = el.personaStackedBar.querySelector('.segment-victim');
    const segWildcard = el.personaStackedBar.querySelector('.segment-wildcard');

    if (segUnaware) { segUnaware.style.width = `${weights.unaware}%`; segUnaware.title = `Unaware: ${weights.unaware}%`; }
    if (segCasual) { segCasual.style.width = `${weights.casual}%`; segCasual.title = `Casual: ${weights.casual}%`; }
    if (segSavvy) { segSavvy.style.width = `${weights.savvy}%`; segSavvy.title = `Savvy: ${weights.savvy}%`; }
    if (segVictim) { segVictim.style.width = `${weights.victim}%`; segVictim.title = `Past Victim: ${weights.victim}%`; }
    if (segWildcard) { segWildcard.style.width = `${weights.wildcard}%`; segWildcard.title = `Wildcard: ${weights.wildcard}%`; }

    if (el.personaMixLegend) {
      el.personaMixLegend.innerHTML = `
        <span class="legend-item"><span class="legend-dot dot-unaware"></span>Unaware ${weights.unaware}%</span>
        <span class="legend-item"><span class="legend-dot dot-casual"></span>Casual ${weights.casual}%</span>
        <span class="legend-item"><span class="legend-dot dot-savvy"></span>Savvy ${weights.savvy}%</span>
        <span class="legend-item"><span class="legend-dot dot-victim"></span>Victim ${weights.victim}%</span>
        <span class="legend-item"><span class="legend-dot dot-wildcard"></span>Wildcard ${weights.wildcard}%</span>
      `;
    }
  }

  function updateSliderTracks() {
    updateArchetypeSliderTracks();
    if (el.responseCountSlider) {
      const min = parseFloat(el.responseCountSlider.min) || 1;
      const max = parseFloat(el.responseCountSlider.max) || 50;
      const val = parseFloat(el.responseCountSlider.value) || 5;
      const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
      el.responseCountSlider.style.background = `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--border) ${pct}%, var(--border) 100%)`;
    }
    if (el.chaosSlider) {
      const val = parseFloat(el.chaosSlider.value) || 0;
      el.chaosSlider.style.background = `linear-gradient(to right, var(--accent) 0%, var(--accent) ${val}%, var(--border) ${val}%, var(--border) 100%)`;
    }
  }

  function updateBatchSummary() {
    const count = parseInt(el.responseCountInput.value, 10) || 5;
    const regionBtn = el.regionFlavorControl.querySelector('.segmented-btn.active');
    const region = regionBtn ? (regionBtn.dataset.val === 'india' ? 'India demographic' : 'Global demographic') : 'India demographic';
    const isDryRun = el.statModeBadge && el.statModeBadge.textContent.includes('DRY');
    const mode = isDryRun ? 'Dry run' : 'Live submit';

    if (el.batchSummaryLine) {
      el.batchSummaryLine.textContent = `${count} responses · ${region} · ${mode}`;
    }

    // Dynamic Context Line in Page Topbar
    const isUnlimited = Boolean(getActiveApiKey());
    if (el.pageDescriptionText && state.currentView === 'new-batch') {
      const title = state.parsedTitle || (state.parsedQuestions.length ? 'Target Form' : 'Mock Google Form');
      const qText = state.parsedQuestions.length ? `${state.parsedQuestions.length} questions` : '6 questions';
      const quotaText = isUnlimited ? 'Unlimited responses (BYO key)' : `${state.usage.remaining} responses left`;
      el.pageDescriptionText.textContent = `${title}, ${qText}, ${quotaText}`;
    }

    // Run Preview Card Summary Rows
    if (el.previewSummaryForm) {
      el.previewSummaryForm.textContent = state.parsedTitle ? `${state.parsedTitle} (${state.parsedQuestions.length} Qs)` : 'No form loaded';
    }
    if (el.previewSummaryCount) {
      el.previewSummaryCount.textContent = `${count} responses`;
    }
    if (el.previewSummaryEta) {
      const eta = (count * 0.25).toFixed(1);
      el.previewSummaryEta.textContent = `~${eta}s (HTTP direct)`;
    }
    if (el.previewSummaryQuota) {
      if (isUnlimited) {
        el.previewSummaryQuota.textContent = 'Unlimited (using your API key)';
      } else {
        const usedAfter = Math.min(state.usage.limit, state.usage.used + count);
        const leftAfter = Math.max(0, state.usage.remaining - count);
        el.previewSummaryQuota.textContent = `${usedAfter} of ${state.usage.limit} used, ${leftAfter} left`;
      }
    }
    if (el.previewSummaryMethod) {
      el.previewSummaryMethod.textContent = 'HTTP Direct (Instant)';
    }

    updatePersonaStackedBar();
    updateStepIndicators();
    updateCountPresetsQuota();
    updateSliderTracks();
  }

  /* ------------------------------------------------------------------ *
   * RUN PREVIEW & SAMPLE RESPONDENT
   * ------------------------------------------------------------------ */
  function setupRunPreviewControls() {
    if (el.previewSampleBtn) {
      el.previewSampleBtn.addEventListener('click', previewSampleRespondent);
    }
  }

  async function previewSampleRespondent() {
    console.log('[DEBUG] previewSampleRespondent called, url=', el.formUrlInput.value, 'parsedQuestions=', state.parsedQuestions.length);
    const formUrl = el.formUrlInput.value.trim();
    if (!formUrl || !state.parsedQuestions.length) {
      console.warn('[DEBUG] previewSampleRespondent aborted: missing url or questions');
      showToast('Please inspect or load a form first before generating a sample.', 'warning');
      return;
    }

    el.previewSampleBtn.disabled = true;
    if (el.sampleSkeleton) el.sampleSkeleton.style.display = 'flex';
    if (el.sampleOutputWrap) el.sampleOutputWrap.style.display = 'none';

    try {
      const regionBtn = el.regionFlavorControl.querySelector('.segmented-btn.active');
      const hinglishBtn = el.hinglishControl.querySelector('.segmented-btn.active');

      console.log('[DEBUG] calling submit-single for sample');
      const res = await fetch(apiUrl('/api/submit-single'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': CLIENT_ID,
          ...(getActiveApiKey() ? { 'X-Groq-Key': getActiveApiKey() } : {}),
        },
        body: JSON.stringify({
          formUrl,
          dryRun: true,
          count: 1,
          cachedQuestions: state.parsedQuestions,
          userContext: el.contextInput.value.trim(),
          regionFlavor: regionBtn ? regionBtn.dataset.val : 'india',
          hinglishLevel: hinglishBtn ? hinglishBtn.dataset.val : 'off',
          ageRange: [parseInt(el.ageMinInput.value, 10) || 18, parseInt(el.ageMaxInput.value, 10) || 45],
          archetypeWeights: getNormalizedArchetypeWeights(),
          chaos: parseInt(el.chaosSlider.value, 10) || 25,
          mockAi: false,
        }),
      });

      console.log('[DEBUG] submit-single response status:', res.status);
      const data = await res.json();
      console.log('[DEBUG] submit-single response data:', data);
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate sample respondent.');
      }

      const resp = data.result || {};
      const persona = resp.persona || {};

      if (el.samplePersonaName) {
        el.samplePersonaName.textContent = `${persona.name || 'Simulated Respondent'} (${persona.age || 29}yo, ${persona.city || 'Tech worker'})`;
      }
      if (el.samplePersonaArchetype) {
        el.samplePersonaArchetype.textContent = persona.archetype || 'Hyper-Vigilant / Tech Savvy';
      }

      if (el.sampleAnswersList) {
        el.sampleAnswersList.innerHTML = '';
        const answers = resp.answers || {};
        state.parsedQuestions.forEach((q) => {
          const item = document.createElement('div');
          item.className = 'sample-qa-item';
          const val = answers[q.title] || answers[q.id] || 'Selected response';
          item.innerHTML = `
            <div class="sample-q">${escapeHtml(q.title)}</div>
            <div class="sample-a">${escapeHtml(typeof val === 'object' ? JSON.stringify(val) : String(val))}</div>
          `;
          el.sampleAnswersList.appendChild(item);
        });
      }

      if (el.sampleOutputWrap) el.sampleOutputWrap.style.display = 'block';
      showToast('Generated sample respondent preview (0 quota used)', 'success');
    } catch (err) {
      console.error('Sample preview failed:', err);
      showToast(err.message || 'Sample preview failed', 'error');
    } finally {
      if (el.sampleSkeleton) el.sampleSkeleton.style.display = 'none';
      el.previewSampleBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ *
   * ARCHETYPE DISTRIBUTION CONTROLS (With Slider Track Fills)
   * ------------------------------------------------------------------ */
  function setupArchetypeControls() {
    Object.values(el.archetypes).forEach((item) => {
      item.slider.addEventListener('input', () => {
        item.val.textContent = `${item.slider.value}%`;
        updateArchetypeSliderTracks();
        validateArchetypeSum();
      });
    });

    el.randomizeMixBtn.addEventListener('click', () => {
      const randArr = [Math.random(), Math.random(), Math.random(), Math.random(), Math.random()];
      const total = randArr.reduce((a, b) => a + b, 0);
      const normalized = randArr.map((v) => Math.round((v / total) * 100));
      const diff = 100 - normalized.reduce((a, b) => a + b, 0);
      normalized[0] += diff;

      const keys = Object.keys(el.archetypes);
      keys.forEach((k, idx) => {
        el.archetypes[k].slider.value = normalized[idx];
        el.archetypes[k].val.textContent = `${normalized[idx]}%`;
      });
      updateArchetypeSliderTracks();
      validateArchetypeSum();
    });

    updateArchetypeSliderTracks();
    validateArchetypeSum();
  }

  function updateArchetypeSliderTracks() {
    Object.values(el.archetypes).forEach(({ slider }) => {
      const min = parseFloat(slider.min) || 0;
      const max = parseFloat(slider.max) || 100;
      const val = parseFloat(slider.value) || 0;
      const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
      slider.style.background = `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--border) ${pct}%, var(--border) 100%)`;
    });
  }

  function validateArchetypeSum() {
    const sum = Object.values(el.archetypes).reduce((acc, curr) => acc + (parseInt(curr.slider.value, 10) || 0), 0);
    el.archetypeTotalVal.textContent = `${sum}%`;
    const isValid = sum === 100;
    el.archetypeTotalLine.classList.toggle('invalid', !isValid);
    return isValid;
  }

  function getNormalizedArchetypeWeights() {
    const weights = {
      unaware: parseInt(el.archetypes.unaware.slider.value, 10) || 0,
      casual: parseInt(el.archetypes.casual.slider.value, 10) || 0,
      savvy: parseInt(el.archetypes.savvy.slider.value, 10) || 0,
      past_victim: parseInt(el.archetypes.pastVictim.slider.value, 10) || 0,
      wildcard: parseInt(el.archetypes.wildcard.slider.value, 10) || 0,
    };
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    if (total === 100) return weights;

    // Normalize proportionally
    const normalized = {};
    for (const [k, v] of Object.entries(weights)) {
      normalized[k] = Math.max(1, Math.round((v / total) * 100));
    }
    return normalized;
  }

  /* ------------------------------------------------------------------ *
   * PARSE FORM QUESTIONS
   * ------------------------------------------------------------------ */
  const TYPE_ICONS = {
    text: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="7" x2="20" y2="7"/><line x1="12" y1="7" x2="12" y2="17"/></svg>`,
    paragraph: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="14" y2="12"/><line x1="4" y1="18" x2="18" y2="18"/></svg>`,
    choice: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>`,
    checkbox: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><polyline points="9 11 12 14 22 4"/></svg>`,
    dropdown: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>`,
    scale: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="2" y1="12" x2="22" y2="12"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/></svg>`,
  };

  async function parseFormUrl() {
    const formUrl = el.formUrlInput.value.trim();
    if (!formUrl) {
      showToast('Please enter a Google Form URL first.', 'warning');
      el.formUrlInput.focus();
      return;
    }

    el.parseFormBtn.disabled = true;
    el.parseStatusText.style.display = 'block';
    el.parseStatusText.textContent = 'Inspecting form questions...';
    el.previewQuestionsList.innerHTML = '';
    el.previewQuestionCountBadge.textContent = 'Parsing...';
    el.parseErrorWrap.style.display = 'none';

    try {
      let data;
      try {
        const res = await fetch(apiUrl('/api/parse-form'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Client-Id': CLIENT_ID,
            ...(getActiveApiKey() ? { 'X-Groq-Key': getActiveApiKey() } : {}),
          },
          body: JSON.stringify({ formUrl }),
        });
        if (res.ok) {
          data = await res.json();
        }
      } catch (_) {
        // Fallback for offline mock forms
      }

      const isMock = formUrl.includes('mock-form') || formUrl.includes('localhost');
      if (!data || !data.success) {
        if (isMock) {
          data = {
            success: true,
            formTitle: 'Developer Experience & Workflow Survey',
            hasIdentityFields: { name: true, email: true, phone: false, age: false, city: false },
            questions: [
              { id: 'fullName', title: 'Full Name', type: 'text', required: true, options: [] },
              { id: 'email', title: 'Work Email Address', type: 'text', required: true, options: [] },
              { id: 'q3', title: 'What is your primary programming language?', type: 'choice', required: true, options: ['JavaScript / TypeScript', 'Python', 'Go', 'Rust'] },
              { id: 'q4', title: 'Which developer tools do you use regularly? (Select all that apply)', type: 'checkbox', required: false, options: ['VS Code / Cursor', 'Docker', 'GitHub Actions', 'Playwright / Puppeteer'] },
              { id: 'bottleneck', title: 'What is the biggest bottleneck in your daily engineering workflow?', type: 'paragraph', required: true, options: [] },
              { id: 'satisfaction', title: 'Overall engineering tool satisfaction', type: 'scale', required: false, options: ['1', '2', '3', '4', '5'] },
            ],
          };
        } else {
          throw new Error(data?.error || 'Failed to extract form questions.');
        }
      }

      state.parsedQuestions = data.questions || [];
      state.hasIdentityFields = data.hasIdentityFields || { name: false, email: false, phone: false, age: false, city: false };
      state.parsedFormUrl = formUrl;
      state.parsedTitle = data.formTitle || 'Google Form Survey';

      renderFormPreview(state.parsedQuestions, state.parsedTitle);
      showToast(`Extracted ${state.parsedQuestions.length} questions successfully`, 'success');
      el.parseStatusText.textContent = `Extracted ${state.parsedQuestions.length} questions.`;
      updateBatchSummary();
    } catch (err) {
      console.error('Parse error:', err);
      el.parseErrorWrap.style.display = 'block';
      el.parseErrorMessage.textContent = err.message || 'Extraction failed.';
      showToast(err.message || 'Could not parse form', 'error');
    } finally {
      el.parseFormBtn.disabled = false;
    }
  }

  function renderFormPreview(questions, formTitle) {
    el.previewHeaderTitle.textContent = formTitle || 'Extracted Questions';
    el.previewQuestionCountBadge.textContent = `${questions.length} Questions`;
    el.previewQuestionsList.innerHTML = '';

    questions.forEach((q, idx) => {
      const typeNormalized = (q.type || 'text').toLowerCase();
      const typeKey = typeNormalized.includes('radio') || typeNormalized.includes('choice') ? 'choice'
        : typeNormalized.includes('check') ? 'checkbox'
        : typeNormalized.includes('drop') ? 'dropdown'
        : typeNormalized.includes('scale') ? 'scale'
        : typeNormalized.includes('area') || typeNormalized.includes('paragraph') ? 'paragraph'
        : 'text';

      const iconSvg = TYPE_ICONS[typeKey] || TYPE_ICONS.text;
      const optionsCount = Array.isArray(q.options) && q.options.length ? `${q.options.length} options` : '';

      const item = document.createElement('div');
      item.className = 'preview-item';
      item.innerHTML = `
        <div class="preview-item-top">
          <div class="preview-item-title">
            ${idx + 1}. ${escapeHtml(q.title)} ${q.required ? '<span style="color: var(--error);">*</span>' : ''}
          </div>
          <div class="preview-item-badges">
            <span class="preview-type-badge type-${typeKey}">
              ${iconSvg}
              <span>${typeKey}</span>
            </span>
            ${optionsCount ? `<span class="preview-options-badge">${optionsCount}</span>` : ''}
          </div>
        </div>
        ${Array.isArray(q.options) && q.options.length ? `
          <div class="preview-options-drawer">
            ${q.options.map(opt => `
              <div class="preview-option-row">
                <span class="preview-option-bullet"></span>
                <span>${escapeHtml(opt)}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      `;

      item.addEventListener('click', (e) => {
        item.classList.toggle('expanded');
      });

      el.previewQuestionsList.appendChild(item);
    });

    el.formPreviewWrap.style.display = 'block';
  }

  /* ------------------------------------------------------------------ *
   * BATCH EXECUTION LIFECYCLE
   * ------------------------------------------------------------------ */
  function setupLiveRunControls() {
    el.startBatchBtn.addEventListener('click', () => initiateBatch(false));
    el.dryRunPreviewBtn.addEventListener('click', () => initiateBatch(true));

    el.pauseBatchBtn.addEventListener('click', togglePauseBatch);
    el.stopBatchBtn.addEventListener('click', abortActiveBatch);

    // Live Run Tab Switching
    el.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchLiveTab(btn.dataset.tab));
    });

    // Console Log Toolbar
    el.terminalFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        el.terminalFilterBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.logFilter = btn.dataset.filter;
        filterLogLines();
      });
    });

    if (el.logSearchInput) {
      el.logSearchInput.addEventListener('input', (e) => {
        state.logSearch = e.target.value.toLowerCase();
        filterLogLines();
      });
    }

    // Copy Batch ID Button
    if (el.batchIdCopyBtn) {
      el.batchIdCopyBtn.addEventListener('click', () => {
        const id = state.activeBatch?.batchId || state.activeBatch?.id;
        if (id) {
          navigator.clipboard.writeText(id);
          el.batchIdCopyBtn.classList.add('copied');
          setTimeout(() => el.batchIdCopyBtn.classList.remove('copied'), 1500);
          showToast(`Copied Batch ID: ${id.slice(0, 12)}...`, 'info');
        }
      });
    }

    // Live Completed Actions
    if (el.downloadResultsBtn) {
      el.downloadResultsBtn.addEventListener('click', exportBatchCsv);
    }

    if (el.runAgainBtn) {
      el.runAgainBtn.addEventListener('click', () => {
        switchView('new-batch');
      });
    }

    // Terminal Filter Select dropdown
    if (el.logFilterSelect) {
      el.logFilterSelect.addEventListener('change', (e) => {
        state.logFilter = e.target.value;
        filterLogLines();
      });
    }

    if (el.downloadLogBtn) {
      el.downloadLogBtn.addEventListener('click', () => {
        const text = Array.from(el.terminalBody.querySelectorAll('.log-line'))
          .map((el) => el.textContent)
          .join('\n');
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const bId = (state.activeBatch?.id || 'live').slice(0, 8);
        a.download = `FormAuto-logs-${bId}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('Logs downloaded', 'info');
      });
    }

    const clearBtn = el.clearLogsBtn || el.clearLogBtn || document.getElementById('clearLogBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        el.terminalBody.innerHTML = '';
        showToast('Terminal cleared', 'info');
      });
    }
  }

  function switchLiveTab(tabId) {
    el.tabBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tabId));
    el.tabPanes.forEach((pane) => pane.classList.toggle('active', pane.id === tabId));
  }

  async function initiateBatch(dryRun) {
    const formUrl = el.formUrlInput.value.trim();
    if (!formUrl || !validateFormUrl()) {
      showToast('Please enter a valid Google Form URL.', 'warning');
      el.formUrlInput.focus();
      return;
    }

    // Check permission checkbox
    if (!el.permissionCheckbox.checked) {
      showToast('Please confirm ownership or permission by checking the required checkbox.', 'warning');
      el.permissionCheckbox.focus();
      return;
    }

    // Check Groq Key configuration (if not dryRun and not mock)
    const apiKey = getActiveApiKey();
    if (!dryRun && !apiKey) {
      // Check if server has env key configured via health
      try {
        const hRes = await fetch(apiUrl('/api/health'));
        const hData = await hRes.json();
        if (!hData.groqConfigured) {
          el.missingKeyNotice.style.display = 'block';
          showToast('Groq API Key is required. Please set it in Settings.', 'error');
          return;
        }
      } catch (_) {}
    }
    el.missingKeyNotice.style.display = 'none';

    // Check remaining quota for live run (applies only to default server key)
    const count = parseInt(el.responseCountInput.value, 10) || 5;
    const isUnlimited = Boolean(apiKey);
    if (!dryRun && !isUnlimited && count > state.usage.remaining) {
      showToast(`Cannot start batch of ${count}: only ${state.usage.remaining} responses remaining in server quota. Add your Groq API key in Settings for unlimited responses.`, 'error');
      return;
    }

    executeBatchStart(dryRun);
  }

  async function runClientOrchestratedBatch(dryRun, payload) {
    const batchId = 'batch-' + (crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2));
    showToast(`Batch #${batchId.slice(0, 8)} started (${dryRun ? 'Dry Run' : 'Live'})`, 'success');

    state.activeBatch = {
      batchId,
      id: batchId,
      formUrl: payload.formUrl,
      formTitle: state.parsedTitle || 'Google Form Survey',
      total: payload.count,
      completed: 0,
      failed: 0,
      status: 'running',
      paused: false,
      dryRun,
      startTime: Date.now(),
      logs: [],
      results: [],
      options: payload,
    };

    // Show live run view
    switchView('live-run');
    el.liveActiveDot.style.display = 'inline-block';
    el.statModeBadge.textContent = dryRun ? 'DRY RUN' : 'LIVE';
    el.statModeBadge.className = dryRun ? 'badge badge-browser' : 'badge badge-http';

    el.liveRunFormTitle.textContent = state.activeBatch.formTitle;
    el.liveRunBatchId.textContent = `Batch ID: ${batchId.slice(0, 13)}...`;

    el.pauseBatchBtn.disabled = false;
    el.stopBatchBtn.disabled = false;
    el.pauseBtnLabel.textContent = 'Pause';

    resetLiveRunStats();
    renderTableHeader();
    startLiveTimer();

    (async () => {
      for (let i = 0; i < payload.count; i++) {
        if (!state.activeBatch || state.activeBatch.status === 'stopped' || state.activeBatch.aborted) break;

        while (state.activeBatch && (state.activeBatch.paused || state.activeBatch.status === 'paused')) {
          await new Promise((r) => setTimeout(r, 200));
          if (!state.activeBatch || state.activeBatch.status === 'stopped' || state.activeBatch.aborted) break;
        }
        if (!state.activeBatch || state.activeBatch.status === 'stopped' || state.activeBatch.aborted) break;

        try {
          const stepRes = await fetch(apiUrl('/api/submit-single'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Client-Id': CLIENT_ID,
              ...(getActiveApiKey() ? { 'X-Groq-Key': getActiveApiKey() } : {}),
            },
            body: JSON.stringify({
              ...payload,
              iterationIndex: i,
              total: payload.count,
            }),
          });

          if (stepRes.status === 429) {
            const qData = await stepRes.json();
            showToast(`Quota exceeded: ${qData.message}`, 'error');
            break;
          }

          const data = await stepRes.json();
          if (data && data.logs) {
            data.logs.forEach((log) => {
              state.activeBatch.logs.push(log);
              appendTerminalLogLine(log);
            });
          }

          if (data && data.success && data.result) {
            state.activeBatch.results.push(data.result);
            appendResponseRow(data.result);
            if (data.result.success) {
              state.activeBatch.completed++;
            } else {
              state.activeBatch.failed++;
            }
          } else {
            state.activeBatch.failed++;
          }

          updateProgressStats();
          updateStatusIndicator();
          renderDistributionStats();

          if (data && data.usage) {
            state.usage = data.usage;
            renderUsageMeters();
          }
        } catch (err) {
          if (state.activeBatch) {
            state.activeBatch.failed++;
            updateProgressStats();
          }
        }

        if (state.activeBatch && i < payload.count - 1 && state.activeBatch.status === 'running') {
          const delay = dryRun ? 150 : Math.floor(Math.random() * (payload.maxDelayMs - payload.minDelayMs) + payload.minDelayMs);
          await new Promise((r) => setTimeout(r, Math.min(delay, 2000)));
        }
      }

      if (state.activeBatch && state.activeBatch.status !== 'stopped') {
        state.activeBatch.status = 'completed';
        finishBatch('completed');
      }
    })();
  }

  async function executeBatchStart(dryRun) {
    const formUrl = el.formUrlInput.value.trim();
    const count = parseInt(el.responseCountInput.value, 10) || 5;
    const regionBtn = el.regionFlavorControl.querySelector('.segmented-btn.active');
    const hinglishBtn = el.hinglishControl.querySelector('.segmented-btn.active');

    const ageMin = parseInt(el.ageMinInput?.value, 10) || 18;
    const ageMax = parseInt(el.ageMaxInput?.value, 10) || 45;
    const dMin = parseInt(el.delayMinInput?.value, 10) || 3;
    const dMax = parseInt(el.delayMaxInput?.value, 10) || 7;

    const payload = {
      formUrl,
      count: dryRun ? Math.min(count, 10) : count,
      userContext: el.contextInput.value.trim(),
      dryRun,
      mockAi: Boolean(state.settings.mockMode),
      model: el.settingsDefaultModel ? el.settingsDefaultModel.value : (state.settings.defaultModel || 'openai/gpt-oss-20b'),
      regionFlavor: regionBtn ? regionBtn.dataset.val : 'india',
      hinglishLevel: hinglishBtn ? hinglishBtn.dataset.val : 'off',
      ageRange: [Math.min(ageMin, ageMax), Math.max(ageMin, ageMax)],
      minDelayMs: Math.min(dMin, dMax) * 1000,
      maxDelayMs: Math.max(dMin, dMax) * 1000,
      archetypeWeights: getNormalizedArchetypeWeights(),
      chaos: parseInt(el.chaosSlider.value, 10) || 25,
      cachedQuestions: state.parsedQuestions.length > 0 && state.parsedFormUrl === formUrl ? state.parsedQuestions : null,
    };

    el.startBatchBtn.disabled = true;
    el.dryRunPreviewBtn.disabled = true;

    if (state.isServerless) {
      await runClientOrchestratedBatch(dryRun, payload);
      el.startBatchBtn.disabled = false;
      el.dryRunPreviewBtn.disabled = false;
      return;
    }

    try {
      console.log('[DEBUG client] Calling /api/start-batch with payload:', JSON.stringify(payload));
      const res = await fetch(apiUrl('/api/start-batch'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': CLIENT_ID,
          ...(getActiveApiKey() ? { 'X-Groq-Key': getActiveApiKey() } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      console.log('[DEBUG client] /api/start-batch response:', res.status, data);
      if (!res.ok || !data.success) {
        if (res.status === 429) {
          showToast(`Quota exceeded! Used: ${data.used}/${data.limit}. Remaining: ${data.remaining}.`, 'error');
          await fetchUsage();
          return;
        }
        if (data.error === 'no_api_key') {
          el.missingKeyNotice.style.display = 'block';
          showToast(data.message || 'Groq API Key is required.', 'error');
          return;
        }
        throw new Error(data.message || data.error || 'Failed to start batch.');
      }

      const batchId = data.batchId;
      showToast(`Batch #${batchId.slice(0, 8)} started (${dryRun ? 'Dry Run' : 'Live'})`, 'success');

      state.activeBatch = {
        batchId,
        id: batchId,
        formUrl,
        formTitle: state.parsedTitle || 'Google Form Survey',
        total: payload.count,
        completed: 0,
        failed: 0,
        status: 'running',
        paused: false,
        dryRun,
        startTime: Date.now(),
        logs: [],
        results: [],
        options: payload,
      };

      // Show live run view
      switchView('live-run');
      el.liveActiveDot.style.display = 'inline-block';
      el.statModeBadge.textContent = dryRun ? 'DRY RUN' : 'LIVE';
      el.statModeBadge.className = dryRun ? 'badge badge-browser' : 'badge badge-http';

      el.liveRunFormTitle.textContent = state.activeBatch.formTitle;
      el.liveRunBatchId.textContent = `Batch ID: ${batchId.slice(0, 13)}...`;

      // Enable pause & stop buttons
      el.pauseBatchBtn.disabled = false;
      el.stopBatchBtn.disabled = false;
      el.pauseBtnLabel.textContent = 'Pause';

      resetLiveRunStats();
      renderTableHeader();
      startLiveTimer();
      connectSseStream(batchId);
    } catch (err) {
      console.error('Batch start error:', err);
      showToast(err.message || 'Error starting batch', 'error');
    } finally {
      el.startBatchBtn.disabled = false;
      el.dryRunPreviewBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ *
   * SSE REAL-TIME CONNECTION
   * ------------------------------------------------------------------ */
  function formatLocalTime(isoOrTimestamp) {
    if (!isoOrTimestamp) return '--:--';
    try {
      const d = new Date(isoOrTimestamp);
      if (isNaN(d.getTime())) return String(isoOrTimestamp);
      return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (_) {
      return String(isoOrTimestamp);
    }
  }

  function formatLocalDate(isoOrTimestamp) {
    if (!isoOrTimestamp) return '--';
    try {
      const d = new Date(isoOrTimestamp);
      if (isNaN(d.getTime())) return String(isoOrTimestamp);
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + formatLocalTime(d);
    } catch (_) {
      return String(isoOrTimestamp);
    }
  }

  function deriveBatchCounters(batch) {
    if (!batch) return;
    let completed = 0;
    let failed = 0;
    const records = batch.records || batch.results || [];
    for (const r of records) {
      if (!r) continue;
      if (r.status === 'done' || (r.success === true && r.status !== 'failed')) completed++;
      else if (r.status === 'failed' || r.success === false) failed++;
    }
    batch.completed = completed;
    batch.failed = failed;
    batch.processed = Math.min(completed + failed, batch.total);
    batch.remaining = Math.max(0, batch.total - batch.processed);
    if (batch.processed >= batch.total && batch.status === 'running') {
      batch.status = 'completed';
    }
  }

  function connectSseStream(batchId) {
    if (state.sseSource) {
      state.sseSource.close();
      state.sseSource = null;
    }

    state.lastAppliedSeq = 0;
    const streamUrl = apiUrl(`/api/stream-progress/${batchId}`);
    const sse = new EventSource(streamUrl);
    state.sseSource = sse;

    // Immediately hide reconnecting banner on open
    sse.onopen = () => {
      if (state.bannerGraceTimer) {
        clearTimeout(state.bannerGraceTimer);
        state.bannerGraceTimer = null;
      }
      el.reconnectingBanner.classList.remove('visible');
    };

    sse.addEventListener('init', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (state.activeBatch) {
          if (data.seq) state.lastAppliedSeq = data.seq;
          if (data.records && Array.isArray(data.records)) {
            state.activeBatch.records = data.records;
          } else if (data.results) {
            state.activeBatch.records = data.results;
          }
          state.activeBatch.results = (state.activeBatch.records || []).filter((r) => r && (r.status === 'done' || r.status === 'failed'));
          deriveBatchCounters(state.activeBatch);

          state.activeBatch.status = data.status || 'running';
          state.activeBatch.paused = Boolean(data.paused);
          state.activeBatch.logs = data.logs || [];
          if (data.createdAt) {
            state.activeBatch.createdAt = data.createdAt;
            if (el.liveStartTime) el.liveStartTime.textContent = 'Started: ' + formatLocalTime(data.createdAt);
          }

          updateProgressStats();
          renderResponsesTable();
          renderTerminalLogs();
          updateStatusIndicator();
        }
      } catch (err) {}
    });

    sse.addEventListener('progress', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (state.activeBatch) {
          if (data.seq && data.seq <= state.lastAppliedSeq) {
            return; // Deduplicate already-applied sequence
          }
          if (data.seq) state.lastAppliedSeq = data.seq;

          if (data.records && Array.isArray(data.records)) {
            state.activeBatch.records = data.records;
          } else if (data.currentResult && typeof data.currentResult.index === 'number') {
            if (!state.activeBatch.records) {
              state.activeBatch.records = Array.from({ length: state.activeBatch.total });
            }
            state.activeBatch.records[data.currentResult.index] = data.currentResult;
          }

          state.activeBatch.results = (state.activeBatch.records || []).filter((r) => r && (r.status === 'done' || r.status === 'failed'));
          deriveBatchCounters(state.activeBatch);

          if (data.status) state.activeBatch.status = data.status;
          state.activeBatch.paused = Boolean(data.paused);

          if (data.currentResult) {
            upsertResponseRow(data.currentResult);
            renderDistributionStats();
          }

          updateProgressStats();
          updateStatusIndicator();

          // Refresh usage meter on success
          if (!state.activeBatch.dryRun && data.currentResult?.status === 'done') {
            fetchUsage();
          }
        }
      } catch (err) {}
    });

    sse.addEventListener('log', (e) => {
      try {
        const logEntry = JSON.parse(e.data);
        if (state.activeBatch) {
          state.activeBatch.logs.push(logEntry);
          appendTerminalLogLine(logEntry);
        }
      } catch (err) {}
    });

    sse.addEventListener('paused', () => {
      if (state.activeBatch) {
        state.activeBatch.status = 'paused';
        state.activeBatch.paused = true;
        updateStatusIndicator();
      }
    });

    sse.addEventListener('resumed', () => {
      if (state.activeBatch) {
        state.activeBatch.status = 'running';
        state.activeBatch.paused = false;
        updateStatusIndicator();
      }
    });

    sse.addEventListener('stopped', () => {
      if (state.activeBatch) {
        state.activeBatch.status = 'stopped';
        finishBatch('stopped');
      }
    });

    sse.addEventListener('complete', () => {
      if (state.activeBatch) {
        state.activeBatch.status = 'completed';
        finishBatch('completed');
      }
    });

    sse.onerror = () => {
      // Only show banner after 5 seconds of sustained disconnect
      if (!state.bannerGraceTimer) {
        state.bannerGraceTimer = setTimeout(() => {
          if (state.activeBatch && (state.activeBatch.status === 'running' || state.activeBatch.status === 'paused')) {
            el.reconnectingBanner.classList.add('visible');
          }
        }, 5000);
      }

      sse.close();
      scheduleSseReconnect(batchId);
    };
  }

  function scheduleSseReconnect(batchId) {
    if (state.reconnectTimer) clearTimeout(state.reconnectTimer);
    state.reconnectTimer = setTimeout(async () => {
      if (state.activeBatch && (state.activeBatch.status === 'running' || state.activeBatch.status === 'paused')) {
        // Resync status from snapshot endpoint on reconnect
        try {
          const res = await fetch(apiUrl(`/api/batch-status/${batchId}`));
          if (res.ok) {
            const snap = await res.json();
            if (snap && state.activeBatch) {
              if (snap.seq) state.lastAppliedSeq = snap.seq;
              if (snap.records) state.activeBatch.records = snap.records;
              else if (snap.results) state.activeBatch.records = snap.results;
              state.activeBatch.results = (state.activeBatch.records || []).filter((r) => r && (r.status === 'done' || r.status === 'failed'));
              deriveBatchCounters(state.activeBatch);
              state.activeBatch.status = snap.status;
              state.activeBatch.paused = snap.paused;
              if (snap.logs) state.activeBatch.logs = snap.logs;
              updateProgressStats();
              renderResponsesTable();
              renderTerminalLogs();
              updateStatusIndicator();
            }
          }
        } catch (_) {}

        connectSseStream(batchId);
      }
    }, 2000);
  }

  function finishBatch(finalStatus) {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    if (state.sseSource) {
      state.sseSource.close();
      state.sseSource = null;
    }
    if (state.bannerGraceTimer) {
      clearTimeout(state.bannerGraceTimer);
      state.bannerGraceTimer = null;
    }

    el.liveActiveDot.style.display = 'none';
    el.reconnectingBanner.classList.remove('visible');

    if (state.activeBatch) {
      state.activeBatch.status = finalStatus;
      deriveBatchCounters(state.activeBatch);
    }

    updateStatusIndicator();
    updateProgressStats();
    saveBatchToHistory(state.activeBatch);
    fetchUsage();

    const title = finalStatus === 'completed' ? 'Batch Completed!' : 'Batch Stopped';
    const comp = state.activeBatch ? state.activeBatch.completed : 0;
    const tot = state.activeBatch ? state.activeBatch.total : 0;
    showToast(`${title} (${comp}/${tot} submitted)`, finalStatus === 'completed' ? 'success' : 'warning');
  }

  /* ------------------------------------------------------------------ *
   * PAUSE & STOP ACTIONS
   * ------------------------------------------------------------------ */
  async function togglePauseBatch() {
    if (!state.activeBatch) return;
    const isPaused = state.activeBatch.paused;
    state.activeBatch.paused = !isPaused;
    state.activeBatch.status = state.activeBatch.paused ? 'paused' : 'running';
    updateStatusIndicator();
    showToast(state.activeBatch.paused ? 'Batch paused' : 'Batch resumed', 'info');

    if (!state.isServerless) {
      const batchId = state.activeBatch.batchId || state.activeBatch.id;
      const endpoint = isPaused ? apiUrl(`/api/resume-batch/${batchId}`) : apiUrl(`/api/pause-batch/${batchId}`);
      try {
        await fetch(endpoint, {
          method: 'POST',
          headers: { 'X-Client-Id': CLIENT_ID },
        });
      } catch (_) {}
    }
  }

  async function abortActiveBatch() {
    if (!state.activeBatch) return;
    const batchId = state.activeBatch.batchId || state.activeBatch.id;

    openConfirmModal('Stop Batch?', 'Are you sure you want to stop the active batch? Remaining submissions will be aborted.', async () => {
      state.activeBatch.status = 'stopped';
      state.activeBatch.aborted = true;
      finishBatch('stopped');

      if (!state.isServerless) {
        try {
          await fetch(apiUrl(`/api/batch-stop/${batchId}`), {
            method: 'POST',
            headers: { 'X-Client-Id': CLIENT_ID },
          });
        } catch (_) {}
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * STATS, PROGRESS & TIMER
   * ------------------------------------------------------------------ */
  function resetLiveRunStats() {
    const tot = state.activeBatch?.total || 0;
    el.statProgressVal.textContent = `0 of ${tot}`;
    if (el.statProgressSubtext) el.statProgressSubtext.textContent = '0 succeeded, 0 failed';
    el.statElapsedVal.textContent = '00:00';
    el.statEtaVal.textContent = '--:--';
    el.statFailuresVal.textContent = '0';
    el.statFailuresVal.classList.remove('has-failures');
    el.liveProgressBar.style.width = '0%';
    if (el.statProgressPct) el.statProgressPct.textContent = '0%';
    if (el.circularProgressRing) el.circularProgressRing.style.strokeDashoffset = '213.6';
    if (el.metricCompletedCount) el.metricCompletedCount.textContent = '0';
    if (el.metricFailedCount) {
      el.metricFailedCount.textContent = '0';
      el.metricCardFailed?.classList.remove('has-failures');
    }
    if (el.metricRemainingCount) el.metricRemainingCount.textContent = String(tot);
    el.liveStatusLabel.textContent = 'Running';
    el.liveStatusDot.className = 'status-dot blue pulsing';
    el.responsesTableBody.innerHTML = '';
    el.responsesTabCount.textContent = '0';
    el.terminalBody.innerHTML = '';
  }

  function startLiveTimer() {
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
      if (!state.activeBatch || state.activeBatch.status !== 'running') return;
      const elapsedSec = Math.floor((Date.now() - state.activeBatch.startTime) / 1000);
      el.statElapsedVal.textContent = formatTime(elapsedSec);

      // ETA estimation
      const { completed = 0, failed = 0, total = 0 } = state.activeBatch;
      const processed = completed + failed;
      const remaining = Math.max(0, total - processed);

      if (remaining === 0) {
        if (el.statEtaVal) el.statEtaVal.textContent = 'Done';
      } else if (processed > 0) {
        const avgSec = elapsedSec / processed;
        const etaSec = Math.round(avgSec * remaining);
        if (el.statEtaVal) el.statEtaVal.textContent = formatTime(etaSec);
      }
    }, 1000);
  }

  function updateProgressStats() {
    if (!state.activeBatch) return;
    const { completed = 0, failed = 0, total = 0, status } = state.activeBatch;
    const processed = Math.min(completed + failed, total);
    const remaining = Math.max(0, total - processed);

    if (el.statProgressVal) el.statProgressVal.textContent = `${processed} of ${total}`;
    if (el.statProgressSubtext) el.statProgressSubtext.textContent = `${completed} succeeded, ${failed} failed`;

    if (el.statFailuresVal) {
      el.statFailuresVal.textContent = String(failed);
      if (failed > 0) el.statFailuresVal.classList.add('has-failures');
      else el.statFailuresVal.classList.remove('has-failures');
    }

    const pct = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
    if (el.liveProgressBar) el.liveProgressBar.style.width = `${pct}%`;
    if (el.statProgressPct) el.statProgressPct.textContent = `${pct}%`;
    if (el.circularProgressRing) {
      const circumference = 213.6;
      const offset = circumference - (pct / 100) * circumference;
      el.circularProgressRing.style.strokeDashoffset = String(offset);
    }
    if (el.metricCompletedCount) el.metricCompletedCount.textContent = String(completed);
    if (el.metricFailedCount) {
      el.metricFailedCount.textContent = String(failed);
      if (failed > 0) el.metricCardFailed?.classList.add('has-failures');
      else el.metricCardFailed?.classList.remove('has-failures');
    }
    if (el.metricRemainingCount) el.metricRemainingCount.textContent = String(remaining);
    if (el.responsesTabCount) el.responsesTabCount.textContent = String(processed);

    if (status === 'completed' || remaining === 0) {
      if (el.statEtaVal) el.statEtaVal.textContent = status === 'completed' ? 'Done' : '00:00';
    }
  }

  function updateStatusIndicator() {
    if (!state.activeBatch) return;
    const { status, paused } = state.activeBatch;

    const isFinished = status === 'completed' || status === 'stopped' || status === 'error' || status === 'failed';

    if (isFinished) {
      if (el.liveCompletedActions) el.liveCompletedActions.style.display = 'flex';
      if (el.stopBatchBtn) el.stopBatchBtn.style.display = 'none';
      if (el.pauseBatchBtn) el.pauseBatchBtn.style.display = 'none';
      if (el.statModeBadge) el.statModeBadge.style.display = 'none';
      if (el.statEtaVal) el.statEtaVal.textContent = status === 'completed' ? 'Done' : '00:00';
    } else {
      if (el.liveCompletedActions) el.liveCompletedActions.style.display = 'none';
      if (el.stopBatchBtn) el.stopBatchBtn.style.display = 'inline-flex';
      if (el.pauseBatchBtn) el.pauseBatchBtn.style.display = 'inline-flex';
      if (el.statModeBadge) el.statModeBadge.style.display = 'inline-block';
    }

    if (paused || status === 'paused') {
      el.liveStatusDot.className = 'status-dot amber';
      el.liveStatusLabel.textContent = 'Paused';
      el.pauseBtnLabel.textContent = 'Resume';
    } else if (status === 'running') {
      el.liveStatusDot.className = 'status-dot blue pulsing';
      el.liveStatusLabel.textContent = 'Running';
      el.pauseBtnLabel.textContent = 'Pause';
      el.pauseBatchBtn.disabled = false;
      el.stopBatchBtn.disabled = false;
    } else if (status === 'completed') {
      el.liveStatusDot.className = 'status-dot green';
      el.liveStatusLabel.textContent = 'Completed';
    } else if (status === 'stopped') {
      el.liveStatusDot.className = 'status-dot gray';
      el.liveStatusLabel.textContent = 'Stopped';
    } else if (status === 'failed' || status === 'error') {
      el.liveStatusDot.className = 'status-dot red';
      el.liveStatusLabel.textContent = 'Failed';
    }
  }

  /* ------------------------------------------------------------------ *
   * RESPONSES TABLE & ROW INSPECTOR
   * ------------------------------------------------------------------ */
  function renderTableHeader() {
    const hasName = state.hasIdentityFields?.name;
    const hasEmail = state.hasIdentityFields?.email;

    let headersHtml = '<tr style="height: 36px;">';
    headersHtml += '<th class="sticky-col" style="width: 48px;">#</th>';

    if (hasName) headersHtml += '<th>Name</th>';
    if (hasEmail) headersHtml += '<th>Email</th>';
    if (!hasName && !hasEmail) headersHtml += '<th>Respondent</th>';

    headersHtml += '<th>Persona</th>';
    headersHtml += '<th>Archetype</th>';
    headersHtml += '<th>Method</th>';
    headersHtml += '<th>Status</th>';
    headersHtml += '<th style="text-align: right;">Time</th>';
    headersHtml += '</tr>';

    el.responsesTableHead.innerHTML = headersHtml;
  }

  function exportSingleBatchCsv(batch) {
    if (!batch) return;
    const records = batch.records || batch.results || [];
    let questions = batch.questions || state.parsedQuestions || [];
    if (questions.length === 0 && records.length > 0 && records[0].answers) {
      questions = records[0].answers.map((a, i) => ({
        id: a.questionId,
        title: a.questionText || `Question ${i + 1}`,
      }));
    }
    const questionTitles = questions.map((q) => q.title || `Question ${(q.index || 0) + 1}`);

    const headers = ['#', 'Respondent Name', 'Email', 'Persona', 'Archetype', 'Method', 'Status', 'Duration (s)', ...questionTitles, 'Outcome'];
    const rows = [headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(',')];

    records.forEach((r, idx) => {
      if (!r) return;
      const rowAnswers = questions.map((q) => {
        const found = (r.answers || []).find((a) => a.questionId === q.id || a.questionText === q.title);
        const val = found ? (Array.isArray(found.answer) ? found.answer.join('; ') : String(found.answer ?? '')) : '';
        return `"${val.replace(/"/g, '""')}"`;
      });

      const outcome = r.status === 'done' ? (r.confirmationText || 'Recorded') : (r.error || 'Failed');
      const row = [
        r.index !== undefined ? r.index + 1 : idx + 1,
        `"${(r.respondentName || '').replace(/"/g, '""')}"`,
        `"${(r.respondentEmail || '').replace(/"/g, '""')}"`,
        `"${(r.persona || '').replace(/"/g, '""')}"`,
        `"${(r.archetypeName || '').replace(/"/g, '""')}"`,
        `"${(r.method || '').replace(/"/g, '""')}"`,
        `"${(r.status || '').replace(/"/g, '""')}"`,
        r.durationMs ? (r.durationMs / 1000).toFixed(1) : '',
        ...rowAnswers,
        `"${outcome.replace(/"/g, '""')}"`,
      ];
      rows.push(row.join(','));
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(rows.join('\n'));
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    const shortId = (batch.id || batch.batchId || 'results').slice(0, 8);
    link.setAttribute('download', `FormAuto-batch-${shortId}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Downloaded submissions CSV', 'success');
  }

  function exportBatchCsv() {
    if (!state.activeBatch) {
      showToast('No active batch to export', 'warning');
      return;
    }
    exportSingleBatchCsv(state.activeBatch);
  }

  function renderResponsesTable() {
    if (!state.activeBatch) return;
    el.responsesTableBody.innerHTML = '';
    const records = state.activeBatch.records || state.activeBatch.results || [];
    records.forEach((res) => {
      if (res && (res.status === 'done' || res.status === 'failed')) {
        upsertResponseRow(res);
      }
    });
  }

  function upsertResponseRow(res) {
    const hasName = state.hasIdentityFields?.name;
    const hasEmail = state.hasIdentityFields?.email;
    const index = typeof res.index === 'number' ? res.index : (typeof res.iterationIndex === 'number' ? res.iterationIndex : 0);
    const rowIdx = index + 1;

    let tr = el.responsesTableBody.querySelector(`tr[data-index="${index}"]`);
    if (!tr) {
      tr = document.createElement('tr');
      tr.dataset.index = String(index);
      el.responsesTableBody.appendChild(tr);
    }

    tr.onclick = () => openRespondentDrawer(res, rowIdx);

    const isSuccess = res.success !== false && res.status === 'done';
    const statusDotClass = isSuccess ? 'green' : (res.status === 'failed' ? 'red' : 'amber');
    const statusText = isSuccess ? 'Done' : (res.status === 'failed' ? 'Failed' : 'Running');

    const method = res.method || (res.dryRun ? 'Dry Run' : 'Browser');
    const methodBadgeClass = method === 'HTTP' ? 'badge-http' : 'badge-browser';

    let rowHtml = `<td class="sticky-col tabular" style="font-weight: 500;">${rowIdx}</td>`;

    if (hasName) {
      rowHtml += `<td style="font-weight: 500;">${escapeHtml(res.respondentName || '—')}</td>`;
    }
    if (hasEmail) {
      rowHtml += `<td style="color: var(--text-secondary);">${escapeHtml(res.respondentEmail || '—')}</td>`;
    }
    if (!hasName && !hasEmail) {
      rowHtml += `<td style="font-weight: 500;">Respondent ${rowIdx}</td>`;
    }

    rowHtml += `<td style="color: var(--text-secondary);">${escapeHtml(res.persona || 'Default')}</td>`;
    rowHtml += `<td style="color: var(--text-secondary);">${escapeHtml(res.archetypeName || 'Casual')}</td>`;
    rowHtml += `<td><span class="badge ${methodBadgeClass}">${escapeHtml(method)}</span></td>`;
    rowHtml += `<td><span class="status-dot ${statusDotClass}"></span> ${statusText}</td>`;
    rowHtml += `<td class="tabular" style="text-align: right; color: var(--text-muted);">${res.durationMs ? (res.durationMs / 1000).toFixed(1) + 's' : '--'}</td>`;

    tr.innerHTML = rowHtml;
  }

  function openRespondentDrawer(res, rowIdx) {
    state.selectedResult = res;
    const hasName = state.hasIdentityFields?.name;
    const hasEmail = state.hasIdentityFields?.email;
    const displayName = (hasName && res.respondentName) ? res.respondentName : `Respondent ${rowIdx}`;

    el.drawerTitle.textContent = displayName;
    el.drawerBody.innerHTML = '';

    // Collapsed Simulated Profile Section (Always present, not submitted if form has no identity questions)
    const profileSection = document.createElement('details');
    profileSection.className = 'drawer-collapsible-profile';
    profileSection.innerHTML = `
      <summary>${hasName || hasEmail ? 'Respondent Identity Details' : 'Simulated profile (not submitted)'}</summary>
      <div style="margin-top: 8px; font-size: 13px; display: flex; flex-direction: column; gap: 4px; color: var(--text-secondary);">
        <div><strong>Name:</strong> ${escapeHtml(res.respondentName || '—')}</div>
        <div><strong>Email:</strong> ${escapeHtml(res.respondentEmail || '—')}</div>
        <div><strong>Age:</strong> ${res.age || '—'} years</div>
        <div><strong>City:</strong> ${escapeHtml(res.city || '—')}</div>
        <div><strong>Voice Archetype:</strong> ${escapeHtml(res.persona || '—')}</div>
        <div><strong>Tech Archetype:</strong> ${escapeHtml(res.archetypeName || '—')}</div>
      </div>
    `;
    el.drawerBody.appendChild(profileSection);

    // Submitted Questions & Answers
    const answersList = document.createElement('div');
    answersList.className = 'drawer-answers-list';

    const answers = res.answers || [];
    answers.forEach((ans, i) => {
      const card = document.createElement('div');
      card.className = 'answer-card';
      const qTitle = ans.title || `Question #${i + 1}`;
      let qVal = ans.value;
      if (Array.isArray(qVal)) qVal = qVal.join(', ');
      if (qVal === null || qVal === undefined || qVal === '') qVal = '<em>No response</em>';

      card.innerHTML = `
        <div class="answer-card-title">${i + 1}. ${escapeHtml(qTitle)}</div>
        <div class="answer-card-val">${escapeHtml(String(qVal))}</div>
      `;
      answersList.appendChild(card);
    });

    el.drawerBody.appendChild(answersList);

    el.respondentDrawer.classList.add('open');
    el.drawerBackdrop.classList.add('open');
  }

  function closeDrawer() {
    el.respondentDrawer.classList.remove('open');
    el.drawerBackdrop.classList.remove('open');
  }

  /* ------------------------------------------------------------------ *
   * DISTRIBUTION STATS (Option Diversity Charts)
   * ------------------------------------------------------------------ */
  function renderDistributionStats() {
    if (!state.activeBatch || !state.activeBatch.results.length) return;
    const questions = state.parsedQuestions || [];
    const radioOrSelectQuestions = questions.filter((q) => q.options && q.options.length > 0);

    if (radioOrSelectQuestions.length === 0) {
      el.distributionContainer.innerHTML = '<p class="helper-text">No multiple choice questions found in this form.</p>';
      return;
    }

    el.distributionContainer.innerHTML = '';

    radioOrSelectQuestions.forEach((q) => {
      const counts = {};
      q.options.forEach((opt) => (counts[opt] = 0));

      state.activeBatch.results.forEach((res) => {
        const ans = res.answers?.find((a) => a.id === q.id);
        if (ans && ans.value) {
          const vals = Array.isArray(ans.value) ? ans.value : [ans.value];
          vals.forEach((v) => {
            if (counts[v] !== undefined) counts[v]++;
          });
        }
      });

      const totalResponses = state.activeBatch.results.length;

      const card = document.createElement('div');
      card.className = 'stat-box';
      card.style.gap = '8px';

      let cardHtml = `<div style="font-size: 13px; font-weight: 600; color: var(--text);">${escapeHtml(q.title)}</div>`;
      cardHtml += '<div style="display: flex; flex-direction: column; gap: 6px;">';

      Object.entries(counts).forEach(([opt, count]) => {
        const pct = totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0;
        cardHtml += `
          <div>
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 2px;">
              <span>${escapeHtml(opt)}</span>
              <span class="tabular font-weight-500">${count} (${pct}%)</span>
            </div>
            <div style="height: 4px; background: var(--border-subtle); border-radius: var(--radius-full); overflow: hidden;">
              <div style="height: 100%; width: ${pct}%; background: var(--accent); border-radius: var(--radius-full);"></div>
            </div>
          </div>
        `;
      });

      cardHtml += '</div>';
      card.innerHTML = cardHtml;
      el.distributionContainer.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------ *
   * CONSOLE TERMINAL LOGS
   * ------------------------------------------------------------------ */
  function renderTerminalLogs() {
    if (!state.activeBatch) return;
    el.terminalBody.innerHTML = '';
    (state.activeBatch.logs || []).forEach((log) => appendTerminalLogLine(log));
  }

  function formatLogMessage(rawMsg) {
    if (!rawMsg) return '';
    // Collapse Google Form URLs to .../formResponse with title hover
    const urlPattern = /(https?:\/\/docs\.google\.com\/forms\/d\/e\/[a-zA-Z0-9_-]+(\/[^\s]+)?)/g;
    let safeMsg = escapeHtml(rawMsg);
    safeMsg = safeMsg.replace(urlPattern, (fullUrl) => {
      const endpoint = fullUrl.includes('formResponse') ? 'formResponse' : (fullUrl.includes('viewform') ? 'viewform' : 'form');
      return `<span class="log-url-pill" title="${fullUrl}">.../${endpoint}</span>`;
    });
    return safeMsg;
  }

  function appendTerminalLogLine(log) {
    const div = document.createElement('div');
    div.className = 'log-line';
    div.dataset.level = log.level || 'info';

    // Format timestamp cleanly as [HH:MM:SS] using centralized helper
    const timeStr = `[${formatLocalTime(log.timestamp || new Date())}]`;

    // Semantic event stream icons matching Design Spec
    let icon = '▶';
    let iconClass = 'info';
    const msg = log.message || '';
    const level = log.level || 'info';

    if (level === 'error' || msg.includes('fail') || msg.includes('Error') || msg.includes('abort')) {
      icon = '✖';
      iconClass = 'error';
    } else if (level === 'warn' || msg.includes('warn') || msg.includes('Rate limit')) {
      icon = '⚠';
      iconClass = 'warn';
    } else if (level === 'success' || msg.includes('success') || msg.includes('Completed') || msg.includes('parsed successfully')) {
      icon = '✔';
      iconClass = 'success';
    } else {
      icon = '▶';
      iconClass = 'info';
    }

    const formattedMsg = formatLogMessage(msg);

    div.innerHTML = `
      <span class="log-time tabular">${escapeHtml(timeStr)}</span>
      <span class="log-icon ${iconClass}">${icon}</span>
      <span class="log-msg">${formattedMsg}</span>
    `;

    el.terminalBody.appendChild(div);
    el.terminalBody.scrollTop = el.terminalBody.scrollHeight;
    filterSingleLogLine(div);
  }

  function filterLogLines() {
    const lines = el.terminalBody.querySelectorAll('.log-line');
    lines.forEach((line) => filterSingleLogLine(line));
  }

  function filterSingleLogLine(line) {
    const level = line.dataset.level;
    const text = line.textContent.toLowerCase();

    const matchesFilter = state.logFilter === 'all' || level === state.logFilter;
    const matchesSearch = !state.logSearch || text.includes(state.logSearch);

    line.style.display = matchesFilter && matchesSearch ? 'flex' : 'none';
  }

  /* ------------------------------------------------------------------ *
   * DRAWER & MODAL DIALOG
   * ------------------------------------------------------------------ */
  let modalConfirmAction = null;

  function setupDrawerAndModal() {
    el.closeDrawerBtn.addEventListener('click', closeDrawer);
    el.drawerBackdrop.addEventListener('click', closeDrawer);

    el.modalCancelBtn.addEventListener('click', () => {
      el.modalBackdrop.classList.remove('open');
    });

    el.modalConfirmBtn.addEventListener('click', async () => {
      el.modalBackdrop.classList.remove('open');
      if (typeof modalConfirmAction === 'function') {
        await modalConfirmAction();
        modalConfirmAction = null;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDrawer();
        closeMobileSidebar();
        el.modalBackdrop.classList.remove('open');
      }
    });
  }

  function openConfirmModal(title, message, onConfirm) {
    el.modalTitle.textContent = title;
    el.modalMessage.textContent = message;
    modalConfirmAction = onConfirm;
    el.modalBackdrop.classList.add('open');
  }

  /* ------------------------------------------------------------------ *
   * SETTINGS VIEW & GROQ KEY VALIDATION
   * ------------------------------------------------------------------ */
  function setupSettingsView() {
    if (el.toggleApiKeyVisibilityBtn) {
      el.toggleApiKeyVisibilityBtn.addEventListener('click', () => {
        const isPassword = el.settingsApiKey.type === 'password';
        el.settingsApiKey.type = isPassword ? 'text' : 'password';
        el.toggleApiKeyVisibilityBtn.textContent = isPassword ? 'Hide' : 'Show';
      });
    }

    if (el.testApiKeyBtn) {
      el.testApiKeyBtn.addEventListener('click', async () => {
        const key = el.settingsApiKey.value.trim();
        if (!key) {
          showToast('Please enter an API key to test.', 'warning');
          return;
        }

        el.testApiKeyBtn.disabled = true;
        el.keyStatusDot.style.display = 'inline-block';
        el.keyStatusDot.className = 'status-dot amber';
        el.keyStatusText.textContent = 'Testing key...';

        try {
          const res = await fetch(apiUrl('/api/validate-key'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Groq-Key': key,
              'X-Client-Id': CLIENT_ID,
            },
            body: JSON.stringify({}),
          });

          const data = await res.json();
          if (data.valid) {
            el.keyStatusDot.className = 'status-dot green';
            el.keyStatusText.textContent = 'Valid';
            state.settings.apiKey = key;
            localStorage.setItem(STORAGE_KEYS.GROQ_KEY, key);
            updateSidebarKeyStatus();
            renderUsageMeters();
            updateCountPresetsQuota();
            updateBatchSummary();
            fetchUsage();
            showToast('Groq API Key verified successfully!', 'success');
          } else {
            el.keyStatusDot.className = 'status-dot red';
            el.keyStatusText.textContent = data.status || 'Invalid key';
            showToast(data.error || 'Invalid API key', 'error');
          }
        } catch (err) {
          el.keyStatusDot.className = 'status-dot red';
          el.keyStatusText.textContent = 'Validation error';
        } finally {
          el.testApiKeyBtn.disabled = false;
        }
      });
    }

    if (el.mockModeToggle) {
      el.mockModeToggle.addEventListener('change', () => {
        state.settings.mockMode = Boolean(el.mockModeToggle.checked);
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
      });
    }

    if (el.saveSettingsBtn) {
      el.saveSettingsBtn.addEventListener('click', () => {
        const key = el.settingsApiKey.value.trim();
        state.settings.apiKey = key;
        state.settings.defaultModel = el.settingsDefaultModel.value;
        state.settings.defaultRegion = el.settingsDefaultRegion ? el.settingsDefaultRegion.value : 'india';
        state.settings.mockMode = Boolean(el.mockModeToggle?.checked);

        let tMin = parseInt(el.settingsTypingMin?.value, 10) || 30;
        let tMax = parseInt(el.settingsTypingMax?.value, 10) || 90;
        tMin = Math.max(5, tMin);
        tMax = Math.max(tMin, tMax);
        if (el.settingsTypingMin) el.settingsTypingMin.value = tMin;
        if (el.settingsTypingMax) el.settingsTypingMax.value = tMax;

        let dMin = parseInt(el.settingsDelayMin?.value, 10) || 3;
        let dMax = parseInt(el.settingsDelayMax?.value, 10) || 7;
        dMin = Math.max(1, dMin);
        dMax = Math.max(dMin, dMax);
        if (el.settingsDelayMin) el.settingsDelayMin.value = dMin;
        if (el.settingsDelayMax) el.settingsDelayMax.value = dMax;

        state.settings.typingMin = tMin;
        state.settings.typingMax = tMax;
        state.settings.defaultMinDelay = dMin;
        state.settings.defaultMaxDelay = dMax;
        state.settings.isolatedContext = el.settingsIsolatedContext ? el.settingsIsolatedContext.checked : true;
        state.settings.clearCookies = Boolean(el.settingsClearCookies?.checked);

        localStorage.setItem(STORAGE_KEYS.GROQ_KEY, key);
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
        updateSidebarKeyStatus();
        renderUsageMeters();
        updateCountPresetsQuota();
        updateBatchSummary();
        fetchUsage();
        showToast('Settings saved successfully', 'success');
      });
    }

    if (el.clearAllDataBtn) {
      el.clearAllDataBtn.addEventListener('click', () => {
        openConfirmModal(
          'Clear All Local Data?',
          'This will erase your saved Groq key, execution history, and custom settings stored in this browser.',
          () => {
            localStorage.clear();
            state.settings = { ...DEFAULT_SETTINGS };
            state.history = [];
            el.settingsApiKey.value = '';
            el.historyCountBadge.textContent = '0';
            updateSidebarKeyStatus();
            renderUsageMeters();
            updateCountPresetsQuota();
            updateBatchSummary();
            fetchUsage();
            renderHistoryList();
            showToast('Local browser data cleared', 'info');
          }
        );
      });
    }

    if (el.clearHistoryBtn) {
      el.clearHistoryBtn.addEventListener('click', () => {
        if (!state.history || state.history.length === 0) {
          showToast('No history records to clear', 'info');
          return;
        }
        openConfirmModal('Clear Batch History?', 'Are you sure you want to remove all saved batch logs?', () => {
          state.history = [];
          localStorage.removeItem(STORAGE_KEYS.HISTORY);
          el.historyCountBadge.textContent = '0';
          renderHistoryList();
          showToast('Batch history cleared', 'info');
        });
      });
    }
  }

  /* ------------------------------------------------------------------ *
   * HISTORY STORAGE & RENDERING
   * ------------------------------------------------------------------ */
  function loadHistory() {
    const raw = localStorage.getItem(STORAGE_KEYS.HISTORY);
    if (raw) {
      try {
        state.history = JSON.parse(raw);
      } catch (e) {
        state.history = [];
      }
    }
    el.historyCountBadge.textContent = String(state.history.length);
  }

  function saveBatchToHistory(batch) {
    if (!batch) return;
    const existingIndex = state.history.findIndex((h) => h.batchId === batch.batchId);
    const historyItem = {
      batchId: batch.batchId,
      formUrl: batch.formUrl,
      formTitle: batch.formTitle || 'Google Form Survey',
      total: batch.total,
      completed: batch.completed,
      failed: batch.failed,
      status: batch.status,
      dryRun: Boolean(batch.dryRun),
      createdAt: batch.startTime || batch.createdAt || Date.now(),
      durationMs: batch.durationMs || (batch.endTime && batch.startTime ? (batch.endTime - batch.startTime) : null),
      questions: batch.questions || state.parsedQuestions || [],
      results: batch.results || batch.records || [],
      logs: (batch.logs || []).slice(-100),
    };

    if (existingIndex >= 0) {
      state.history[existingIndex] = historyItem;
    } else {
      state.history.unshift(historyItem);
      if (state.history.length > 50) state.history.pop();
    }
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(state.history));
    if (el.historyCountBadge) el.historyCountBadge.textContent = String(state.history.length);
  }

  function renderHistoryList() {
    const emptyState = document.getElementById('historyEmptyState');
    el.historyListContainer.innerHTML = '';

    const query = el.historySearchInput ? el.historySearchInput.value.trim().toLowerCase() : '';
    let filtered = state.history || [];
    if (query) {
      filtered = filtered.filter((item) => {
        const idMatch = (item.batchId || '').toLowerCase().includes(query);
        const urlMatch = (item.formUrl || '').toLowerCase().includes(query);
        const titleMatch = (item.formTitle || '').toLowerCase().includes(query);
        return idMatch || urlMatch || titleMatch;
      });
    }

    if (state.history.length === 0) {
      if (emptyState) emptyState.style.display = 'flex';
      el.historyListContainer.style.display = 'none';
      return;
    }

    if (emptyState) emptyState.style.display = 'none';
    el.historyListContainer.style.display = 'block';

    if (filtered.length === 0) {
      el.historyListContainer.innerHTML = `
        <div class="empty-state-inner" style="padding: 32px 16px; text-align: center;">
          <p class="helper-text">No runs match your search "${escapeHtml(query)}".</p>
        </div>
      `;
      return;
    }

    // High-density structured data table matching Design Spec Section 6.3 & mockup
    const tableWrap = document.createElement('div');
    tableWrap.className = 'table-container';

    let tableHtml = `
      <table class="data-table history-data-table">
        <thead>
          <tr style="height: 38px;">
            <th style="width: 110px;">Batch ID</th>
            <th>Form</th>
            <th class="tabular" style="width: 100px; text-align: center;">Responses</th>
            <th style="width: 110px;">Status</th>
            <th style="width: 160px;">Started At</th>
            <th class="tabular" style="width: 90px;">Duration</th>
            <th style="text-align: right; width: 130px;">Actions</th>
          </tr>
        </thead>
        <tbody>
    `;

    filtered.forEach((item, index) => {
      const isSuccess = item.status === 'completed';
      const isStopped = item.status === 'stopped';
      const statusBadge = isSuccess ? 'badge-success' : (isStopped ? 'badge-danger' : 'badge-warning');
      const statusLabel = isSuccess ? 'Completed' : (isStopped ? 'Stopped' : (item.status ? item.status.charAt(0).toUpperCase() + item.status.slice(1) : 'Unknown'));
      const shortId = (item.batchId || `batch-${index}`).slice(0, 8);
      
      let dateStr = '--';
      if (item.createdAt) {
        const date = new Date(item.createdAt);
        if (!isNaN(date.getTime())) {
          dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' +
                    date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        }
      }
      
      // Calculate duration
      let durationStr = '--';
      if (item.durationMs) {
        const secs = Math.round(item.durationMs / 1000);
        durationStr = secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
      } else if (item.results && item.results.length) {
        const totalMs = item.results.reduce((acc, r) => acc + (r.durationMs || 0), 0);
        if (totalMs > 0) {
          const secs = Math.round(totalMs / 1000);
          durationStr = secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
        }
      }

      // Format URL truncated
      const rawUrl = item.formUrl || '';
      let displayUrl = rawUrl;
      try {
        const u = new URL(rawUrl);
        displayUrl = `${u.hostname}${u.pathname.slice(0, 18)}...`;
      } catch (_) {
        if (displayUrl.length > 28) displayUrl = displayUrl.slice(0, 25) + '...';
      }

      tableHtml += `
        <tr data-batch-id="${escapeHtml(item.batchId || '')}">
          <td>
            <span class="monospace-text" style="font-family: var(--font-mono); font-size: 12px; font-weight: 600; color: var(--text);">
              ${escapeHtml(shortId)}
            </span>
          </td>
          <td>
            <div style="font-weight: 500; color: var(--text); font-size: 13px;">${escapeHtml(item.formTitle || 'Google Form')}</div>
            <div style="font-size: 11px; color: var(--text-muted); font-family: var(--font-mono);">${escapeHtml(displayUrl)}</div>
          </td>
          <td class="tabular" style="text-align: center; font-weight: 500;">
            ${item.completed || 0} / ${item.total || 0}
          </td>
          <td>
            <span class="badge ${statusBadge}">${escapeHtml(statusLabel)}</span>
          </td>
          <td class="tabular" style="font-size: 12px; color: var(--text-secondary);">
            ${escapeHtml(dateStr)}
          </td>
          <td class="tabular" style="font-size: 12px; color: var(--text-secondary);">
            ${escapeHtml(durationStr)}
          </td>
          <td style="text-align: right; white-space: nowrap;">
            <button class="btn btn-secondary btn-sm history-inspect-btn" data-batch-id="${escapeHtml(item.batchId || '')}" type="button" title="View details in Live Run">
              View
            </button>
            <button class="btn btn-secondary btn-sm history-csv-btn" data-batch-id="${escapeHtml(item.batchId || '')}" type="button" title="Download CSV" style="margin-left: 6px;">
              CSV
            </button>
          </td>
        </tr>
      `;
    });

    tableHtml += `
        </tbody>
      </table>
    `;

    tableWrap.innerHTML = tableHtml;
    el.historyListContainer.appendChild(tableWrap);

    // Bind row and View button actions
    tableWrap.querySelectorAll('.history-inspect-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bId = btn.dataset.batchId;
        const target = state.history.find((h) => h.batchId === bId);
        if (target) {
          loadHistoryBatchIntoLiveRun(target);
        }
      });
    });

    tableWrap.querySelectorAll('.history-csv-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bId = btn.dataset.batchId;
        const target = state.history.find((h) => h.batchId === bId);
        if (target) {
          exportSingleBatchCsv(target);
        }
      });
    });

    tableWrap.querySelectorAll('tbody tr').forEach((tr) => {
      tr.addEventListener('click', () => {
        const bId = tr.dataset.batchId;
        const target = state.history.find((h) => h.batchId === bId);
        if (target) {
          loadHistoryBatchIntoLiveRun(target);
        }
      });
    });
  }

  function loadHistoryBatchIntoLiveRun(item) {
    state.activeBatch = { ...item };
    if (item.questions && item.questions.length > 0) {
      state.parsedQuestions = item.questions;
    }
    if (el.liveRunFormTitle) el.liveRunFormTitle.textContent = item.formTitle || 'Google Form Survey';
    if (el.liveRunBatchId) el.liveRunBatchId.textContent = `Batch ID: ${(item.batchId || '').slice(0, 13)}...`;
    if (el.statModeBadge) {
      el.statModeBadge.textContent = item.dryRun ? 'DRY RUN' : 'LIVE';
      el.statModeBadge.className = item.dryRun ? 'badge badge-browser' : 'badge badge-http';
    }

    if (el.pauseBatchBtn) el.pauseBatchBtn.disabled = true;
    if (el.stopBatchBtn) el.stopBatchBtn.disabled = true;

    if (el.liveCompletedActions) {
      el.liveCompletedActions.style.display = 'flex';
    }
    if (el.stopBatchBtn) {
      el.stopBatchBtn.style.display = 'none';
    }

    if (el.liveIdleState) el.liveIdleState.style.display = 'none';
    if (el.liveActiveWrap) el.liveActiveWrap.style.display = 'block';

    updateProgressStats();
    renderTableHeader();
    renderResponsesTable();
    renderDistributionStats();
    renderTerminalLogs();
    updateStatusIndicator();
    switchView('live-run');
  }

  /* ------------------------------------------------------------------ *
   * REATTACH RUNNING BATCH & HEALTH POLLING
   * ------------------------------------------------------------------ */
  async function checkActiveBatch() {
    try {
      const res = await fetch(apiUrl('/api/active-batch'));
      const data = await res.json();
      if (data.active) {
        state.activeBatch = {
          batchId: data.batchId,
          id: data.batchId,
          formUrl: data.formUrl,
          total: data.total,
          completed: data.completed,
          failed: data.failed,
          status: data.status,
          paused: Boolean(data.paused),
          dryRun: Boolean(data.dryRun),
          startTime: data.createdAt || Date.now(),
          logs: [],
          results: [],
        };

        if (el.liveIdleState) el.liveIdleState.style.display = 'none';
        if (el.liveActiveWrap) el.liveActiveWrap.style.display = 'block';
        el.liveActiveDot.style.display = 'inline-block';
        el.statModeBadge.textContent = data.dryRun ? 'DRY RUN' : 'LIVE';

        el.pauseBatchBtn.disabled = false;
        el.stopBatchBtn.disabled = false;

        resetLiveRunStats();
        renderTableHeader();
        startLiveTimer();
        connectSseStream(data.batchId);
      }
    } catch (_) {}
  }

  function startHealthPolling() {
    const poll = async () => {
      try {
        const res = await fetch(apiUrl('/api/health'));
        if (res.ok) {
          const data = await res.json();
          if (data && data.serverless) {
            state.isServerless = true;
          }
          el.healthBadge.querySelector('.status-dot').className = 'status-dot green';
          el.healthLabel.textContent = 'Connected';
          if (el.backendBanner) el.backendBanner.style.display = 'none';
          el.startBatchBtn.disabled = false;
        } else {
          el.healthBadge.querySelector('.status-dot').className = 'status-dot red';
          el.healthLabel.textContent = 'Degraded';
          if (el.backendBanner) el.backendBanner.style.display = 'flex';
        }
      } catch (_) {
        el.healthBadge.querySelector('.status-dot').className = 'status-dot red';
        el.healthLabel.textContent = 'Disconnected';
        if (el.backendBanner) el.backendBanner.style.display = 'flex';
      }
    };
    poll();
    setInterval(poll, 15000);
  }

  /* ------------------------------------------------------------------ *
   * UTILITIES
   * ------------------------------------------------------------------ */
  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3500);
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Initialize application on DOM ready
  document.addEventListener('DOMContentLoaded', initApp);
})();
