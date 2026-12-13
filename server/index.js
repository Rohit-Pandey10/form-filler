const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const crypto = require('crypto');
const uuidv4 = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36));
const { Groq } = require('groq-sdk');

// Load environment variables from .env
dotenv.config();

const isServerless = Boolean(process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT);
const DEFAULT_SERVER_GROQ_KEY = process.env.GROQ_API_KEY?.trim() || null;

let chromium = null;
if (!isServerless) {
  try {
    const pw = 'playwright';
    chromium = require(pw).chromium;
  } catch (_) {
    // Graceful fallback when Chromium is not available
  }
}

const {
  runFormAutomation,
  runBatchFormAutomation,
  extractFormQuestions,
  extractFormQuestionsHttp,
  executeSubmission,
} = require('./services/formAutomation');
const { detectIdentityFields } = require('./services/groqService');
const quotaService = require('./services/quotaService');

const app = express();
const PORT = process.env.PORT || 3000;

// Serverless / Vercel path rewrite middleware
app.use((req, res, next) => {
  if (req.url.startsWith('/.netlify/functions/api')) {
    req.url = req.url.replace('/.netlify/functions/api', '/api');
    if (req.url === '/api') req.url = '/';
  } else if (req.url.startsWith('/api/index.js')) {
    const urlObj = new URL(req.url, 'http://localhost');
    const pathParam = urlObj.searchParams.get('path');
    if (pathParam) {
      req.url = '/api/' + pathParam;
    } else {
      req.url = req.url.replace('/api/index.js', '') || '/';
      if (!req.url.startsWith('/api')) {
        req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
      }
    }
  }

  // Alias known direct endpoints like /health, /models to /api/health, /api/models
  const pathname = req.url.split('?')[0];
  const knownApiRoutes = [
    '/health',
    '/models',
    '/parse-form',
    '/start-batch',
    '/submit-single',
    '/usage',
    '/active-batch',
    '/validate-key',
    '/preview-sample',
  ];
  if (knownApiRoutes.includes(pathname)) {
    req.url = '/api' + req.url;
  }

  next();
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Client tracking middleware (UUID in localStorage / Cookie / Header + IP counter)
app.use((req, res, next) => {
  let clientId = req.headers['x-client-id'];
  if (!clientId && req.headers.cookie) {
    const match = req.headers.cookie.match(/clientId=([^;]+)/);
    if (match) clientId = match[1];
  }
  if (!clientId) {
    clientId = uuidv4();
    res.setHeader('Set-Cookie', `clientId=${clientId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=315360000`);
  }
  req.clientId = clientId;
  const forwarded = req.headers['x-forwarded-for'];
  req.clientIp = (forwarded ? String(forwarded).split(',')[0].trim() : null) || req.ip || req.socket?.remoteAddress || '127.0.0.1';
  next();
});

// Serve frontend static assets (checks public first for Vercel, client as fallback)
const staticDir = fs.existsSync(path.join(__dirname, '../public'))
  ? path.join(__dirname, '../public')
  : path.join(__dirname, '../client');
app.use(express.static(staticDir));

/**
 * In-Memory Batch State Manager
 * Key: batchId -> Value: { id, total, completed, failed, status, logs, results, aborted, paused, clients: Set<res> }
 */
const batches = new Map();

function getBatchCounters(batch) {
  let completed = 0;
  let failed = 0;
  if (batch.respondents && Array.isArray(batch.respondents)) {
    for (const r of batch.respondents) {
      if (r.status === 'done') completed++;
      else if (r.status === 'failed') failed++;
    }
  } else if (batch.results && Array.isArray(batch.results)) {
    for (const r of batch.results) {
      if (r.status === 'done' || r.success === true) completed++;
      else if (r.status === 'failed' || r.success === false) failed++;
    }
  } else {
    completed = batch.completed || 0;
    failed = batch.failed || 0;
  }
  const total = batch.total || 0;
  const processed = Math.min(completed + failed, total);
  const remaining = Math.max(0, total - processed);
  return { completed, failed, processed, remaining };
}

function broadcastToBatch(batch, eventName, data) {
  batch.seq = (batch.seq || 0) + 1;
  if (data && typeof data === 'object') {
    data.seq = batch.seq;
  }
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  batch.clients.forEach((clientRes) => {
    try {
      clientRes.write(payload);
    } catch (e) {
      batch.clients.delete(clientRes);
    }
  });
}

function addBatchLog(batch, level, message, step = null) {
  const logEntry = {
    id: uuidv4(),
    timestamp: new Date().toISOString(),
    level,
    message,
    step,
  };
  batch.logs.push(logEntry);
  if (batch.logs.length > 300) {
    batch.logs.shift(); // retain last 300 logs
  }
  broadcastToBatch(batch, 'log', logEntry);
}

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    groqConfigured: Boolean(DEFAULT_SERVER_GROQ_KEY),
    nodeVersion: process.version,
    activeBatches: batches.size,
    serverless: isServerless,
    timestamp: new Date().toISOString(),
  });
});

/**
 * Quota Usage Endpoint
 * The 200 quota limit applies ONLY when using the default server API key.
 * If the user provides their own Groq API key via X-Groq-Key, submissions are UNLIMITED.
 */
app.get('/api/usage', (req, res) => {
  const clientId = req.headers['x-client-id'] || req.clientId;
  const userKey = (req.headers['x-groq-key'] || '').trim() || null;
  const usage = quotaService.getUsage(clientId, req.clientIp);
  const isUnlimited = Boolean(userKey);
  res.json({
    clientId,
    ...usage,
    hasUserKey: isUnlimited,
    isUnlimited,
  });
});

/**
 * Validate Groq API Key
 * Never logs the key. Makes a cheap Groq models list call.
 */
app.post('/api/validate-key', async (req, res) => {
  const apiKey = req.headers['x-groq-key'] || req.body.apiKey;
  if (!apiKey || typeof apiKey !== 'string' || !apiKey.trim()) {
    return res.status(400).json({ valid: false, status: 'Invalid key', error: 'No API key provided.' });
  }

  try {
    const groq = new Groq({ apiKey: apiKey.trim() });
    await groq.models.list();
    return res.json({ valid: true, status: 'Valid' });
  } catch (err) {
    const msg = (err.message || '').toLowerCase();
    const status = err.status || (err.error && err.error.code) || '';

    if (status === 401 || msg.includes('401') || msg.includes('invalid') || msg.includes('unauthorized')) {
      return res.json({ valid: false, status: 'Invalid key', error: 'Invalid API key.' });
    }
    if (status === 429 || msg.includes('429') || msg.includes('rate limit')) {
      return res.json({ valid: false, status: 'Rate limited', error: 'Groq rate limit reached.' });
    }
    return res.json({ valid: false, status: 'Invalid key', error: err.message || 'Validation failed.' });
  }
});

/**
 * Endpoint: Parse questions only (for preview or manual review before filling)
 * Both /api/parse and /api/parse-form are supported.
 */
async function handleParseForm(req, res) {
  const { formUrl } = req.body;
  if (!formUrl) {
    return res.status(400).json({ error: 'formUrl is required.' });
  }

  // 1. Fast HTTP & Cheerio extraction (Netlify & Serverless compatible, <300ms)
  try {
    const httpParsed = await extractFormQuestionsHttp(formUrl);
    if (httpParsed && httpParsed.questions && httpParsed.questions.length > 0) {
      const hasIdentityFields = detectIdentityFields(httpParsed.questions);
      return res.json({
        success: true,
        questionsCount: httpParsed.questions.length,
        questions: httpParsed.questions,
        hasIdentityFields,
        formTitle: httpParsed.title || 'Google Form Survey',
        method: 'HTTP',
      });
    }
  } catch (httpErr) {
    console.log('HTTP parse note:', httpErr.message, '- falling back to browser if available');
  }

  // 2. Playwright fallback if available
  if (!chromium) {
    return res.status(400).json({
      error: 'Could not extract questions from form via HTTP, and browser automation is not supported in this serverless environment.',
    });
  }

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-blink-features=AutomationControlled', '--no-sandbox'],
    });
    const page = await browser.newPage();
    await page.goto(formUrl, { waitUntil: 'networkidle', timeout: 30000 });
    const questions = await extractFormQuestions(page);

    const formTitle = await page.evaluate(() => {
      const el = document.querySelector('div[role="heading"], h1, .header-title, .freebirdFormviewerViewHeaderTitle, .M7eMe');
      return el ? el.textContent.trim().replace(/\s+/g, ' ') : '';
    });

    const hasIdentityFields = detectIdentityFields(questions);

    return res.json({
      success: true,
      questionsCount: questions.length,
      questions,
      hasIdentityFields,
      formTitle: formTitle || 'Google Form Survey',
      method: 'Browser',
    });
  } catch (err) {
    console.error('Extraction error:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

app.post('/api/parse', handleParseForm);
app.post('/api/parse-form', handleParseForm);

/**
 * Endpoint: Get candidate Groq models.
 */
app.get('/api/models', (req, res) => {
  res.json({
    primary: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
    models: [
      { id: 'openai/gpt-oss-20b', name: 'GPT-OSS 20B (Fast & Reliable)' },
      { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant (Ultra-Fast)' },
      { id: 'qwen/qwen3.8-27b', name: 'Qwen 2.5 32B / 27B (High Quality)' },
      { id: 'openai/gpt-oss-120b', name: 'GPT-OSS 120B (Deep Reasoning)' },
      { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile' },
    ],
  });
});

/**
 * Endpoint: Start a bulk submission batch (1 to 50 responses).
 * Supports both /api/batch-start and /api/start-batch.
 */
async function handleBatchStart(req, res) {
  const {
    formUrl,
    count = 5,
    userContext = '',
    mockAi = false,
    dryRun = false,
    model = null,
    minDelayMs = 3000,
    maxDelayMs = 7000,
    regionFlavor = 'india',
    hinglishLevel = 'off',
    ageRange = [18, 45],
    archetypeWeights = null,
    chaos = 25,
    cachedQuestions = null,
  } = req.body;

  if (!formUrl) {
    return res.status(400).json({ error: 'formUrl is required.' });
  }

  // Precedence: User-provided key (X-Groq-Key or req.body.apiKey) is first preference, fallback to default server key
  const userKey = (req.headers['x-groq-key'] || req.body.apiKey || '').trim() || null;
  const effectiveKey = userKey || DEFAULT_SERVER_GROQ_KEY;
  const isUsingUserKey = Boolean(userKey);

  const isDryRun = Boolean(dryRun);
  let numResponses = Math.max(parseInt(count, 10) || 1, 1);

  if (isDryRun) {
    // Dry runs capped at 10 per batch and do not count against quota
    numResponses = Math.min(numResponses, 10);
  } else {
    numResponses = Math.min(numResponses, 50);
  }

  const clientId = req.headers['x-client-id'] || req.clientId;
  const clientIp = req.clientIp;

  const useMock = mockAi === true || mockAi === 'true' || (!effectiveKey && mockAi !== false);

  if (!effectiveKey && !useMock && !isDryRun) {
    return res.status(400).json({
      error: 'no_api_key',
      message: 'No Groq API key configured. Please set GROQ_API_KEY on the server or supply your own key in the UI Settings.',
    });
  }

  // The 400 quota limit applies ONLY when using the default server API key.
  // When the user provides their own key (BYO key), submissions are UNLIMITED.
  const requiresQuota = !isDryRun && !isUsingUserKey;

  if (requiresQuota) {
    const reservation = quotaService.reserve(clientId, clientIp, numResponses);
    if (!reservation.allowed) {
      return res.status(429).json({
        error: 'quota_exceeded',
        message: `Default server quota exceeded (400 responses max). You have ${reservation.remaining} responses remaining. Enter your own Groq API key in Settings for unlimited responses!`,
        used: reservation.used,
        limit: reservation.limit,
        remaining: reservation.remaining,
      });
    }
  }

  const batchId = uuidv4();
  let committedCount = 0;
  const reservedCount = requiresQuota ? numResponses : 0;

  const respondents = Array.from({ length: numResponses }, (_, i) => ({
    index: i,
    idempotencyKey: `${batchId}:${i}`,
    status: 'queued',
    submitted: false,
    attempts: [],
    respondentName: `Respondent #${i + 1}`,
    durationMs: 0,
    answers: [],
  }));

  const batchState = {
    id: batchId,
    formUrl,
    total: numResponses,
    completed: 0,
    failed: 0,
    processed: 0,
    remaining: numResponses,
    status: 'running',
    paused: false,
    dryRun: isDryRun,
    logs: [],
    results: [],
    respondents,
    seq: 0,
    aborted: false,
    clients: new Set(),
    createdAt: new Date().toISOString(),
    clientId,
    clientIp,
    options: {
      count: numResponses,
      userContext,
      dryRun: isDryRun,
      model,
      regionFlavor,
      hinglishLevel,
      ageRange,
      chaos,
    },
  };

  batches.set(batchId, batchState);

  // Background batch execution
  (async () => {
    try {
      const modeTag = isDryRun ? '[DRY RUN] ' : '';
      addBatchLog(batchState, 'info', `${modeTag}Batch initialized for ${numResponses} responses.`, 'fetching');

      await runBatchFormAutomation({
        batchId,
        formUrl,
        count: numResponses,
        userContext,
        apiKey: effectiveKey,
        mockAi: useMock,
        minDelayMs: parseInt(minDelayMs, 10) || 3000,
        maxDelayMs: parseInt(maxDelayMs, 10) || 7000,
        dryRun: isDryRun,
        model: model || process.env.GROQ_MODEL || null,
        advanced: {
          regionFlavor,
          hinglishLevel,
          ageRange,
          archetypeWeights,
          chaos: parseInt(chaos, 10) || 25,
        },
        cachedQuestions,
        isAborted: () => batchState.aborted,
        isPaused: () => batchState.paused,
        onLog: (level, msg, step) => addBatchLog(batchState, level, msg, step),
        onProgress: (progress) => {
          if (progress.records && Array.isArray(progress.records)) {
            batchState.respondents = progress.records;
          } else if (progress.currentResult && typeof progress.currentResult.index === 'number') {
            batchState.respondents[progress.currentResult.index] = progress.currentResult;
          }

          const counters = getBatchCounters(batchState);
          batchState.completed = counters.completed;
          batchState.failed = counters.failed;
          batchState.processed = counters.processed;
          batchState.remaining = counters.remaining;
          batchState.results = batchState.respondents.filter((r) => r.status === 'done' || r.status === 'failed');

          if (progress.status) batchState.status = progress.status;
          if (batchState.processed >= batchState.total && batchState.status === 'running') {
            batchState.status = 'completed';
          }

          if (progress.currentResult) {
            // Quota: Only live submissions using the default server API key count against the 400 quota
            if (requiresQuota && progress.currentResult.status === 'done' && !progress.currentResult._quotaCommitted) {
              progress.currentResult._quotaCommitted = true;
              committedCount++;
              quotaService.commit(clientId, clientIp, 1);
            }
          }

          broadcastToBatch(batchState, 'progress', {
            batchId,
            iteration: progress.iteration,
            total: batchState.total,
            completed: batchState.completed,
            failed: batchState.failed,
            processed: batchState.processed,
            remaining: batchState.remaining,
            records: batchState.respondents,
            status: batchState.status,
            paused: batchState.paused,
            dryRun: batchState.dryRun,
            currentResult: progress.currentResult || null,
            isFinal: progress.isFinal || batchState.processed >= batchState.total,
          });
        },
      });

      const finalCounters = getBatchCounters(batchState);
      batchState.completed = finalCounters.completed;
      batchState.failed = finalCounters.failed;
      batchState.processed = finalCounters.processed;
      batchState.remaining = finalCounters.remaining;

      if (!batchState.aborted && batchState.status !== 'stopped') {
        batchState.status = 'completed';
      }
      broadcastToBatch(batchState, 'complete', {
        batchId,
        total: batchState.total,
        completed: batchState.completed,
        failed: batchState.failed,
        processed: batchState.processed,
        remaining: batchState.remaining,
        status: batchState.status,
        dryRun: batchState.dryRun,
        records: batchState.respondents,
        results: batchState.respondents,
      });
    } catch (err) {
      console.error(`Batch ${batchId} failed:`, err);
      batchState.status = 'error';
      addBatchLog(batchState, 'error', `Batch unhandled error: ${err.message}`);
      broadcastToBatch(batchState, 'error', { batchId, error: err.message });
    } finally {
      // Release any uncommitted reservation back to quota
      if (requiresQuota && reservedCount > committedCount) {
        quotaService.release(clientId, clientIp, reservedCount - committedCount);
      }
    }
  })();

  return res.json({
    success: true,
    batchId,
    total: numResponses,
    status: 'running',
    dryRun: isDryRun,
    streamUrl: `/api/stream-progress/${batchId}`,
  });
}

app.post('/api/batch-start', handleBatchStart);
app.post('/api/start-batch', handleBatchStart);

/**
 * Endpoint: Submit a single response (used for client-orchestrated or serverless execution).
 * Supports Netlify Functions without timeouts, lost SSE, or frozen background loops.
 */
app.post('/api/submit-single', async (req, res) => {
  const {
    formUrl,
    iterationIndex = 0,
    total = 1,
    userContext = '',
    mockAi = false,
    dryRun = false,
    model = null,
    regionFlavor = 'india',
    hinglishLevel = 'off',
    ageRange = [18, 45],
    archetypeWeights = null,
    chaos = 25,
    cachedQuestions = null,
  } = req.body;

  if (!formUrl) {
    return res.status(400).json({ error: 'formUrl is required.' });
  }

  const clientId = req.headers['x-client-id'] || req.cookies?.form_filler_client_id || 'anonymous';
  const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || '127.0.0.1';
  const userKey = (req.headers['x-groq-key'] || req.body.apiKey || '').trim() || null;
  const effectiveKey = userKey || DEFAULT_SERVER_GROQ_KEY;
  const isUsingUserKey = Boolean(userKey);

  const isDryRun = Boolean(dryRun);
  const requiresQuota = !isDryRun && !isUsingUserKey;
  const useMock = mockAi === true || mockAi === 'true' || (!effectiveKey && mockAi !== false);

  if (!effectiveKey && !useMock && !isDryRun) {
    return res.status(400).json({
      error: 'no_api_key',
      message: 'No Groq API key configured. Please set GROQ_API_KEY on the server or supply your own key in the UI Settings.',
    });
  }

  if (requiresQuota) {
    const reservation = quotaService.reserve(clientId, clientIp, 1);
    if (!reservation.allowed) {
      return res.status(429).json({
        error: 'quota_exceeded',
        message: `Default server quota exceeded (400 responses max). You have ${reservation.remaining} responses remaining. Enter your own Groq API key in Settings for unlimited responses!`,
        used: reservation.used,
        limit: reservation.limit,
        remaining: reservation.remaining,
      });
    }
  }

  let questions = cachedQuestions;
  if (!questions || questions.length === 0) {
    try {
      const parsed = await extractFormQuestionsHttp(formUrl);
      questions = parsed.questions;
    } catch (e) {
      return res.status(400).json({ error: 'Could not extract questions from form.' });
    }
  }

  const logs = [];
  const onLog = (level, msg, step) => {
    logs.push({
      id: uuidv4(),
      timestamp: new Date().toLocaleTimeString(),
      level,
      message: msg,
      step,
    });
  };

  try {
    const result = await executeSubmission({
      browser: null, // Direct HTTP submission or Dry-Run simulation
      formUrl,
      iterationIndex: parseInt(iterationIndex, 10) || 0,
      total: parseInt(total, 10) || 1,
      userContext,
      apiKey: effectiveKey,
      mockAi: useMock,
      questionsCache: questions,
      alreadyUsed: [],
      dryRun: isDryRun,
      model: model || process.env.GROQ_MODEL || null,
      advanced: {
        regionFlavor,
        hinglishLevel,
        ageRange,
        archetypeWeights,
        chaos: parseInt(chaos, 10) || 25,
      },
      onLog,
      isAborted: () => false,
      isPaused: () => false,
    });

    if (requiresQuota && result.success) {
      quotaService.commit(clientId, clientIp, 1);
    }

    const currentUsage = quotaService.getUsage(clientId, clientIp);

    return res.json({
      success: true,
      result,
      logs,
      usage: currentUsage,
    });
  } catch (err) {
    console.error('submit-single error:', err);
    if (!isDryRun) {
      quotaService.release(clientId, clientIp, 1);
    }
    return res.status(500).json({
      success: false,
      error: err.message,
      logs,
    });
  }
});

/**
 * SSE Endpoint: Stream real-time progress and logs for a batch.
 */
app.get('/api/stream-progress/:batchId', (req, res) => {
  const { batchId } = req.params;
  const batch = batches.get(batchId);

  if (!batch) {
    return res.status(404).json({ error: `Batch '${batchId}' not found.` });
  }

  // Setup SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  batch.clients.add(res);

  // Send initial snapshot
  const counters = getBatchCounters(batch);
  const initialPayload = {
    batchId,
    status: batch.status,
    paused: Boolean(batch.paused),
    dryRun: Boolean(batch.dryRun),
    total: batch.total,
    completed: counters.completed,
    failed: counters.failed,
    processed: counters.processed,
    remaining: counters.remaining,
    seq: batch.seq || 0,
    createdAt: batch.createdAt,
    records: batch.respondents || batch.results,
    logs: batch.logs,
    results: batch.respondents || batch.results,
  };
  res.write(`event: init\ndata: ${JSON.stringify(initialPayload)}\n\n`);

  if (batch.status === 'completed' || batch.status === 'stopped' || batch.status === 'error') {
    res.write(`event: complete\ndata: ${JSON.stringify(initialPayload)}\n\n`);
  }

  // Server heartbeat comment every 15s to keep connection alive
  const heartbeatInterval = setInterval(() => {
    try {
      res.write(':\n\n');
    } catch (e) {
      clearInterval(heartbeatInterval);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeatInterval);
    batch.clients.delete(res);
  });
});

/**
 * Pause batch handler
 */
function handlePause(req, res) {
  const { batchId } = req.params;
  const batch = batches.get(batchId);

  if (!batch) {
    return res.status(404).json({ error: `Batch '${batchId}' not found.` });
  }

  batch.paused = true;
  batch.status = 'paused';
  addBatchLog(batch, 'warn', 'Batch paused by user.');
  const pauseCounters = getBatchCounters(batch);
  broadcastToBatch(batch, 'paused', {
    batchId,
    status: 'paused',
    completed: pauseCounters.completed,
    failed: pauseCounters.failed,
    processed: pauseCounters.processed,
    remaining: pauseCounters.remaining,
    total: batch.total,
  });

  return res.json({ success: true, status: 'paused', batchId });
}

app.post('/api/pause-batch/:batchId', handlePause);
app.post('/api/batch-pause/:batchId', handlePause);

/**
 * Resume batch handler
 */
function handleResume(req, res) {
  const { batchId } = req.params;
  const batch = batches.get(batchId);

  if (!batch) {
    return res.status(404).json({ error: `Batch '${batchId}' not found.` });
  }

  batch.paused = false;
  batch.status = 'running';
  addBatchLog(batch, 'info', 'Batch resumed by user.');
  const resumeCounters = getBatchCounters(batch);
  broadcastToBatch(batch, 'resumed', {
    batchId,
    status: 'running',
    completed: resumeCounters.completed,
    failed: resumeCounters.failed,
    processed: resumeCounters.processed,
    remaining: resumeCounters.remaining,
    total: batch.total,
  });

  return res.json({ success: true, status: 'running', batchId });
}

app.post('/api/resume-batch/:batchId', handleResume);
app.post('/api/batch-resume/:batchId', handleResume);

/**
 * Cancel / Stop batch handler
 */
function handleStop(req, res) {
  const { batchId } = req.params;
  const batch = batches.get(batchId);

  if (!batch) {
    return res.status(404).json({ error: `Batch '${batchId}' not found.` });
  }

  batch.aborted = true;
  batch.paused = false;
  batch.status = 'stopped';
  addBatchLog(batch, 'warn', 'Cancel request received. Aborting remaining submissions...');
  const stopCounters = getBatchCounters(batch);
  broadcastToBatch(batch, 'stopped', {
    batchId,
    completed: stopCounters.completed,
    failed: stopCounters.failed,
    processed: stopCounters.processed,
    remaining: stopCounters.remaining,
    total: batch.total,
    status: 'stopped',
  });

  return res.json({
    success: true,
    message: 'Batch cancellation requested.',
    status: 'stopped',
  });
}

app.post('/api/batch-stop/:batchId', handleStop);
app.post('/api/stop-batch/:batchId', handleStop);

/**
 * Endpoint: Get currently active/running batch.
 */
app.get('/api/active-batch', (req, res) => {
  for (const [id, batch] of batches.entries()) {
    if (batch.status === 'running' || batch.status === 'paused') {
      const counters = getBatchCounters(batch);
      return res.json({
        active: true,
        batchId: id,
        id,
        formUrl: batch.formUrl,
        total: batch.total,
        completed: counters.completed,
        failed: counters.failed,
        processed: counters.processed,
        remaining: counters.remaining,
        status: batch.status,
        paused: Boolean(batch.paused),
        dryRun: Boolean(batch.dryRun),
        createdAt: batch.createdAt,
        records: batch.respondents || batch.results,
      });
    }
  }
  return res.json({ active: false });
});

/**
 * Endpoint: Get batch status snapshot.
 */
app.get('/api/batch-status/:batchId', (req, res) => {
  const { batchId } = req.params;
  const batch = batches.get(batchId);

  if (!batch) {
    return res.status(404).json({ error: `Batch '${batchId}' not found.` });
  }

  const counters = getBatchCounters(batch);
  const records = batch.respondents || batch.results;
  return res.json({
    batchId,
    status: batch.status,
    paused: Boolean(batch.paused),
    total: batch.total,
    completed: counters.completed,
    failed: counters.failed,
    processed: counters.processed,
    remaining: counters.remaining,
    seq: batch.seq || 0,
    createdAt: batch.createdAt,
    records,
    logsCount: batch.logs.length,
    resultsCount: records.length,
    results: records,
    logs: batch.logs,
  });
});

/**
 * Endpoint: Single parse-and-fill for backward compatibility.
 */
app.all('/api/parse-and-fill', async (req, res) => {
  const isStream = req.query.stream === 'true' || req.headers.accept?.includes('text/event-stream');
  const payload = req.method === 'POST' ? req.body : req.query;

  const {
    formUrl,
    userContext,
    apiKey,
    mockAi = false,
  } = payload;

  if (!formUrl) {
    return res.status(400).json({ error: 'formUrl is required.' });
  }

  const effectiveKey = (req.headers['x-groq-key'] || apiKey || '').trim() || DEFAULT_SERVER_GROQ_KEY;
  const useMock = mockAi === true || mockAi === 'true' || (!effectiveKey && mockAi !== false);

  if (!effectiveKey && !useMock) {
    return res.status(400).json({
      error: 'GROQ_API_KEY is not configured on the server. Please set GROQ_API_KEY, supply your own key in the UI, or enable Demo / Mock Mode.',
    });
  }

  if (isStream) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event, data) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const onLog = (level, message, step = null) => {
      sendEvent('log', {
        id: uuidv4(),
        timestamp: new Date().toLocaleTimeString(),
        level,
        message,
        step,
      });
    };

    try {
      sendEvent('start', { message: 'Initiating form auto-filler pipeline', formUrl });

      const result = await runFormAutomation({
        formUrl,
        userContext,
        apiKey: effectiveKey,
        mockAi: useMock,
        onLog,
      });

      sendEvent('complete', result);
      res.end();
    } catch (err) {
      console.error('Pipeline error:', err);
      sendEvent('error', { error: err.message });
      res.end();
    }
  } else {
    try {
      const logs = [];
      const onLog = (level, message, step = null) => {
        logs.push({
          timestamp: new Date().toLocaleTimeString(),
          level,
          message,
          step,
        });
      };

      const result = await runFormAutomation({
        formUrl,
        userContext,
        apiKey: effectiveKey,
        mockAi: useMock,
        onLog,
      });

      return res.json({ ...result, logs });
    } catch (err) {
      console.error('Pipeline error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }
});

// Serve the mock form endpoint for instant local end-to-end verification
app.get('/mock-form', (req, res) => {
  res.sendFile(path.join(__dirname, '../test/mock-form.html'));
});

app.get('/no-identity-form', (req, res) => {
  res.sendFile(path.join(__dirname, '../test/no-identity-form.html'));
});

// Catch-all route to serve SPA or return 404 in serverless
app.use((req, res) => {
  const publicIndex = path.join(__dirname, '../public/index.html');
  const clientIndex = path.join(__dirname, '../client/index.html');

  if (fs.existsSync(publicIndex)) {
    return res.sendFile(publicIndex);
  }
  if (fs.existsSync(clientIndex)) {
    return res.sendFile(clientIndex);
  }

  // In Vercel serverless functions, static HTML is served by CDN.
  // Return clean JSON instead of crashing with ENOENT.
  res.status(404).json({
    error: 'not_found',
    message: `Cannot ${req.method} ${req.url}`,
    serverless: isServerless,
  });
});

// Global Express error handler
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  if (res.headersSent) {
    return next(err);
  }
  res.status(500).json({
    error: 'server_error',
    message: err.message || 'Internal Server Error',
    serverless: isServerless,
  });
});

// Start server (only when not in test or serverless environment)
if (process.env.NODE_ENV !== 'test' && !isServerless) {
  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`  AI Google Form Auto-Filler running at: http://localhost:${PORT}`);
    console.log(`  Mock Form for testing available at:   http://localhost:${PORT}/mock-form`);
    console.log(`  Groq API Key: ${process.env.GROQ_API_KEY ? 'CONFIGURED (Ready)' : 'NOT SET (Pass in UI or enable Mock Mode)'}`);
    console.log(`=======================================================`);
  });
}

module.exports = app;
