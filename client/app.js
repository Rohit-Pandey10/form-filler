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
  };

  const DEFAULT_SETTINGS = {
    apiKey: '',
    defaultModel: 'openai/gpt-oss-20b',
    defaultRegion: 'india',
    defaultHinglish: 'off',
    defaultMinDelay: 3,
    defaultMaxDelay: 7,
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
    usage: { used: 0, limit: 200, remaining: 200, maxPerBatch: 50 },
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
    isServerless: Boolean(window.location.hostname.includes('netlify.app') || window.location.hostname.includes('.functions.net')),
  };

  window.__formAutoState = state;

  /* ------------------------------------------------------------------ *
   * DOM ELEMENTS CACHE
   * ------------------------------------------------------------------ */
  const el = {
    // Nav & Sidebar
    sidebar: document.getElementById('sidebar'),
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

    // Views
    views: {
      'new-batch': document.getElementById('view-new-batch'),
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

    // Live Run Panel
    liveEmptyState: document.getElementById('liveEmptyState'),
    liveActiveWrap: document.getElementById('liveActiveWrap'),
    liveRunFormTitle: document.getElementById('liveRunFormTitle'),
    liveRunBatchId: document.getElementById('liveRunBatchId'),
    statModeBadge: document.getElementById('statModeBadge'),
    statProgressVal: document.getElementById('statProgressVal'),
    statElapsedVal: document.getElementById('statElapsedVal'),
    statEtaVal: document.getElementById('statEtaVal'),
    statFailuresVal: document.getElementById('statFailuresVal'),
    liveProgressBar: document.getElementById('liveProgressBar'),
    liveStatusDot: document.getElementById('liveStatusDot'),
    liveStatusLabel: document.getElementById('liveStatusLabel'),
    pauseBatchBtn: document.getElementById('pauseBatchBtn'),
    pauseBtnLabel: document.getElementById('pauseBtnLabel'),
    stopBatchBtn: document.getElementById('stopBatchBtn'),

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
    logSearchInput: document.getElementById('logSearchInput'),
    copyLogsBtn: document.getElementById('copyLogsBtn'),
    clearLogsBtn: document.getElementById('clearLogsBtn'),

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
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),

    // Settings View
    settingsApiKey: document.getElementById('settingsApiKey'),
    toggleApiKeyVisibilityBtn: document.getElementById('toggleApiKeyVisibilityBtn'),
    testApiKeyBtn: document.getElementById('testApiKeyBtn'),
    keyStatusDot: document.getElementById('keyStatusDot'),
    keyStatusText: document.getElementById('keyStatusText'),
    settingsDefaultModel: document.getElementById('settingsDefaultModel'),
    settingsDefaultRegion: document.getElementById('settingsDefaultRegion'),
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
    loadSettings();
    loadHistory();
    setupNavigation();
    setupFormControls();
    setupArchetypeControls();
    setupLiveRunControls();
    setupDrawerAndModal();
    setupSettingsView();
    startHealthPolling();
    await fetchUsage();
    await checkActiveBatch();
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
      el.settingsApiKey.value = savedKey;
    }

    el.settingsDefaultModel.value = state.settings.defaultModel || 'openai/gpt-oss-20b';
    el.settingsDefaultRegion.value = state.settings.defaultRegion || 'india';

    // Permission checkbox initialization
    const lastUrl = localStorage.getItem(STORAGE_KEYS.LAST_FORM_URL) || '';
    if (lastUrl) el.formUrlInput.value = lastUrl;
    el.permissionCheckbox.checked = localStorage.getItem(STORAGE_KEYS.PERMISSION) === 'true';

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
      const res = await fetch('/api/usage', {
        headers: { 'X-Client-Id': CLIENT_ID },
      });
      if (res.ok) {
        const data = await res.json();
        state.usage = {
          used: data.used || 0,
          limit: data.limit || 200,
          remaining: data.remaining !== undefined ? data.remaining : 200,
          maxPerBatch: data.maxPerBatch || 50,
        };
        renderUsageMeters();
      }
    } catch (err) {
      console.warn('Could not fetch quota usage:', err);
    }
  }

  function renderUsageMeters() {
    const { used, limit, remaining, maxPerBatch } = state.usage;
    const pct = Math.min(100, Math.round((used / limit) * 100));

    const statusText = `${used} of ${limit} used`;
    el.sidebarUsageText.textContent = statusText;
    el.sidebarUsageBar.style.width = `${pct}%`;

    el.settingsUsageText.textContent = `${used} of ${limit} responses used (${remaining} remaining)`;
    el.settingsUsageBar.style.width = `${pct}%`;

    el.sidebarUsageBar.className = 'usage-bar-fill';
    el.settingsUsageBar.className = 'usage-bar-fill';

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
      el.quotaRemainingBadge.textContent = 'Quota reached (0 remaining)';
    } else {
      el.quotaRemainingBadge.style.color = '';
    }
  }

  /* ------------------------------------------------------------------ *
   * NAVIGATION & VIEWS
   * ------------------------------------------------------------------ */
  function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach((link) => {
      link.addEventListener('click', () => {
        const view = link.dataset.view;
        switchView(view);
      });
    });

    el.menuToggleBtn.addEventListener('click', () => {
      el.sidebar.classList.toggle('open');
    });

    el.linkToSettingsFromNotice.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('settings');
    });
  }

  function switchView(viewName) {
    if (viewName === 'live-run') viewName = 'new-batch';
    state.currentView = viewName;

    document.querySelectorAll('.nav-link').forEach((link) => {
      link.classList.toggle('active', link.dataset.view === viewName);
    });

    Object.entries(el.views).forEach(([name, container]) => {
      if (container) container.classList.toggle('active', name === viewName);
    });

    if (viewName === 'new-batch') {
      el.pageTitleBreadcrumb.textContent = state.activeBatch ? 'Live Run Monitor' : 'New Batch Setup';
      el.pageDescriptionText.textContent = 'Configure target Google Form, distribution profiles, and submission parameters.';
    } else if (viewName === 'history') {
      el.pageTitleBreadcrumb.textContent = 'Batch Execution History';
      el.pageDescriptionText.textContent = 'Inspect previous automated form testing runs and exported response data.';
      renderHistoryList();
    } else if (viewName === 'settings') {
      el.pageTitleBreadcrumb.textContent = 'Settings';
      el.pageDescriptionText.textContent = 'Manage your Groq API credentials, model preferences, and view account quota.';
    }

    if (window.innerWidth <= 768) {
      el.sidebar.classList.remove('open');
    }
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
      const clamped = clampCount(el.responseCountInput.value);
      el.responseCountSlider.value = clamped;
      updateCountChips(clamped);
      updateBatchSummary();
    });

    el.responseCountInput.addEventListener('blur', () => {
      el.responseCountInput.value = clampCount(el.responseCountInput.value);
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

    // Persona Context text area
    el.contextInput.addEventListener('input', () => {
      el.charCount.textContent = `${el.contextInput.value.length} / 500`;
    });

    el.presetChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        el.contextInput.value = chip.dataset.text;
        el.contextInput.dispatchEvent(new Event('input'));
      });
    });

    // Accordion toggle
    el.accordionToggleBtn.addEventListener('click', () => {
      el.advancedAccordion.classList.toggle('open');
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
  }

  function updateBatchSummary() {
    const count = el.responseCountInput.value;
    const regionBtn = el.regionFlavorControl.querySelector('.segmented-btn.active');
    const region = regionBtn ? (regionBtn.dataset.val === 'india' ? 'India demographic' : 'Global demographic') : 'India demographic';
    el.batchSummaryLine.textContent = `${count} responses · ${region} · Live submit`;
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
      const res = await fetch('/api/parse-form', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': CLIENT_ID,
          ...(getActiveApiKey() ? { 'X-Groq-Key': getActiveApiKey() } : {}),
        },
        body: JSON.stringify({ formUrl }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to extract form questions.');
      }

      state.parsedQuestions = data.questions || [];
      state.hasIdentityFields = data.hasIdentityFields || { name: false, email: false, phone: false, age: false, city: false };
      state.parsedFormUrl = formUrl;
      state.parsedTitle = data.formTitle || 'Google Form Survey';

      renderFormPreview(state.parsedQuestions, state.parsedTitle);
      showToast(`Extracted ${state.parsedQuestions.length} questions successfully`, 'success');
      el.parseStatusText.textContent = `Extracted ${state.parsedQuestions.length} questions.`;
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
      const item = document.createElement('div');
      item.className = 'preview-item';
      item.innerHTML = `
        <span style="font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 320px;">
          ${idx + 1}. ${escapeHtml(q.title)} ${q.required ? '<span style="color: var(--error);">*</span>' : ''}
        </span>
        <span class="badge badge-browser">${q.type}</span>
      `;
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

    el.logSearchInput.addEventListener('input', (e) => {
      state.logSearch = e.target.value.toLowerCase();
      filterLogLines();
    });

    el.copyLogsBtn.addEventListener('click', () => {
      const text = Array.from(el.terminalBody.querySelectorAll('.log-line'))
        .map((el) => el.textContent)
        .join('\n');
      navigator.clipboard.writeText(text);
      showToast('Logs copied to clipboard', 'info');
    });

    el.clearLogsBtn.addEventListener('click', () => {
      el.terminalBody.innerHTML = '';
      showToast('Terminal cleared', 'info');
    });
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
        const hRes = await fetch('/api/health');
        const hData = await hRes.json();
        if (!hData.groqConfigured) {
          el.missingKeyNotice.style.display = 'block';
          showToast('Groq API Key is required. Please set it in Settings.', 'error');
          return;
        }
      } catch (_) {}
    }
    el.missingKeyNotice.style.display = 'none';

    // Check remaining quota for live run
    const count = parseInt(el.responseCountInput.value, 10) || 5;
    if (!dryRun && count > state.usage.remaining) {
      showToast(`Cannot start batch of ${count}: only ${state.usage.remaining} responses remaining in quota.`, 'error');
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

    el.liveEmptyState.style.display = 'none';
    el.liveActiveWrap.style.display = 'flex';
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
          const stepRes = await fetch('/api/submit-single', {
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

    const payload = {
      formUrl,
      count: dryRun ? Math.min(count, 10) : count,
      userContext: el.contextInput.value.trim(),
      dryRun,
      mockAi: false,
      model: el.settingsDefaultModel.value,
      regionFlavor: regionBtn ? regionBtn.dataset.val : 'india',
      hinglishLevel: hinglishBtn ? hinglishBtn.dataset.val : 'off',
      ageRange: [parseInt(el.ageMinInput.value, 10) || 18, parseInt(el.ageMaxInput.value, 10) || 45],
      minDelayMs: (parseInt(el.delayMinInput.value, 10) || 3) * 1000,
      maxDelayMs: (parseInt(el.delayMaxInput.value, 10) || 7) * 1000,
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
      const res = await fetch('/api/start-batch', {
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
      el.liveEmptyState.style.display = 'none';
      el.liveActiveWrap.style.display = 'flex';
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
  function connectSseStream(batchId) {
    if (state.sseSource) {
      state.sseSource.close();
      state.sseSource = null;
    }

    const streamUrl = `/api/stream-progress/${batchId}`;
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
          state.activeBatch.completed = data.completed || 0;
          state.activeBatch.failed = data.failed || 0;
          state.activeBatch.status = data.status || 'running';
          state.activeBatch.paused = Boolean(data.paused);
          state.activeBatch.logs = data.logs || [];
          state.activeBatch.results = data.results || [];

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
          state.activeBatch.completed = data.completed || 0;
          state.activeBatch.failed = data.failed || 0;
          state.activeBatch.status = data.status || 'running';
          state.activeBatch.paused = Boolean(data.paused);

          if (data.currentResult) {
            state.activeBatch.results.push(data.currentResult);
            appendResponseRow(data.currentResult);
            renderDistributionStats();
          }

          updateProgressStats();
          updateStatusIndicator();

          // Refresh usage meter on success
          if (!state.activeBatch.dryRun && data.currentResult?.success) {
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
          const res = await fetch(`/api/batch-status/${batchId}`);
          if (res.ok) {
            const snap = await res.json();
            if (snap && state.activeBatch) {
              state.activeBatch.completed = snap.completed;
              state.activeBatch.failed = snap.failed;
              state.activeBatch.status = snap.status;
              state.activeBatch.paused = snap.paused;
              if (snap.results) state.activeBatch.results = snap.results;
              if (snap.logs) state.activeBatch.logs = snap.logs;
              updateProgressStats();
              renderResponsesTable();
              renderTerminalLogs();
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

    el.pauseBatchBtn.disabled = true;
    el.stopBatchBtn.disabled = true;

    updateStatusIndicator();
    updateProgressStats();
    saveBatchToHistory(state.activeBatch);
    fetchUsage();

    const title = finalStatus === 'completed' ? 'Batch Completed!' : 'Batch Stopped';
    showToast(`${title} (${state.activeBatch.completed}/${state.activeBatch.total} submitted)`, finalStatus === 'completed' ? 'success' : 'warning');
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
      const endpoint = isPaused ? `/api/resume-batch/${batchId}` : `/api/pause-batch/${batchId}`;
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
          await fetch(`/api/batch-stop/${batchId}`, {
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
    el.statProgressVal.textContent = `0 / ${state.activeBatch.total}`;
    el.statElapsedVal.textContent = '00:00';
    el.statEtaVal.textContent = '--:--';
    el.statFailuresVal.textContent = '0';
    el.liveProgressBar.style.width = '0%';
    el.liveStatusLabel.textContent = 'Running';
    el.liveStatusDot.className = 'status-dot green';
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
      const processed = state.activeBatch.completed + state.activeBatch.failed;
      if (processed > 0 && processed < state.activeBatch.total) {
        const avgSec = elapsedSec / processed;
        const remaining = Math.round(avgSec * (state.activeBatch.total - processed));
        el.statEtaVal.textContent = formatTime(remaining);
      }
    }, 1000);
  }

  function updateProgressStats() {
    if (!state.activeBatch) return;
    const { completed, failed, total } = state.activeBatch;
    const processed = completed + failed;

    el.statProgressVal.textContent = `${processed} / ${total}`;
    el.statFailuresVal.textContent = String(failed);

    const pct = total > 0 ? Math.round((processed / total) * 100) : 0;
    el.liveProgressBar.style.width = `${pct}%`;
    el.responsesTabCount.textContent = String(processed);
  }

  function updateStatusIndicator() {
    if (!state.activeBatch) return;
    const { status, paused } = state.activeBatch;

    if (paused || status === 'paused') {
      el.liveStatusDot.className = 'status-dot amber';
      el.liveStatusLabel.textContent = 'Paused';
      el.pauseBtnLabel.textContent = 'Resume';
    } else if (status === 'running') {
      el.liveStatusDot.className = 'status-dot green';
      el.liveStatusLabel.textContent = 'Running';
      el.pauseBtnLabel.textContent = 'Pause';
    } else if (status === 'completed') {
      el.liveStatusDot.className = 'status-dot blue';
      el.liveStatusLabel.textContent = 'Completed';
      el.pauseBatchBtn.disabled = true;
      el.stopBatchBtn.disabled = true;
    } else if (status === 'stopped') {
      el.liveStatusDot.className = 'status-dot red';
      el.liveStatusLabel.textContent = 'Stopped';
      el.pauseBatchBtn.disabled = true;
      el.stopBatchBtn.disabled = true;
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

  function renderResponsesTable() {
    if (!state.activeBatch) return;
    el.responsesTableBody.innerHTML = '';
    state.activeBatch.results.forEach((res) => appendResponseRow(res));
  }

  function appendResponseRow(res) {
    const hasName = state.hasIdentityFields?.name;
    const hasEmail = state.hasIdentityFields?.email;
    const rowIdx = el.responsesTableBody.querySelectorAll('tr').length + 1;

    const tr = document.createElement('tr');
    tr.dataset.index = String(rowIdx - 1);
    tr.onclick = () => openRespondentDrawer(res, rowIdx);

    const isSuccess = res.success !== false && res.status !== 'failed';
    const statusDotClass = isSuccess ? 'green' : 'red';
    const statusText = isSuccess ? 'Done' : 'Failed';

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
    el.responsesTableBody.appendChild(tr);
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
    state.activeBatch.logs.forEach((log) => appendTerminalLogLine(log));
  }

  function appendTerminalLogLine(log) {
    const div = document.createElement('div');
    div.className = 'log-line';
    div.dataset.level = log.level || 'info';

    div.innerHTML = `
      <span class="log-time">${escapeHtml(log.timestamp || '')}</span>
      <span class="log-level ${log.level || 'info'}">[${(log.level || 'info').toUpperCase()}]</span>
      <span class="log-msg">${escapeHtml(log.message || '')}</span>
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
    el.toggleApiKeyVisibilityBtn.addEventListener('click', () => {
      const isPassword = el.settingsApiKey.type === 'password';
      el.settingsApiKey.type = isPassword ? 'text' : 'password';
      el.toggleApiKeyVisibilityBtn.textContent = isPassword ? 'Hide' : 'Show';
    });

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
        const res = await fetch('/api/validate-key', {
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

    el.saveSettingsBtn.addEventListener('click', () => {
      const key = el.settingsApiKey.value.trim();
      state.settings.apiKey = key;
      state.settings.defaultModel = el.settingsDefaultModel.value;
      state.settings.defaultRegion = el.settingsDefaultRegion.value;

      localStorage.setItem(STORAGE_KEYS.GROQ_KEY, key);
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
      showToast('Settings saved successfully', 'success');
    });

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
          renderHistoryList();
          showToast('Local browser data cleared', 'info');
        }
      );
    });

    el.clearHistoryBtn.addEventListener('click', () => {
      openConfirmModal('Clear Batch History?', 'Are you sure you want to remove all saved batch logs?', () => {
        state.history = [];
        localStorage.removeItem(STORAGE_KEYS.HISTORY);
        el.historyCountBadge.textContent = '0';
        renderHistoryList();
        showToast('Batch history cleared', 'info');
      });
    });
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
    const historyItem = {
      batchId: batch.batchId,
      formUrl: batch.formUrl,
      formTitle: batch.formTitle || 'Google Form Survey',
      total: batch.total,
      completed: batch.completed,
      failed: batch.failed,
      status: batch.status,
      dryRun: Boolean(batch.dryRun),
      createdAt: batch.startTime || Date.now(),
      results: batch.results || [],
      logs: (batch.logs || []).slice(-100),
    };

    state.history.unshift(historyItem);
    if (state.history.length > 50) state.history.pop();
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(state.history));
    el.historyCountBadge.textContent = String(state.history.length);
  }

  function renderHistoryList() {
    el.historyListContainer.innerHTML = '';
    if (state.history.length === 0) {
      el.historyListContainer.innerHTML = '<p class="helper-text">No batch evaluations recorded yet.</p>';
      return;
    }

    state.history.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'stat-box';
      card.style.cursor = 'pointer';

      const isSuccess = item.status === 'completed';
      const statusDot = isSuccess ? 'green' : (item.status === 'stopped' ? 'red' : 'amber');
      const dateStr = new Date(item.createdAt).toLocaleString();

      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
          <div>
            <div style="font-size: 14px; font-weight: 600; color: var(--text);">${escapeHtml(item.formTitle)}</div>
            <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(item.formUrl)}</div>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="badge ${item.dryRun ? 'badge-browser' : 'badge-http'}">${item.dryRun ? 'DRY RUN' : 'LIVE'}</span>
            <span class="status-dot ${statusDot}"></span>
            <span style="font-size: 12px; font-weight: 500;">${item.status}</span>
          </div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--text-secondary); margin-top: 8px;">
          <span>Submitted: <strong>${item.completed} / ${item.total}</strong></span>
          <span class="tabular">${dateStr}</span>
        </div>
      `;

      card.onclick = () => loadHistoryBatchIntoLiveRun(item);
      el.historyListContainer.appendChild(card);
    });
  }

  function loadHistoryBatchIntoLiveRun(item) {
    state.activeBatch = { ...item };
    el.liveEmptyState.style.display = 'none';
    el.liveActiveWrap.style.display = 'flex';
    el.liveRunFormTitle.textContent = item.formTitle;
    el.liveRunBatchId.textContent = `Batch ID: ${item.batchId.slice(0, 13)}...`;
    el.statModeBadge.textContent = item.dryRun ? 'DRY RUN' : 'LIVE';
    el.statModeBadge.className = item.dryRun ? 'badge badge-browser' : 'badge badge-http';

    el.pauseBatchBtn.disabled = true;
    el.stopBatchBtn.disabled = true;

    updateProgressStats();
    renderTableHeader();
    renderResponsesTable();
    renderDistributionStats();
    renderTerminalLogs();
    updateStatusIndicator();
    switchView('new-batch');
  }

  /* ------------------------------------------------------------------ *
   * REATTACH RUNNING BATCH & HEALTH POLLING
   * ------------------------------------------------------------------ */
  async function checkActiveBatch() {
    try {
      const res = await fetch('/api/active-batch');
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

        el.liveEmptyState.style.display = 'none';
        el.liveActiveWrap.style.display = 'flex';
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
        const res = await fetch('/api/health');
        if (res.ok) {
          const data = await res.json();
          if (data && data.serverless) {
            state.isServerless = true;
          }
          el.healthBadge.querySelector('.status-dot').className = 'status-dot green';
          el.healthLabel.textContent = 'Connected';
        } else {
          el.healthBadge.querySelector('.status-dot').className = 'status-dot red';
          el.healthLabel.textContent = 'Degraded';
        }
      } catch (_) {
        el.healthBadge.querySelector('.status-dot').className = 'status-dot red';
        el.healthLabel.textContent = 'Disconnected';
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
