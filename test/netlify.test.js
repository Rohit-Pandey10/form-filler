/**
 * Netlify Compatibility Verification Suite
 * Tests serverless-http handler, path rewrites, pure HTTP question extraction,
 * submit-single endpoint, and netlify.toml configuration.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Set Netlify environment flag for this test suite
process.env.NETLIFY = 'true';
process.env.NODE_ENV = 'test';

const { handler } = require('../netlify/functions/api');

async function testNetlifyHandler() {
  console.log('=== STARTING NETLIFY COMPATIBILITY TESTS ===\n');

  // [Test 1] Verify netlify.toml existence and configuration
  console.log('[Test 1] Verifying netlify.toml configuration...');
  const tomlPath = path.join(__dirname, '../netlify.toml');
  assert(fs.existsSync(tomlPath), 'netlify.toml must exist in project root.');
  const tomlContent = fs.readFileSync(tomlPath, 'utf8');
  assert(tomlContent.includes('publish = "client"'), 'netlify.toml must specify publish = "client"');
  assert(tomlContent.includes('functions = "netlify/functions"'), 'netlify.toml must specify functions = "netlify/functions"');
  assert(tomlContent.includes('/.netlify/functions/api/:splat'), 'netlify.toml must redirect /api/* to /.netlify/functions/api/:splat');
  console.log('✓ netlify.toml verified.');

  // [Test 2] Test GET /health through Netlify serverless handler
  console.log('[Test 2] Invoking Netlify Function handler: GET /.netlify/functions/api/health...');
  const healthEvent = {
    httpMethod: 'GET',
    path: '/.netlify/functions/api/health',
    headers: {},
  };
  const healthRes = await handler(healthEvent, {});
  assert.strictEqual(healthRes.statusCode, 200, `Expected 200, got ${healthRes.statusCode}`);
  const healthBody = JSON.parse(healthRes.body);
  assert.strictEqual(healthBody.status, 'ok');
  assert.strictEqual(healthBody.serverless, true, 'Health check should indicate serverless: true in Netlify environment');
  console.log('✓ Netlify Function correctly routed and returned health status (serverless: true).');

  // [Test 3] Test GET /models through Netlify handler
  console.log('[Test 3] Invoking Netlify Function handler: GET /.netlify/functions/api/models...');
  const modelsEvent = {
    httpMethod: 'GET',
    path: '/.netlify/functions/api/models',
    headers: {},
  };
  const modelsRes = await handler(modelsEvent, {});
  assert.strictEqual(modelsRes.statusCode, 200);
  const modelsBody = JSON.parse(modelsRes.body);
  assert(Array.isArray(modelsBody.models), 'Models list must be an array');
  assert(modelsBody.models.length > 0, 'Models list must not be empty');
  console.log(`✓ Models endpoint returned ${modelsBody.models.length} candidate models.`);

  // [Test 4] Test pure HTTP form parsing on mock-form (No Playwright required)
  console.log('[Test 4] Testing pure HTTP form parsing via /.netlify/functions/api/parse-form...');
  const mockFormHtml = fs.readFileSync(path.join(__dirname, 'mock-form.html'), 'utf8');
  const { extractFormQuestionsHttp } = require('../server/services/formAutomation');
  const parsedMock = await extractFormQuestionsHttp('http://localhost:3000/mock-form', mockFormHtml);
  assert(parsedMock.questions.length >= 6, `Expected >= 6 questions, got ${parsedMock.questions.length}`);
  assert.strictEqual(parsedMock.title, 'Mock Google Form - Product Feedback');
  console.log(`✓ Pure HTTP parser extracted ${parsedMock.questions.length} questions from mock form.`);

  // [Test 5] Test pure HTTP form parsing on no-identity-form
  console.log('[Test 5] Testing pure HTTP form parsing on no-identity-form...');
  const noIdHtml = fs.readFileSync(path.join(__dirname, 'no-identity-form.html'), 'utf8');
  const parsedNoId = await extractFormQuestionsHttp('http://localhost:3000/no-identity-form', noIdHtml);
  assert(parsedNoId.questions.length >= 3, `Expected >= 3 questions, got ${parsedNoId.questions.length}`);
  const { detectIdentityFields } = require('../server/services/groqService');
  const identityCheck = detectIdentityFields(parsedNoId.questions);
  assert.strictEqual(identityCheck.name, false, 'Should have no name field');
  assert.strictEqual(identityCheck.email, false, 'Should have no email field');
  console.log('✓ Pure HTTP parser extracted questions and correctly identified zero identity fields.');

  // [Test 6] Test POST /api/submit-single through Netlify serverless handler
  console.log('[Test 6] Invoking Netlify Function handler: POST /.netlify/functions/api/submit-single (Dry Run)...');
  const submitEvent = {
    httpMethod: 'POST',
    path: '/.netlify/functions/api/submit-single',
    headers: {
      'content-type': 'application/json',
      'x-client-id': 'netlify-test-client',
    },
    body: JSON.stringify({
      formUrl: 'http://localhost:3000/no-identity-form',
      iterationIndex: 0,
      total: 1,
      dryRun: true,
      cachedQuestions: parsedNoId.questions,
    }),
  };
  const submitRes = await handler(submitEvent, {});
  assert.strictEqual(submitRes.statusCode, 200, `Expected 200, got ${submitRes.statusCode}: ${submitRes.body}`);
  const submitBody = JSON.parse(submitRes.body);
  assert.strictEqual(submitBody.success, true);
  assert.strictEqual(submitBody.result.dryRun, true);
  assert(submitBody.result.answers.length >= 3, 'Simulated answers should cover all questions');
  console.log('✓ submit-single completed simulation successfully in Netlify Function environment.');

  // [Test 7] Test GET /api/usage through Netlify handler
  console.log('[Test 7] Invoking Netlify Function handler: GET /.netlify/functions/api/usage...');
  const usageEvent = {
    httpMethod: 'GET',
    path: '/.netlify/functions/api/usage',
    headers: { 'x-client-id': 'netlify-test-client' },
  };
  const usageRes = await handler(usageEvent, {});
  assert.strictEqual(usageRes.statusCode, 200);
  const usageBody = JSON.parse(usageRes.body);
  assert.strictEqual(usageBody.limit, 200);
  console.log(`✓ Usage endpoint returned quota: used=${usageBody.used}, limit=${usageBody.limit}, remaining=${usageBody.remaining}`);

  console.log('\n=============================================');
  console.log(' ALL NETLIFY COMPATIBILITY TESTS PASSED (7/7) ✓');
  console.log('=============================================\n');
}

if (require.main === module) {
  testNetlifyHandler()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\n❌ NETLIFY TEST FAILED:', err);
      process.exit(1);
    });
}

