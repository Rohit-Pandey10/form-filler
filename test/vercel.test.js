/**
 * Vercel Deployment Verification Suite
 * Validates vercel.json configuration, api/index.js entry point, public/ static assets,
 * serverless execution mode, and API endpoints.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

// Set Vercel environment flag for this test suite
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';

const vercelHandler = require('../api/index');
const app = require('../server/index');
const quotaService = require('../server/services/quotaService');
const { extractFormQuestionsHttp } = require('../server/services/formAutomation');
const { detectIdentityFields } = require('../server/services/groqService');

async function makeRequest(server, options, requestBody = null) {
  const port = server.address().port;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        ...options,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(data);
          } catch (_) {
            parsed = data;
          }
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: parsed,
            rawBody: data,
          });
        });
      }
    );

    req.on('error', reject);
    if (requestBody) {
      if (typeof requestBody === 'object') {
        req.write(JSON.stringify(requestBody));
      } else {
        req.write(requestBody);
      }
    }
    req.end();
  });
}

async function testVercelDeployment() {
  console.log('====================================================');
  console.log(' STARTING VERCEL DEPLOYMENT VERIFICATION TESTS');
  console.log('====================================================\n');

  // [Test 1] Verify vercel.json existence and structure
  console.log('[Test 1] Verifying vercel.json configuration...');
  const vercelPath = path.join(__dirname, '../vercel.json');
  assert(fs.existsSync(vercelPath), 'vercel.json must exist in project root.');
  const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));

  assert(vercelConfig.$schema, 'vercel.json must include $schema.');
  assert(vercelConfig.functions && vercelConfig.functions['api/index.js'], 'vercel.json must configure api/index.js function.');
  assert.strictEqual(vercelConfig.functions['api/index.js'].maxDuration, 60, 'maxDuration must be 60s.');
  assert(Array.isArray(vercelConfig.rewrites), 'vercel.json must specify rewrites array.');

  const hasApiRewrite = vercelConfig.rewrites.some((r) => r.source === '/api/:path*' && r.destination === '/api/index.js');
  assert(hasApiRewrite, 'vercel.json must rewrite /api/:path* to /api/index.js');

  const hasMockRewrite = vercelConfig.rewrites.some((r) => r.source === '/mock-form' && r.destination === '/api/index.js');
  assert(hasMockRewrite, 'vercel.json must rewrite /mock-form to /api/index.js');

  const hasSpaCatchAll = vercelConfig.rewrites.some((r) => r.destination === '/index.html');
  assert(hasSpaCatchAll, 'vercel.json must rewrite SPA routes to /index.html');
  console.log('✓ vercel.json verified successfully.');

  // [Test 2] Verify Repo Structure (api/, public/, server/)
  console.log('[Test 2] Verifying Vercel repository structure...');
  const apiEntryPath = path.join(__dirname, '../api/index.js');
  assert(fs.existsSync(apiEntryPath), 'api/index.js must exist.');
  assert(typeof vercelHandler === 'function', 'api/index.js must export a handler function.');

  const publicDir = path.join(__dirname, '../public');
  assert(fs.existsSync(publicDir), 'public/ directory must exist for Vercel static hosting.');
  assert(fs.existsSync(path.join(publicDir, 'index.html')), 'public/index.html must exist.');
  assert(fs.existsSync(path.join(publicDir, 'styles.css')), 'public/styles.css must exist.');
  assert(fs.existsSync(path.join(publicDir, 'app.js')), 'public/app.js must exist.');
  console.log('✓ Repository structure matches Vercel standards (api/, public/, server/).');

  // [Test 3] Verify Writable Storage in Serverless Mode
  console.log('[Test 3] Verifying serverless storage directory...');
  const usage = quotaService.getUsage('vercel-test-client', '127.0.0.1');
  assert.strictEqual(usage.limit, 200, 'Quota limit should be 200.');
  assert(fs.existsSync(path.join('/tmp', 'form-filler-data')), 'Serverless environment must write to /tmp/form-filler-data.');
  console.log('✓ Writable storage correctly located in /tmp for Vercel Serverless Functions.');

  // Start ephemeral server using the express app (as invoked by api/index.js)
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));

  try {
    // [Test 4] Test GET /api/health
    console.log('[Test 4] Testing GET /api/health...');
    const healthRes = await makeRequest(server, { method: 'GET', path: '/api/health' });
    assert.strictEqual(healthRes.statusCode, 200);
    assert.strictEqual(healthRes.body.status, 'ok');
    assert.strictEqual(healthRes.body.serverless, true, 'Health check must report serverless: true under Vercel.');
    console.log('✓ Health check endpoint confirmed serverless mode.');

    // [Test 5] Test GET /api/models
    console.log('[Test 5] Testing GET /api/models...');
    const modelsRes = await makeRequest(server, { method: 'GET', path: '/api/models' });
    assert.strictEqual(modelsRes.statusCode, 200);
    assert(Array.isArray(modelsRes.body.models), 'Models list must be an array.');
    assert(modelsRes.body.models.length > 0, 'Models list must not be empty.');
    console.log(`✓ Models endpoint returned ${modelsRes.body.models.length} candidate models.`);

    // [Test 6] Pure HTTP Form Parsing on mock-form (No Playwright required)
    console.log('[Test 6] Testing pure HTTP form extraction...');
    const mockHtml = fs.readFileSync(path.join(__dirname, 'mock-form.html'), 'utf8');
    const parsedMock = await extractFormQuestionsHttp('http://localhost:3000/mock-form', mockHtml);
    assert(parsedMock.questions.length >= 6, `Expected >= 6 questions, got ${parsedMock.questions.length}`);
    assert.strictEqual(parsedMock.title, 'Mock Google Form - Product Feedback');
    console.log(`✓ Pure HTTP parser extracted ${parsedMock.questions.length} questions from mock form.`);

    // [Test 7] Pure HTTP Form Parsing on no-identity-form
    console.log('[Test 7] Testing pure HTTP extraction & identity field detector...');
    const noIdHtml = fs.readFileSync(path.join(__dirname, 'no-identity-form.html'), 'utf8');
    const parsedNoId = await extractFormQuestionsHttp('http://localhost:3000/no-identity-form', noIdHtml);
    assert(parsedNoId.questions.length >= 3);
    const identityCheck = detectIdentityFields(parsedNoId.questions);
    assert.strictEqual(identityCheck.name, false);
    assert.strictEqual(identityCheck.email, false);
    console.log('✓ Successfully extracted questions and detected zero identity fields.');

    // [Test 8] Test POST /api/submit-single (Dry Run)
    console.log('[Test 8] Testing POST /api/submit-single (Dry Run Simulation)...');
    const submitRes = await makeRequest(
      server,
      {
        method: 'POST',
        path: '/api/submit-single',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'vercel-test-client',
        },
      },
      {
        formUrl: 'http://localhost:3000/no-identity-form',
        iterationIndex: 0,
        total: 1,
        dryRun: true,
        cachedQuestions: parsedNoId.questions,
      }
    );
    assert.strictEqual(submitRes.statusCode, 200, `Expected 200, got ${submitRes.statusCode}: ${JSON.stringify(submitRes.body)}`);
    assert.strictEqual(submitRes.body.success, true);
    assert.strictEqual(submitRes.body.result.dryRun, true);
    assert(submitRes.body.result.answers.length >= 3, 'Answers must cover all questions.');
    console.log('✓ submit-single completed simulation successfully.');

    // [Test 9] Test GET /api/usage
    console.log('[Test 9] Testing GET /api/usage...');
    const usageRes = await makeRequest(server, {
      method: 'GET',
      path: '/api/usage',
      headers: { 'X-Client-Id': 'vercel-test-client' },
    });
    assert.strictEqual(usageRes.statusCode, 200);
    assert.strictEqual(usageRes.body.limit, 200);
    console.log(`✓ Usage endpoint returned quota: used=${usageRes.body.used}, limit=${usageRes.body.limit}, remaining=${usageRes.body.remaining}`);

    // [Test 10] Test Mock Form Endpoints
    console.log('[Test 10] Testing mock form HTML serving...');
    const mockRes = await makeRequest(server, { method: 'GET', path: '/mock-form' });
    assert.strictEqual(mockRes.statusCode, 200);
    assert(mockRes.rawBody.includes('Mock Google Form'));

    const noIdRes = await makeRequest(server, { method: 'GET', path: '/no-identity-form' });
    assert.strictEqual(noIdRes.statusCode, 200);
    assert(noIdRes.rawBody.includes('Anonymous Product Satisfaction Survey'));
    console.log('✓ Mock forms served cleanly.');

    // [Test 11] Test SPA Fallback
    console.log('[Test 11] Testing SPA fallback for client-side routing...');
    const spaRes = await makeRequest(server, { method: 'GET', path: '/settings' });
    assert.strictEqual(spaRes.statusCode, 200);
    assert(spaRes.rawBody.includes('FormAuto'));
    console.log('✓ SPA catch-all returns index.html correctly.');

    console.log('\n====================================================');
    console.log(' ALL VERCEL DEPLOYMENT TESTS PASSED (11/11) ✓');
    console.log('====================================================\n');
  } finally {
    server.close();
  }
}

if (require.main === module) {
  testVercelDeployment()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\n❌ VERCEL DEPLOYMENT TEST FAILED:', err);
      process.exit(1);
    });
}
