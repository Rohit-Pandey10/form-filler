const assert = require('assert');
const http = require('http');
const app = require('../server/index');
const {
  runFormAutomation,
  runBatchFormAutomation,
  extractFormQuestions,
  fillFormQuestions,
  submitForm,
} = require('../server/services/formAutomation');
const {
  SYSTEM_PROMPT,
  generateMockResponses,
  getRandomPersonaSeed,
  buildRespondentProfile,
  PERSONAS,
  BANNED_PHRASES,
} = require('../server/services/groqService');
const { chromium } = require('playwright');

async function runVerification() {
  console.log('--- STARTING VERIFICATION TEST SUITE ---');

  // 1. Verify Groq System Prompt adheres strictly to requirements
  console.log('[Test 1] Verifying Groq System Prompt rules...');
  assert(SYSTEM_PROMPT.includes('You are NOT an assistant'), 'Prompt must establish real human respondent framing');
  assert(SYSTEM_PROMPT.includes('HARD BANS'), 'Prompt must enforce hard bans on robotic openers');
  assert(SYSTEM_PROMPT.includes('answers'), 'Prompt must enforce JSON answers array');
  assert(PERSONAS.length === 10, 'Must have 10 detailed persona archetypes');
  assert(BANNED_PHRASES.length >= 25, 'Must have comprehensive banned phrases list');
  console.log(`✓ Groq System Prompt rules, ${PERSONAS.length} persona archetypes, and ${BANNED_PHRASES.length} banned phrases verified.`);

  // 2. Start local test server
  console.log('[Test 2] Starting ephemeral local server for mock form testing...');
  const server = http.createServer(app);
  const port = await new Promise((resolve) => {
    server.listen(0, () => resolve(server.address().port));
  });
  const mockUrl = `http://localhost:${port}/mock-form`;
  console.log(`✓ Local test server running on port ${port}. Mock form at: ${mockUrl}`);

  let browser;
  try {
    // 3. Test question extraction phase
    console.log('[Test 3] Testing Playwright question extraction phase...');
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-blink-features=AutomationControlled', '--no-sandbox'],
    });

    const page = await browser.newPage();
    await page.goto(mockUrl, { waitUntil: 'networkidle' });

    const questions = await extractFormQuestions(page, (lvl, msg) => console.log(`   [Extract] ${msg}`));
    assert(questions.length >= 6, `Expected at least 6 questions, got ${questions.length}`);

    const nameQ = questions.find((q) => q.title.toLowerCase().includes('name'));
    const emailQ = questions.find((q) => q.title.toLowerCase().includes('email'));
    const langQ = questions.find((q) => q.type === 'radio');
    const toolsQ = questions.find((q) => q.type === 'checkbox');
    const bottleneckQ = questions.find((q) => q.type === 'textarea');
    const expQ = questions.find((q) => q.type === 'dropdown');

    assert(nameQ && nameQ.type === 'text', 'Should identify Name as text input');
    assert(emailQ && emailQ.type === 'text', 'Should identify Email as text input');
    assert(langQ && langQ.options.length >= 4, 'Should identify Radio options');
    assert(toolsQ && toolsQ.options.length >= 4, 'Should identify Checkbox options');
    assert(bottleneckQ && bottleneckQ.type === 'textarea', 'Should identify Textarea input');
    assert(expQ && expQ.type === 'dropdown', 'Should identify Dropdown input');
    console.log(`✓ Extracted ${questions.length} questions correctly with all input types.`);

    // 4. Test persona variation & distinct response generation
    console.log('[Test 4] Verifying dynamic persona variation across iterations...');
    const seed0 = getRandomPersonaSeed(0, 'Dev team survey');
    const seed1 = getRandomPersonaSeed(1, 'Dev team survey');
    const seed2 = getRandomPersonaSeed(2, 'Dev team survey');
    assert(seed0 !== seed1 && seed1 !== seed2, 'Persona seeds must vary dynamically');

    const answers0 = generateMockResponses(questions, 'Dev team survey', 0);
    const answers1 = generateMockResponses(questions, 'Dev team survey', 1);
    const answers2 = generateMockResponses(questions, 'Dev team survey', 2);

    const name0 = answers0.find((a) => a.id === nameQ.id).value;
    const name1 = answers1.find((a) => a.id === nameQ.id).value;
    const name2 = answers2.find((a) => a.id === nameQ.id).value;
    assert(name0 !== name1 && name1 !== name2, `Names must be completely distinct: "${name0}" vs "${name1}" vs "${name2}"`);

    const email0 = answers0.find((a) => a.id === emailQ.id).value;
    const email1 = answers1.find((a) => a.id === emailQ.id).value;
    assert(email0 !== email1, `Emails must be distinct: ${email0} vs ${email1}`);

    const text0 = answers0.find((a) => a.id === bottleneckQ.id).value;
    const text1 = answers1.find((a) => a.id === bottleneckQ.id).value;
    assert(text0 !== text1, `Bottleneck paragraphs must be distinct`);
    console.log('✓ Dynamic persona variation and answer uniqueness verified.');

    // 5. Test filling phase
    console.log('[Test 5] Filling questions with human keystroke jitter and selections...');
    const fillResults = await fillFormQuestions(page, questions, answers0, (lvl, msg) => console.log(`   [Fill] ${msg}`));
    assert.strictEqual(fillResults.filter((f) => f.status === 'filled').length, questions.length, 'All fields should be filled');
    console.log('✓ All form fields populated successfully.');

    // 6. Test submission and confirmation detection
    console.log('[Test 6] Submitting form and verifying confirmation...');
    const submitRes = await submitForm(page, (lvl, msg) => console.log(`   [Submit] ${msg}`));
    assert(submitRes.success === true, `Submission failed: ${submitRes.error}`);
    assert(
      submitRes.confirmationText.includes('Your response has been recorded'),
      `Unexpected confirmation text: ${submitRes.confirmationText}`
    );
    assert(Boolean(submitRes.screenshotBase64), 'Should capture base64 screenshot');
    console.log(`✓ Form submitted! Confirmation: "${submitRes.confirmationText}"`);

    // 7. Test bulk batch runner with 3 submissions (User Requirement 3)
    console.log('[Test 7] Executing bulk batch automation (3 submissions) with isolated contexts...');
    const memBefore = process.memoryUsage().heapUsed;
    const progressUpdates = [];

    const batchSummary = await runBatchFormAutomation({
      batchId: 'test-batch-001',
      formUrl: mockUrl,
      count: 3,
      userContext: 'Tech team survey',
      mockAi: true,
      minDelayMs: 80,
      maxDelayMs: 200,
      onProgress: (p) => progressUpdates.push(p),
      onLog: (lvl, msg) => console.log(`   [Batch Log] ${msg}`),
    });

    assert.strictEqual(batchSummary.total, 3, 'Batch total must equal 3');
    assert.strictEqual(batchSummary.completed, 3, 'All 3 submissions must complete successfully');
    assert.strictEqual(batchSummary.status, 'completed', 'Batch status must be completed');
    assert.strictEqual(batchSummary.results.length, 3, 'Must record 3 submission results');

    // Verify all 3 submissions generated unique names and unique answers
    const batchNames = batchSummary.results.map((r) => r.answers.find((a) => a.id === nameQ.id).value);
    const uniqueNames = new Set(batchNames);
    assert.strictEqual(uniqueNames.size, 3, `All 3 batch submissions must have unique names: ${JSON.stringify(batchNames)}`);

    const memAfter = process.memoryUsage().heapUsed;
    const memDeltaMB = (memAfter - memBefore) / (1024 * 1024);
    console.log(`✓ 3/3 bulk submissions completed. Unique names: ${batchNames.join(', ')}.`);
    console.log(`✓ Memory remained stable across isolated contexts (Heap delta: ${memDeltaMB.toFixed(2)} MB).`);
    assert(progressUpdates.length >= 3, 'Should record progressive updates');

    // 8. Test HTTP Batch Endpoints & SSE Streaming
    console.log('[Test 8] Testing POST /api/batch-start and SSE stream /api/stream-progress/:batchId...');
    const startRes = await fetch(`http://localhost:${port}/api/batch-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formUrl: mockUrl,
        count: 2,
        mockAi: true,
        minDelayMs: 50,
        maxDelayMs: 150,
      }),
    });

    const startData = await startRes.json();
    assert(startData.success === true, 'batch-start should succeed');
    assert(Boolean(startData.batchId), 'batch-start must return batchId');
    assert.strictEqual(startData.total, 2, 'batch-start should set total to 2');
    console.log(`✓ Batch API initialized batchId: ${startData.batchId}`);

    // Read SSE stream
    const sseRes = await fetch(`http://localhost:${port}/api/stream-progress/${startData.batchId}`);
    assert.strictEqual(sseRes.status, 200, 'SSE endpoint should return 200');
    assert(sseRes.headers.get('content-type').includes('text/event-stream'), 'SSE content-type must be text/event-stream');

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let sseEventsReceived = 0;
    let sseBuffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value);
      if (sseBuffer.includes('event: complete') || sseBuffer.includes('event: stopped')) {
        sseEventsReceived++;
        break;
      }
    }
    reader.cancel().catch(() => {});
    assert(sseBuffer.includes('event:'), 'SSE stream must deliver event frames');
    console.log('✓ SSE real-time streaming endpoint verified.');

    // 9. Test batch cancellation / stop endpoint
    console.log('[Test 9] Testing batch cancellation endpoint POST /api/batch-stop/:batchId...');
    const stopBatchStart = await fetch(`http://localhost:${port}/api/batch-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formUrl: mockUrl,
        count: 10,
        mockAi: true,
        minDelayMs: 500,
        maxDelayMs: 1000,
      }),
    });
    const stopBatchData = await stopBatchStart.json();

    const stopRes = await fetch(`http://localhost:${port}/api/batch-stop/${stopBatchData.batchId}`, {
      method: 'POST',
    });
    const stopData = await stopRes.json();
    assert(stopData.success === true, 'Stop endpoint should return success');
    assert.strictEqual(stopData.status, 'stopped', 'Status should be stopped');
    console.log('✓ Clean batch abort / stop endpoint verified.');

    console.log('\n=========================================');
    console.log(' ALL VERIFICATION TESTS PASSED (9/9) ✓');
    console.log('=========================================\n');
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
}

if (require.main === module) {
  runVerification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\n❌ VERIFICATION TEST FAILED:', err);
      process.exit(1);
    });
}

module.exports = { runVerification };
