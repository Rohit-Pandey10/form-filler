const express = require('express');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');
const { v4: uuidv4 } = require('uuid');

// Load environment variables from .env
dotenv.config();

const {
  runFormAutomation,
  runBatchFormAutomation,
  extractFormQuestions,
} = require('./services/formAutomation');
const { chromium } = require('playwright');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve frontend static assets
app.use(express.static(path.join(__dirname, '../client')));

/**
 * In-Memory Batch State Manager
 * Key: batchId -> Value: { id, total, completed, failed, status, logs, results, aborted, clients: Set<res> }
 */
const batches = new Map();

function broadcastToBatch(batch, eventName, data) {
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
    timestamp: new Date().toLocaleTimeString(),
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
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    nodeVersion: process.version,
    activeBatches: batches.size,
    timestamp: new Date().toISOString(),
  });
});

/**
 * Endpoint: Parse questions only (for preview or manual review before filling)
 */
app.post('/api/parse', async (req, res) => {
  const { formUrl } = req.body;
  if (!formUrl) {
    return res.status(400).json({ error: 'formUrl is required.' });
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
    return res.json({ success: true, questionsCount: questions.length, questions });
  } catch (err) {
    console.error('Extraction error:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
});

/**
 * Endpoint: Start a bulk submission batch (1 to 50 responses).
 * Returns batchId immediately; client then subscribes to SSE stream via /api/stream-progress/:batchId.
 */
app.post('/api/batch-start', async (req, res) => {
  const {
    formUrl,
    count = 5,
    userContext = '',
    apiKey = null,
    mockAi = false,
    minDelayMs = 3000,
    maxDelayMs = 7000,
  } = req.body;

  if (!formUrl) {
    return res.status(400).json({ error: 'formUrl is required.' });
  }

  const numResponses = Math.min(Math.max(parseInt(count, 10) || 1, 1), 50);
  const hasKey = apiKey || process.env.GROQ_API_KEY;
  const useMock = mockAi === true || mockAi === 'true' || (!hasKey && mockAi !== false);

  if (!hasKey && !useMock) {
    return res.status(400).json({
      error: 'GROQ_API_KEY is not configured on the server. Please provide an API key or enable Mock Mode.',
    });
  }

  const batchId = uuidv4();
  const batchState = {
    id: batchId,
    formUrl,
    total: numResponses,
    completed: 0,
    failed: 0,
    status: 'running',
    logs: [],
    results: [],
    aborted: false,
    clients: new Set(),
    createdAt: Date.now(),
  };

  batches.set(batchId, batchState);

  // Kick off the background batch automation
  (async () => {
    try {
      addBatchLog(batchState, 'info', `Batch initialized for ${numResponses} responses.`, 'fetching');

      await runBatchFormAutomation({
        batchId,
        formUrl,
        count: numResponses,
        userContext,
        apiKey: apiKey || process.env.GROQ_API_KEY,
        mockAi: useMock,
        minDelayMs: parseInt(minDelayMs, 10) || 3000,
        maxDelayMs: parseInt(maxDelayMs, 10) || 7000,
        isAborted: () => batchState.aborted,
        onLog: (level, msg, step) => addBatchLog(batchState, level, msg, step),
        onProgress: (progress) => {
          batchState.completed = progress.completed;
          batchState.failed = progress.failed;
          if (progress.status) batchState.status = progress.status;
          if (progress.currentResult) {
            batchState.results.push(progress.currentResult);
          }

          broadcastToBatch(batchState, 'progress', {
            batchId,
            iteration: progress.iteration,
            total: batchState.total,
            completed: batchState.completed,
            failed: batchState.failed,
            status: batchState.status,
            currentResult: progress.currentResult || null,
            isFinal: progress.isFinal || false,
          });
        },
      });

      if (!batchState.aborted) {
        batchState.status = 'completed';
      }
      broadcastToBatch(batchState, 'complete', {
        batchId,
        total: batchState.total,
        completed: batchState.completed,
        failed: batchState.failed,
        status: batchState.status,
        results: batchState.results,
      });
    } catch (err) {
      console.error(`Batch ${batchId} failed:`, err);
      batchState.status = 'error';
      addBatchLog(batchState, 'error', `Batch unhandled error: ${err.message}`);
      broadcastToBatch(batchState, 'error', { batchId, error: err.message });
    }
  })();

  return res.json({
    success: true,
    batchId,
    total: numResponses,
    status: 'running',
    streamUrl: `/api/stream-progress/${batchId}`,
  });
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
  const initialPayload = {
    batchId,
    status: batch.status,
    total: batch.total,
    completed: batch.completed,
    failed: batch.failed,
    logs: batch.logs,
    results: batch.results,
  };
  res.write(`event: init\ndata: ${JSON.stringify(initialPayload)}\n\n`);

  // If already finished before client connected
  if (batch.status === 'completed' || batch.status === 'stopped' || batch.status === 'error') {
    res.write(`event: complete\ndata: ${JSON.stringify(initialPayload)}\n\n`);
  }

  req.on('close', () => {
    batch.clients.delete(res);
  });
});

/**
 * Endpoint: Cancel / Stop an active batch cleanly.
 */
app.post('/api/batch-stop/:batchId', (req, res) => {
  const { batchId } = req.params;
  const batch = batches.get(batchId);

  if (!batch) {
    return res.status(404).json({ error: `Batch '${batchId}' not found.` });
  }

  batch.aborted = true;
  batch.status = 'stopped';
  addBatchLog(batch, 'warn', 'Cancel request received. Aborting remaining submissions...');
  broadcastToBatch(batch, 'stopped', {
    batchId,
    completed: batch.completed,
    failed: batch.failed,
    total: batch.total,
    status: 'stopped',
  });

  return res.json({
    success: true,
    message: 'Batch cancellation requested.',
    status: 'stopped',
  });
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

  return res.json({
    batchId,
    status: batch.status,
    total: batch.total,
    completed: batch.completed,
    failed: batch.failed,
    logsCount: batch.logs.length,
    resultsCount: batch.results.length,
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

  const hasKey = apiKey || process.env.GROQ_API_KEY;
  const useMock = mockAi === true || mockAi === 'true' || (!hasKey && mockAi !== false);

  if (!hasKey && !useMock) {
    return res.status(400).json({
      error: 'GROQ_API_KEY is not configured on the server. Please supply an API key in the request or enable Demo / Mock Mode.',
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
        apiKey: apiKey || process.env.GROQ_API_KEY,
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
        apiKey: apiKey || process.env.GROQ_API_KEY,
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

// Catch-all route to serve SPA
app.use((req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

// Start server
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`  AI Google Form Auto-Filler running at: http://localhost:${PORT}`);
    console.log(`  Mock Form for testing available at:   http://localhost:${PORT}/mock-form`);
    console.log(`  Groq API Key: ${process.env.GROQ_API_KEY ? 'CONFIGURED (Ready)' : 'NOT SET (Pass in UI or enable Mock Mode)'}`);
    console.log(`=======================================================`);
  });
}

module.exports = app;
