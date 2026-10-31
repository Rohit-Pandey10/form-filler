/**
 * Frontend Controller for AI Google Form Auto-Filler Bulk Platform
 */

const API_BASE = window.location.origin;

// State management
let currentBatchId = null;
let eventSource = null;
let isRunning = false;
let batchSubmissions = [];
let cachedQuestions = [];

// Preset personas
const PRESETS = {
  'senior-dev': `Alex Miller, Senior Backend Engineer with 8 years building distributed systems in Node.js & Go. Pragmatic, prefers clean APIs.`,
  'product-manager': `Sarah Lin, Principal Product Manager with 6 years leading developer tools and platform engineering. Balances velocity with user research.`,
  'student': `Jordan Chen, 3rd year Computer Science university student. Enthusiastic about web development and open source, preparing for internships.`,
  'founder': `Marcus Vance, Technical Founder building a modern SaaS platform. Wears multiple hats daily, highly focused on rapid iteration and shipping fast.`,
};

document.addEventListener('DOMContentLoaded', () => {
  checkServerHealth();
  loadSavedApiKey();
  updateCountButtons();

  const params = new URLSearchParams(window.location.search);
  if (params.get('mock') === 'true') {
    loadMockFormUrl();
  }
});

/**
 * Check backend health and Groq configuration status
 */
async function checkServerHealth() {
  const badge = document.getElementById('serverStatusBadge');
  const text = document.getElementById('serverStatusText');
  const envIndicator = document.getElementById('apiKeyEnvIndicator');

  try {
    const res = await fetch(`${API_BASE}/api/health`);
    const data = await res.json();
    if (data.status === 'ok') {
      text.textContent = 'Server Connected';
      badge.className = 'flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70';

      if (data.groqConfigured) {
        envIndicator.textContent = '✓ Configured in .env';
        envIndicator.className = 'text-xs text-emerald-600 font-medium';
      } else {
        envIndicator.textContent = '⚠ Not set in .env';
        envIndicator.className = 'text-xs text-amber-600 font-medium';
      }
    }
  } catch (err) {
    text.textContent = 'Server Offline';
    badge.className = 'flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200';
  }
}

/**
 * Quick fill mock form URL
 */
function loadMockFormUrl() {
  const input = document.getElementById('formUrl');
  input.value = `${window.location.origin}/mock-form`;
  input.focus();
  appendLog('info', `Loaded mock form URL: ${input.value}`);
}

/**
 * Response Count Controller
 */
function adjustResponseCount(delta) {
  const input = document.getElementById('responseCount');
  let val = parseInt(input.value, 10) || 5;
  val = Math.min(Math.max(val + delta, 1), 50);
  input.value = val;
  updateCountButtons();
}

function setResponseCount(val) {
  const input = document.getElementById('responseCount');
  input.value = Math.min(Math.max(val, 1), 50);
  updateCountButtons();
}

function updateCountButtons() {
  const input = document.getElementById('responseCount');
  let val = parseInt(input.value, 10) || 5;
  if (val < 1) val = 1;
  if (val > 50) val = 50;
  input.value = val;

  document.getElementById('startBtnLabel').textContent = `Start Batch (${val} Submission${val > 1 ? 's' : ''})`;

  document.querySelectorAll('.count-pill').forEach((pill) => {
    const pVal = parseInt(pill.textContent, 10);
    if (pVal === val) {
      pill.className = 'count-pill px-2.5 py-1 rounded-md bg-indigo-600 text-white font-semibold border border-indigo-600 shadow-2xs transition';
    } else {
      pill.className = 'count-pill px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs transition font-medium';
    }
  });
}

function setPresetPersona(key) {
  const textarea = document.getElementById('userContext');
  if (PRESETS[key]) {
    textarea.value = PRESETS[key];
    textarea.focus();
  }
}

function togglePasswordVisibility(id) {
  const el = document.getElementById(id);
  el.type = el.type === 'password' ? 'text' : 'password';
}

function loadSavedApiKey() {
  const saved = localStorage.getItem('formfiller_groq_key');
  if (saved) {
    document.getElementById('apiKey').value = saved;
  }
}

function saveApiKey(key) {
  if (key) {
    localStorage.setItem('formfiller_groq_key', key);
  }
}

/**
 * Terminal logging
 */
function appendLog(level, message, timestamp = null) {
  const terminal = document.getElementById('terminalLogs');

  if (terminal.querySelector('.italic')) {
    terminal.innerHTML = '';
  }

  const time = timestamp || new Date().toLocaleTimeString();
  const entry = document.createElement('div');
  entry.className = 'flex items-start gap-2 leading-relaxed font-mono';

  let badgeColor = 'text-slate-400';
  let prefix = '[LOG]';

  switch (level.toLowerCase()) {
    case 'info':
      badgeColor = 'text-indigo-400';
      prefix = '[INFO]';
      break;
    case 'warn':
      badgeColor = 'text-amber-400';
      prefix = '[WARN]';
      break;
    case 'error':
      badgeColor = 'text-rose-400';
      prefix = '[FAIL]';
      break;
    case 'success':
      badgeColor = 'text-emerald-400';
      prefix = '[OK]';
      break;
  }

  entry.innerHTML = `
    <span class="text-slate-500 select-none">${time}</span>
    <span class="${badgeColor} font-semibold">${prefix}</span>
    <span class="text-slate-200">${escapeHtml(message)}</span>
  `;

  terminal.appendChild(entry);
  terminal.scrollTop = terminal.scrollHeight;
}

function clearLogs() {
  const terminal = document.getElementById('terminalLogs');
  terminal.innerHTML = '<div class="text-slate-500 italic">Terminal logs cleared.</div>';
}

/**
 * Pipeline Stepper
 */
const STEPS = ['fetching', 'parsing', 'generating', 'filling', 'completed'];

function updateStepper(activeStep) {
  let foundActive = false;
  STEPS.forEach((stepName) => {
    const el = document.getElementById(`step-${stepName}`);
    if (!el) return;
    const indicator = el.querySelector('.step-indicator');

    if (stepName === activeStep) {
      foundActive = true;
      el.className = 'p-3 rounded-lg border border-indigo-500 bg-indigo-50/50 flex flex-col gap-1 transition-all duration-200 ring-1 ring-indigo-500/20';
      indicator.className = 'step-indicator w-2 h-2 rounded-full bg-indigo-600 animate-pulse';
    } else if (!foundActive) {
      el.className = 'p-3 rounded-lg border border-emerald-200 bg-emerald-50/50 flex flex-col gap-1 transition-all duration-200';
      indicator.className = 'step-indicator w-2 h-2 rounded-full bg-emerald-500';
    } else {
      el.className = 'p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-col gap-1 transition-all duration-200';
      indicator.className = 'step-indicator w-2 h-2 rounded-full bg-slate-300';
    }
  });

  if (activeStep === 'idle') {
    STEPS.forEach((stepName) => {
      const el = document.getElementById(`step-${stepName}`);
      const indicator = el?.querySelector('.step-indicator');
      if (el) el.className = 'p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-col gap-1 transition-all duration-200';
      if (indicator) indicator.className = 'step-indicator w-2 h-2 rounded-full bg-slate-300';
    });
  }
}

/**
 * Start Bulk Batch Submissions
 */
async function startBatchSubmissions() {
  if (isRunning) return;

  const formUrl = document.getElementById('formUrl').value.trim();
  const count = parseInt(document.getElementById('responseCount').value, 10) || 5;
  const userContext = document.getElementById('userContext').value.trim();
  const apiKey = document.getElementById('apiKey').value.trim();
  const mockAi = document.getElementById('mockAiToggle').checked;

  if (!formUrl) {
    alert('Please enter a valid Google Form URL.');
    return;
  }

  saveApiKey(apiKey);
  resetBatchUI(count);
  setRunningState(true);
  updateStepper('fetching');

  appendLog('info', `Starting batch request for ${count} submissions to: ${formUrl}`);

  try {
    const res = await fetch(`${API_BASE}/api/batch-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formUrl,
        count,
        userContext,
        apiKey,
        mockAi,
        minDelayMs: mockAi ? 300 : 2500,
        maxDelayMs: mockAi ? 700 : 5000,
      }),
    });

    const data = await res.json();
    if (!data.success) {
      throw new Error(data.error || 'Failed to initialize batch');
    }

    currentBatchId = data.batchId;
    appendLog('info', `Batch initialized with ID: ${currentBatchId}`);

    // Subscribe to SSE stream via EventSource
    connectBatchEventSource(currentBatchId);
  } catch (err) {
    appendLog('error', `Failed to start batch: ${err.message}`);
    updateBatchStatusBadge('error', 'Initialization Error');
    setRunningState(false);
  }
}

/**
 * Subscribe to EventSource stream
 */
function connectBatchEventSource(batchId) {
  if (eventSource) {
    eventSource.close();
  }

  eventSource = new EventSource(`${API_BASE}/api/stream-progress/${batchId}`);

  eventSource.addEventListener('init', (e) => {
    try {
      const data = JSON.parse(e.data);
      updateBatchProgress(data);
    } catch (err) {}
  });

  eventSource.addEventListener('log', (e) => {
    try {
      const data = JSON.parse(e.data);
      appendLog(data.level, data.message, data.timestamp);
      if (data.step) {
        updateStepper(data.step);
      }
    } catch (err) {}
  });

  eventSource.addEventListener('progress', (e) => {
    try {
      const data = JSON.parse(e.data);
      updateBatchProgress(data);
      if (data.currentResult) {
        addSubmissionToFeed(data.currentResult);
      }
    } catch (err) {}
  });

  eventSource.addEventListener('complete', (e) => {
    try {
      const data = JSON.parse(e.data);
      updateBatchProgress(data);
      updateStepper('completed');
      updateBatchStatusBadge('completed', 'Batch Completed');
      appendLog('success', `Batch complete! ${data.completed} succeeded, ${data.failed} failed.`);
    } catch (err) {}
    cleanUpBatchStream();
  });

  eventSource.addEventListener('stopped', (e) => {
    try {
      const data = JSON.parse(e.data);
      updateBatchProgress(data);
      updateBatchStatusBadge('stopped', 'Batch Cancelled');
      appendLog('warn', `Batch stopped by user. Total completed: ${data.completed}/${data.total}`);
    } catch (err) {}
    cleanUpBatchStream();
  });

  eventSource.addEventListener('error', (e) => {
    if (eventSource.readyState === EventSource.CLOSED) {
      cleanUpBatchStream();
    }
  });
}

function cleanUpBatchStream() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  setRunningState(false);
}

/**
 * Cancel / Stop Active Batch
 */
async function stopActiveBatch() {
  if (!currentBatchId) return;

  const btn = document.getElementById('stopBatchBtn');
  btn.disabled = true;
  btn.textContent = 'Stopping...';
  appendLog('warn', 'Sending stop request to backend...');

  try {
    await fetch(`${API_BASE}/api/batch-stop/${currentBatchId}`, {
      method: 'POST',
    });
  } catch (err) {
    appendLog('error', `Stop request failed: ${err.message}`);
  }
}

/**
 * Update Progress Bar and Counters
 */
function updateBatchProgress(data) {
  const total = data.total || 1;
  const completed = data.completed || 0;
  const failed = data.failed || 0;
  const processed = completed + failed;

  const pct = Math.min(Math.round((processed / total) * 100), 100);
  document.getElementById('progressBar').style.width = `${pct}%`;
  document.getElementById('progressCountLabel').textContent = `${processed} / ${total} (${pct}%)`;
  document.getElementById('progressSuccessLabel').textContent = completed;
  document.getElementById('progressFailedLabel').textContent = failed;

  if (data.status === 'running') {
    updateBatchStatusBadge('running', `Running (${processed}/${total})`);
  }
}

function updateBatchStatusBadge(status, text) {
  const badge = document.getElementById('batchStatusBadge');
  badge.textContent = text;

  switch (status) {
    case 'running':
      badge.className = 'text-xs px-2.5 py-0.5 rounded-full font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 animate-pulse';
      break;
    case 'completed':
      badge.className = 'text-xs px-2.5 py-0.5 rounded-full font-medium bg-emerald-50 text-emerald-700 border border-emerald-200';
      break;
    case 'stopped':
      badge.className = 'text-xs px-2.5 py-0.5 rounded-full font-medium bg-amber-50 text-amber-700 border border-amber-200';
      break;
    case 'error':
      badge.className = 'text-xs px-2.5 py-0.5 rounded-full font-medium bg-rose-50 text-rose-700 border border-rose-200';
      break;
    default:
      badge.className = 'text-xs px-2.5 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600 border border-slate-200';
      break;
  }
}

/**
 * Add completed submission card to the Live Feed and Selector
 */
function addSubmissionToFeed(subResult) {
  const feed = document.getElementById('batchSubmissionsFeed');
  const emptyState = document.getElementById('emptyFeedState');
  if (emptyState) emptyState.remove();

  batchSubmissions.push(subResult);
  const idx = batchSubmissions.length;
  document.getElementById('batchFeedCounter').textContent = `${idx} recorded`;

  // Update selector dropdown
  const selector = document.getElementById('submissionSelector');
  const opt = document.createElement('option');
  opt.value = String(idx - 1);
  opt.textContent = `Submission #${idx} (${subResult.personaSeed || 'Persona'})`;
  selector.appendChild(opt);

  if (subResult.questions && subResult.questions.length > 0) {
    cachedQuestions = subResult.questions;
  }
  renderResponseTable(cachedQuestions, subResult.answers, subResult.fillDetails);

  if (subResult.screenshotBase64) {
    const dataUrl = `data:image/png;base64,${subResult.screenshotBase64}`;
    document.getElementById('submissionScreenshot').src = dataUrl;
    document.getElementById('screenshotLink').href = dataUrl;
    document.getElementById('screenshotContainer').classList.remove('hidden');
  }

  // Build Feed Card
  const card = document.createElement('div');
  card.className = 'p-3 rounded-lg bg-white border border-slate-200 text-xs flex items-center justify-between gap-3 hover:border-slate-300 hover:shadow-xs transition cursor-pointer';
  card.onclick = () => {
    selector.value = String(idx - 1);
    switchDisplayedSubmission(idx - 1);
  };

  const statusPill = subResult.success
    ? '<span class="text-[10px] px-2 py-0.5 rounded font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">Success ✓</span>'
    : '<span class="text-[10px] px-2 py-0.5 rounded font-medium bg-rose-50 text-rose-700 border border-rose-200">Failed</span>';

  const previewSnippet = (subResult.answers || [])
    .slice(0, 2)
    .map((a) => `<span class="text-slate-600">${escapeHtml(Array.isArray(a.value) ? a.value.join(', ') : a.value)}</span>`)
    .join(' • ');

  card.innerHTML = `
    <div class="flex items-center space-x-3 overflow-hidden">
      <div class="w-6 h-6 rounded-md bg-slate-100 text-indigo-600 font-mono font-bold flex items-center justify-center shrink-0 text-xs">
        #${idx}
      </div>
      <div class="overflow-hidden">
        <div class="font-medium text-slate-800 truncate">
          ${escapeHtml(subResult.personaSeed || 'Human Persona')}
        </div>
        <div class="text-[11px] text-slate-500 truncate mt-0.5">
          ${previewSnippet || 'Answers recorded'}
        </div>
      </div>
    </div>
    <div class="shrink-0 flex items-center space-x-2">
      ${statusPill}
    </div>
  `;

  feed.insertBefore(card, feed.firstChild);
}

function switchDisplayedSubmission(val) {
  if (val === 'latest') {
    if (batchSubmissions.length > 0) {
      const last = batchSubmissions[batchSubmissions.length - 1];
      renderResponseTable(cachedQuestions, last.answers, last.fillDetails);
    }
  } else {
    const index = parseInt(val, 10);
    if (batchSubmissions[index]) {
      const sub = batchSubmissions[index];
      renderResponseTable(cachedQuestions, sub.answers, sub.fillDetails);
    }
  }
}

/**
 * Parse Only handler
 */
async function startParseOnly() {
  if (isRunning) return;

  const formUrl = document.getElementById('formUrl').value.trim();
  if (!formUrl) {
    alert('Please enter a valid Google Form URL.');
    return;
  }

  setRunningState(true);
  updateStepper('parsing');
  appendLog('info', `Extracting questions from ${formUrl}...`);

  try {
    const res = await fetch(`${API_BASE}/api/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formUrl }),
    });
    const data = await res.json();

    if (!data.success) {
      throw new Error(data.error || 'Extraction failed');
    }

    cachedQuestions = data.questions;
    appendLog('success', `Found ${data.questionsCount} questions.`);
    renderResponseTable(cachedQuestions, [], []);
    updateStepper('idle');
  } catch (err) {
    appendLog('error', `Extraction error: ${err.message}`);
    updateStepper('idle');
  } finally {
    setRunningState(false);
  }
}

/**
 * Render Question & Response review table
 */
function renderResponseTable(questions = [], answers = [], fillDetails = []) {
  const tbody = document.getElementById('responseTableBody');

  if (!questions || questions.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-8 text-slate-400">No questions found.</td></tr>`;
    return;
  }

  tbody.innerHTML = '';

  questions.forEach((q, idx) => {
    const answerObj = answers.find((a) => a.id === q.id) || answers[idx];
    const fillDetail = fillDetails.find((f) => f.id === q.id) || fillDetails[idx];

    let answerVal = answerObj ? answerObj.value : '<span class="text-slate-400 italic">Pending</span>';
    if (Array.isArray(answerVal)) {
      answerVal = answerVal.map((v) => `<span class="inline-block bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[11px] mr-1 border border-slate-200">${escapeHtml(v)}</span>`).join('');
    } else if (answerObj) {
      answerVal = escapeHtml(String(answerVal));
    }

    let statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">Pending</span>';
    if (fillDetail) {
      if (fillDetail.status === 'filled') {
        statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">Filled ✓</span>';
      } else if (fillDetail.status === 'skipped') {
        statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">Skipped</span>';
      } else if (fillDetail.status === 'error') {
        statusBadge = '<span class="px-2 py-0.5 rounded text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-200">Error</span>';
      }
    }

    const optionsStr = (q.options && q.options.length > 0)
      ? q.options.map((opt) => `<span class="inline-block bg-slate-100 border border-slate-200 text-slate-600 px-1.5 py-0.5 rounded text-[10px] mr-1 mb-1 font-mono">${escapeHtml(opt)}</span>`).join('')
      : '<span class="text-slate-400 italic">None (Freeform)</span>';

    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-50/60 transition';
    tr.innerHTML = `
      <td class="py-3 px-4 font-mono text-slate-400">${idx + 1}</td>
      <td class="py-3 px-4 font-medium text-slate-900">
        <div class="flex items-center gap-1.5">
          <span>${escapeHtml(q.title)}</span>
          ${q.required ? '<span class="text-rose-500 font-bold" title="Required">*</span>' : ''}
        </div>
        ${q.description ? `<p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(q.description)}</p>` : ''}
      </td>
      <td class="py-3 px-4">
        <span class="inline-block px-2 py-0.5 rounded text-[10px] font-mono border uppercase tracking-wider bg-slate-100 text-slate-700 border-slate-200 font-medium">
          ${escapeHtml(q.type)}
        </span>
      </td>
      <td class="py-3 px-4 max-w-xs">${optionsStr}</td>
      <td class="py-3 px-4 text-slate-800 font-mono text-xs font-medium">${answerVal}</td>
      <td class="py-3 px-4">${statusBadge}</td>
    `;
    tbody.appendChild(tr);
  });
}

function resetBatchUI(total) {
  batchSubmissions = [];
  document.getElementById('batchSubmissionsFeed').innerHTML = `
    <div id="emptyFeedState" class="py-16 text-center text-slate-400">
      <svg class="w-8 h-8 mx-auto mb-2 text-slate-300 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
      <p class="text-xs">Submissions in progress...</p>
    </div>
  `;
  document.getElementById('batchFeedCounter').textContent = '0 recorded';
  document.getElementById('progressBar').style.width = '0%';
  document.getElementById('progressCountLabel').textContent = `0 / ${total} (0%)`;
  document.getElementById('progressSuccessLabel').textContent = '0';
  document.getElementById('progressFailedLabel').textContent = '0';

  const selector = document.getElementById('submissionSelector');
  selector.innerHTML = '<option value="latest">Latest Completed</option>';
}

function setRunningState(running) {
  isRunning = running;
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBatchBtn');
  const parseBtn = document.getElementById('parseOnlyBtn');

  if (running) {
    startBtn.disabled = true;
    parseBtn.disabled = true;
    startBtn.classList.add('opacity-50', 'cursor-not-allowed');

    stopBtn.disabled = false;
    stopBtn.classList.remove('hidden');
    stopBtn.textContent = 'Cancel / Stop Batch';
  } else {
    startBtn.disabled = false;
    parseBtn.disabled = false;
    startBtn.classList.remove('opacity-50', 'cursor-not-allowed');

    stopBtn.classList.add('hidden');
    stopBtn.disabled = true;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
