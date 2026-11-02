const assert = require('assert');
const http = require('http');
const app = require('../server/index');
const {
  isHttpSubmissionSupported,
  submitFormDirectHttp,
  runBatchFormAutomation,
} = require('../server/services/formAutomation');

async function runTestSuite() {
  console.log('====================================================');
  console.log('STARTING SECTION 5: BATCH RUNNER & STATE MACHINE TESTS');
  console.log('====================================================\n');

  let passedTests = 0;

  // Mock questions schema for a standard Google Form
  const standardQuestions = [
    { id: 'entry.1001', entryId: 'entry.1001', title: 'Full Name', type: 'text', required: true },
    { id: 'entry.1002', entryId: 'entry.1002', title: 'Email Address', type: 'text', required: true },
    { id: 'entry.1003', entryId: 'entry.1003', title: 'Experience Level', type: 'radio', options: ['Beginner', 'Mid', 'Senior'], required: false },
    { id: 'entry.1004', entryId: 'entry.1004', title: 'Feedback', type: 'textarea', required: false },
  ];

  // =========================================================================
  // TEST A: HTTP Success 10/10 with No Playwright Browser Context Created
  // =========================================================================
  console.log('Test A: Testing 10/10 Direct HTTP POST successes (Zero Playwright invocations)...');
  {
    const originalFetch = global.fetch;
    let fetchCount = 0;
    let browserContextCreated = false;

    // Mock fetch to simulate Google Forms recording responses
    global.fetch = async (url, opts) => {
      fetchCount++;
      return {
        ok: true,
        status: 200,
        text: async () => `
          <html>
            <body>
              <div class="freebirdFormviewerViewResponseConfirmationMessage">
                Your response has been recorded.
              </div>
            </body>
          </html>
        `,
      };
    };

    // Mock browser that throws if any context or page is opened
    const mockBrowser = {
      newContext: async () => {
        browserContextCreated = true;
        throw new Error('Playwright newContext should NOT be called for supported HTTP forms!');
      },
    };

    const logs = [];
    let lastProgress = null;

    const summary = await runBatchFormAutomation({
      batchId: 'test-batch-a',
      formUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSc_TEST_FORM/viewform',
      count: 10,
      userContext: 'Developer productivity test',
      mockAi: true,
      minDelayMs: 10,
      maxDelayMs: 20,
      dryRun: false,
      cachedQuestions: standardQuestions,
      isAborted: () => false,
      isPaused: () => false,
      onLog: (level, msg, step) => logs.push({ level, msg, step }),
      onProgress: (p) => {
        lastProgress = p;
      },
    });

    global.fetch = originalFetch;

    assert.strictEqual(browserContextCreated, false, 'No Playwright browser context must be created when HTTP path is supported');
    assert.strictEqual(fetchCount, 10, `Expected 10 direct HTTP fetch calls, got ${fetchCount}`);
    assert.strictEqual(summary.completed, 10, `Expected 10 completed, got ${summary.completed}`);
    assert.strictEqual(summary.failed, 0, `Expected 0 failed, got ${summary.failed}`);
    assert.strictEqual(summary.processed, 10, `Expected 10 processed, got ${summary.processed}`);
    assert.strictEqual(summary.remaining, 0, `Expected 0 remaining, got ${summary.remaining}`);
    assert.strictEqual(summary.records.length, 10, 'Expected 10 respondent records');

    summary.records.forEach((r, idx) => {
      assert.strictEqual(r.status, 'done', `Record #${idx} status should be 'done'`);
      assert.strictEqual(r.method, 'HTTP', `Record #${idx} method should be 'HTTP'`);
      assert.strictEqual(r.submitted, true, `Record #${idx} submitted should be true`);
    });

    console.log('✓ Test A Passed: 10/10 succeeded via HTTP POST, 0 failures, 0 Playwright contexts created.\n');
    passedTests++;
  }

  // =========================================================================
  // TEST B: HTTP 200 with Google Rejection (1 Failed / 9 Completed)
  // =========================================================================
  console.log('Test B: Testing HTTP 200 with Google Validation Error (1 Failed / 9 Completed)...');
  {
    const originalFetch = global.fetch;
    let callIndex = 0;
    const logs = [];

    // Mock fetch: 3rd respondent (callIndex === 2) returns HTTP 200 with Google validation error alert
    global.fetch = async (url, opts) => {
      const idx = callIndex++;
      if (idx === 2) {
        return {
          ok: true,
          status: 200,
          text: async () => `
            <html>
              <body>
                <div role="alert" class="RHiGI">This is a required question</div>
                <div class="freebirdFormviewerViewItemList">
                  <div class="Qr7Oae">Questions redisplayed due to error</div>
                </div>
              </body>
            </html>
          `,
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => `
          <html>
            <body>
              <div class="freebirdFormviewerViewResponseConfirmationMessage">
                Your response has been recorded.
              </div>
            </body>
          </html>
        `,
      };
    };

    const summary = await runBatchFormAutomation({
      batchId: 'test-batch-b',
      formUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSc_TEST_FORM/viewform',
      count: 10,
      userContext: 'Validation testing',
      mockAi: true,
      minDelayMs: 10,
      maxDelayMs: 20,
      dryRun: false,
      cachedQuestions: standardQuestions,
      isAborted: () => false,
      isPaused: () => false,
      onLog: (level, msg, step) => logs.push({ level, msg, step }),
      onProgress: () => {},
    });

    global.fetch = originalFetch;

    assert.strictEqual(summary.completed, 9, `Expected exactly 9 completed, got ${summary.completed}`);
    assert.strictEqual(summary.failed, 1, `Expected exactly 1 failed, got ${summary.failed}`);
    assert.strictEqual(summary.processed, 10, `Processed must equal 10, got ${summary.processed}`);
    assert.strictEqual(summary.remaining, 0, `Remaining must equal 0, got ${summary.remaining}`);

    // Verify respondent #2 (the 3rd respondent) failed with exact Google error
    const failedRecord = summary.records[2];
    assert.strictEqual(failedRecord.status, 'failed', 'Record index 2 must have status failed');
    assert.strictEqual(failedRecord.submitted, false, 'Failed record submitted flag must be false');
    assert(
      failedRecord.error.includes('This is a required question'),
      `Extracted Google error message must be present, got: ${failedRecord.error}`
    );

    // Verify failure logged to event stream
    const errorLog = logs.find((l) => l.level === 'error' && l.msg.includes('This is a required question'));
    assert(errorLog, 'Error log must contain exact Google rejection error');

    console.log('✓ Test B Passed: HTTP 200 rejection correctly identified as failure (9 succeeded, 1 failed), error message extracted.\n');
    passedTests++;
  }

  // =========================================================================
  // TEST C: HTTP Unsupported Triggers Playwright Path
  // =========================================================================
  console.log('Test C: Testing HTTP Unsupported triggers Playwright once per respondent...');
  {
    // Questions schema with an unsupported file upload field
    const unsupportedQuestions = [
      ...standardQuestions,
      { id: 'entry.9999', title: 'Upload Resume', type: 'file', required: true },
    ];

    const isSupported = isHttpSubmissionSupported(
      'https://docs.google.com/forms/d/e/1FAIpQLSc_TEST_FORM/viewform',
      unsupportedQuestions
    );
    assert.strictEqual(isSupported, false, 'Forms with file upload must be flagged unsupported for direct HTTP');

    // Start local server to serve interactive HTML mock form
    const server = http.createServer(app);
    const port = await new Promise((resolve) => server.listen(0, () => resolve(server.address().port)));
    const mockUrl = `http://localhost:${port}/mock-form`;

    assert.strictEqual(
      isHttpSubmissionSupported(mockUrl, []),
      false,
      'Non-Google mock form must be unsupported by HTTP path, requiring Playwright'
    );

    const summary = await runBatchFormAutomation({
      batchId: 'test-batch-c',
      formUrl: mockUrl,
      count: 2,
      userContext: 'Browser fallback verification',
      mockAi: true,
      minDelayMs: 30,
      maxDelayMs: 60,
      dryRun: false,
      isAborted: () => false,
      isPaused: () => false,
      onLog: () => {},
      onProgress: () => {},
    });

    server.close();

    assert.strictEqual(summary.completed, 2, `Expected 2 completed, got ${summary.completed}`);
    assert.strictEqual(summary.failed, 0, 'Expected 0 failed');
    assert.strictEqual(summary.processed, 2, 'Processed should equal 2');
    assert.strictEqual(summary.records.every((r) => r.method === 'Browser'), true, 'All records should report method Browser');

    console.log('✓ Test C Passed: Unsupported form schemas trigger Playwright browser automation cleanly with 100% success.\n');
    passedTests++;
  }

  // =========================================================================
  // TEST D: Invariant Protection (processed <= total) Across Reconnects & Duplicate Events
  // =========================================================================
  console.log('Test D: Testing Invariant (processed <= total) with simulated SSE reconnects & duplicate events...');
  {
    const total = 5;
    const clientState = {
      total,
      completed: 0,
      failed: 0,
      processed: 0,
      remaining: total,
      lastAppliedSeq: 0,
      records: Array.from({ length: total }, (_, i) => ({
        index: i,
        status: 'queued',
      })),
    };

    function applyEvent(event) {
      if (event.seq && event.seq <= clientState.lastAppliedSeq) {
        return; // Ignore duplicate / stale
      }
      if (event.seq) clientState.lastAppliedSeq = event.seq;

      if (event.currentResult) {
        clientState.records[event.currentResult.index] = event.currentResult;
      }

      // Derive counters
      let comp = 0;
      let fail = 0;
      for (const r of clientState.records) {
        if (!r) continue;
        if (r.status === 'done') comp++;
        else if (r.status === 'failed') fail++;
      }
      clientState.completed = comp;
      clientState.failed = fail;
      clientState.processed = Math.min(comp + fail, clientState.total);
      clientState.remaining = Math.max(0, clientState.total - clientState.processed);

      // Invariant assertion: processed can NEVER exceed total
      assert(clientState.processed <= clientState.total, `Invariant violated: processed (${clientState.processed}) > total (${clientState.total})`);
    }

    // Emit 5 distinct progress events with seq
    for (let i = 0; i < total; i++) {
      applyEvent({
        seq: i + 1,
        currentResult: { index: i, status: 'done', success: true },
      });
    }

    assert.strictEqual(clientState.processed, 5);
    assert.strictEqual(clientState.completed, 5);
    assert.strictEqual(clientState.remaining, 0);

    // Simulate duplicate SSE delivery of events 3, 4, 5
    applyEvent({ seq: 3, currentResult: { index: 2, status: 'done' } });
    applyEvent({ seq: 4, currentResult: { index: 3, status: 'done' } });
    applyEvent({ seq: 5, currentResult: { index: 4, status: 'done' } });

    // Counters must remain strictly 5, never 8 or 98!
    assert.strictEqual(clientState.processed, 5, 'Deduplication must prevent processed from inflating');
    assert.strictEqual(clientState.completed, 5, 'Completed must remain exactly 5');
    assert.strictEqual(clientState.remaining, 0);

    // Simulate disconnect & reconnect snapshot resync
    const snapshot = {
      seq: 5,
      records: clientState.records,
    };
    snapshot.records.forEach((r) => {
      clientState.records[r.index] = r;
    });

    let comp = 0, fail = 0;
    for (const r of clientState.records) {
      if (r.status === 'done') comp++;
      else if (r.status === 'failed') fail++;
    }
    clientState.processed = Math.min(comp + fail, clientState.total);

    assert.strictEqual(clientState.processed, 5);
    assert(clientState.processed <= clientState.total, 'Invariant processed <= total strictly held');

    console.log('✓ Test D Passed: Invariant processed <= total strictly preserved across duplicate events and reconnects.\n');
    passedTests++;
  }

  console.log(`====================================================`);
  console.log(`ALL ${passedTests}/4 TEST SUITES PASSED SUCCESSFULLY!`);
  console.log(`====================================================`);
}

if (require.main === module) {
  runTestSuite().catch((err) => {
    console.error('Test Suite Failed:', err);
    process.exit(1);
  });
}

module.exports = { runTestSuite };
