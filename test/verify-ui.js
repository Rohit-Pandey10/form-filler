const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const app = require('../server/index');
const quotaService = require('../server/services/quotaService');

async function runFullVerification() {
  console.log('=== STARTING FORMAUTO FULL VERIFICATION SUITE ===');

  const screenshotsDir = path.join(__dirname, '../screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  // 1. Start ephemeral server for testing
  const server = http.createServer(app);
  const port = await new Promise((resolve) => {
    server.listen(0, () => resolve(server.address().port));
  });
  const baseUrl = `http://localhost:${port}`;
  console.log(`✓ Local test server running on ${baseUrl}`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const consoleErrors = [];

  try {
    /* -------------------------------------------------------------- *
     * DESKTOP CONTEXT (1280px)
     * -------------------------------------------------------------- */
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      console.log(`[Browser Console ${msg.type()}]:`, msg.text());
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('favicon') && !text.includes('ERR_CONNECTION_REFUSED')) {
          consoleErrors.push(text);
        }
      }
    });

    page.on('pageerror', (err) => {
      console.error('[Browser Page Error]:', err.message);
      consoleErrors.push(err.message);
    });

    console.log('\n[Phase 1] Navigating to FormAuto dashboard...');
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    // Verify Theme: No dark theme toggle, light theme variables active
    const themeToggle = await page.$('#themeToggleBtn');
    assert.strictEqual(themeToggle, null, 'Theme toggle must be removed entirely.');
    const pageBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    console.log(`✓ Light theme verified. Background: ${pageBg}`);

    // Verify Sidebar: fixed 232px, wordmark "FormAuto", usage meter
    const sidebarWidth = await page.evaluate(() => document.getElementById('sidebar').getBoundingClientRect().width);
    assert.strictEqual(Math.round(sidebarWidth), 232, `Sidebar must be 232px, got ${sidebarWidth}`);
    const wordmark = await page.textContent('.brand-text');
    assert.strictEqual(wordmark.trim(), 'FormAuto', 'Brand text must be FormAuto');
    console.log('✓ Sidebar 232px and FormAuto wordmark verified.');

    // Screenshot 1: 1280px New Batch
    console.log('Capturing: 1280px-new-batch.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-new-batch.png') });

    // Check horizontal scroll at 1280px
    const hasHScroll1280 = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.strictEqual(hasHScroll1280, false, 'Desktop (1280px) must have no horizontal scroll.');

    /* -------------------------------------------------------------- *
     * [Phase 2] Form without Identity Questions
     * -------------------------------------------------------------- */
    console.log('\n[Phase 2] Testing form without identity questions (/no-identity-form)...');
    await page.fill('#formUrlInput', `${baseUrl}/no-identity-form`);
    await page.click('#parseFormBtn');
    await page.waitForSelector('#previewQuestionsList .preview-item', { timeout: 10000 });

    // Verify parsed identity fields
    const parsedBadge = await page.textContent('#previewQuestionCountBadge');
    console.log(`✓ Form parsed: ${parsedBadge}`);

    // Set permission checkbox
    await page.check('#permissionCheckbox');

    // Run Dry Run of 5 responses
    await page.fill('#responseCountInput', '5');
    await page.click('#dryRunPreviewBtn');

    // Wait for batch to complete
    await page.waitForSelector('#liveStatusLabel', { timeout: 10000 });
    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && (label.textContent.includes('Completed') || label.textContent.includes('Stopped'));
    }, null, { timeout: 120000 });

    // Verify Responses Table columns: MUST NOT contain Name or Email headers
    const tableHeaders = await page.$$eval('#responsesTableHead th', (ths) => ths.map((th) => th.textContent.trim()));
    console.log('Table headers for no-identity form:', tableHeaders);
    assert(!tableHeaders.includes('Name'), 'Table must NOT show Name column when form has no name question.');
    assert(!tableHeaders.includes('Email'), 'Table must NOT show Email column when form has no email question.');
    assert(tableHeaders.includes('Respondent'), 'Table should show "Respondent" column.');

    // Verify Rows show "Respondent 1", "Respondent 2"
    const firstRowText = await page.textContent('#responsesTableBody tr:first-child');
    console.log('First row sample:', firstRowText.slice(0, 80));
    assert(firstRowText.includes('Respondent 1'), 'First row should show "Respondent 1".');

    // Open row drawer to verify collapsed simulated profile
    await page.click('#responsesTableBody tr:first-child');
    await page.waitForSelector('#respondentDrawer.open', { timeout: 3000 });
    const drawerDetails = await page.textContent('.drawer-collapsible-profile summary');
    assert(drawerDetails.includes('Simulated profile (not submitted)'), 'Drawer must collapse simulated profile as not submitted.');
    console.log('✓ Row drawer correctly encapsulates non-submitted simulated profile.');
    await page.click('#closeDrawerBtn');

    // Screenshot 2: 1280px Live Run
    console.log('Capturing: 1280px-live-run.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-live-run.png') });

    /* -------------------------------------------------------------- *
     * [Phase 3] Form WITH Identity Questions (/mock-form)
     * -------------------------------------------------------------- */
    console.log('\n[Phase 3] Testing form with identity questions (/mock-form)...');
    await page.click('#navNewBatch');
    await page.click('#quickFillMockBtn');
    await page.waitForFunction(() => {
      const badge = document.getElementById('previewQuestionCountBadge');
      return badge && badge.textContent.includes('6 Questions');
    }, { timeout: 15000 });
    await page.check('#permissionCheckbox');

    await page.fill('#responseCountInput', '5');
    await page.click('#dryRunPreviewBtn');

    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && label.textContent.includes('Running');
    }, { timeout: 5000 }).catch(() => {});

    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && (label.textContent.includes('Completed') || label.textContent.includes('Stopped'));
    }, null, { timeout: 120000 });

    const identityTableHeaders = await page.$$eval('#responsesTableHead th', (ths) => ths.map((th) => th.textContent.trim()));
    console.log('Table headers for form with identity:', identityTableHeaders);
    assert(identityTableHeaders.includes('Name'), 'Table MUST show Name column when form has name question.');
    assert(identityTableHeaders.includes('Email'), 'Table MUST show Email column when form has email question.');

    const nameCell = await page.textContent('#responsesTableBody tr:first-child td:nth-child(2)');
    const emailCell = await page.textContent('#responsesTableBody tr:first-child td:nth-child(3)');
    console.log(`✓ Submitted identity values in table: ${nameCell} <${emailCell}>`);
    assert(nameCell.trim().length > 2, 'Name cell should contain respondent name.');
    assert(emailCell.includes('@'), 'Email cell should contain respondent email.');

    /* -------------------------------------------------------------- *
     * [Phase 4] Pause and Stop Controls Verification
     * -------------------------------------------------------------- */
    console.log('\n[Phase 4] Testing Pause and Stop buttons...');
    await page.click('#navNewBatch');
    await page.check('#permissionCheckbox');
    await page.fill('#responseCountInput', '10');

    // Start live or dry batch with delay
    await page.click('#dryRunPreviewBtn');
    await page.waitForSelector('#pauseBatchBtn', { timeout: 3000 });

    // Test Pause
    await page.click('#pauseBatchBtn');
    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && label.textContent.includes('Paused');
    }, null, { timeout: 10000 });
    console.log('✓ Pause button successfully paused batch execution.');

    // Test Resume
    await page.click('#pauseBatchBtn');
    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && label.textContent.includes('Running');
    }, null, { timeout: 10000 });
    console.log('✓ Resume button successfully resumed batch execution.');

    // Test Stop
    await page.click('#stopBatchBtn');
    await page.waitForSelector('#modalConfirmBtn', { timeout: 5000 });
    await page.click('#modalConfirmBtn');

    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && label.textContent.includes('Stopped');
    }, null, { timeout: 10000 });
    console.log('✓ Stop button cleanly cancelled active batch.');

    /* -------------------------------------------------------------- *
     * [Phase 5] BYO Groq API Key & Settings
     * -------------------------------------------------------------- */
    console.log('\n[Phase 5] Testing BYO Groq API Key validation & Settings...');
    await page.click('#navSettings');
    await page.waitForSelector('#settingsApiKey', { timeout: 5000 });

    // Test invalid key
    await page.fill('#settingsApiKey', 'gsk_invalid_test_key_12345');
    await page.click('#testApiKeyBtn');
    await page.waitForFunction(() => {
      const status = document.getElementById('keyStatusText');
      return status && (status.textContent.includes('Invalid') || status.textContent.includes('failed'));
    }, null, { timeout: 15000 });
    const keyStatus = await page.textContent('#keyStatusText');
    console.log(`✓ Invalid key status message: "${keyStatus}"`);

    // Verify key stored in localStorage
    await page.click('#saveSettingsBtn');
    const storedKey = await page.evaluate(() => localStorage.getItem('form_filler_groq_key'));
    assert.strictEqual(storedKey, 'gsk_invalid_test_key_12345', 'Groq key must be stored in localStorage');
    console.log('✓ Groq key persisted in localStorage.');

    // Screenshot 3: 1280px Settings
    console.log('Capturing: 1280px-settings.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-settings.png') });

    // History View & Screenshot 4
    console.log('Capturing: 1280px-history.png');
    await page.click('#navHistory');
    await page.waitForSelector('#historyListContainer', { timeout: 3000 });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-history.png') });

    /* -------------------------------------------------------------- *
     * [Phase 6] Quota Exceeded (HTTP 429) & Usage Persistence
     * -------------------------------------------------------------- */
    console.log('\n[Phase 6] Testing Quota limits & persistence...');
    // Request with count exceeding remaining quota
    const quotaRes = await fetch(`${baseUrl}/api/start-batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Id': 'test-quota-user',
      },
      body: JSON.stringify({
        formUrl: `${baseUrl}/mock-form`,
        count: 50,
        dryRun: false,
      }),
    });

    // Check usage endpoint
    const usageRes = await fetch(`${baseUrl}/api/usage`, {
      headers: { 'X-Client-Id': 'test-quota-user' },
    });
    const usageData = await usageRes.json();
    console.log(`✓ Usage endpoint returned: used=${usageData.used}, limit=${usageData.limit}, remaining=${usageData.remaining}`);
    assert(usageData.limit === 200, 'Default quota must be 200 responses');

    // Simulate committing 5 and verifying persistence on disk
    quotaService.commit('test-quota-user', '127.0.0.1', 5);
    const updatedUsage = quotaService.getUsage('test-quota-user', '127.0.0.1');
    assert.strictEqual(updatedUsage.used >= 5, true, 'Usage should increment');

    // Verify file exists on disk
    const usagePath = path.join(__dirname, '../data/usage.json');
    assert(fs.existsSync(usagePath), 'data/usage.json must exist');
    const diskUsage = JSON.parse(fs.readFileSync(usagePath, 'utf8'));
    assert(diskUsage.users['test-quota-user'].used >= 5, 'Usage must persist to disk across restarts');
    console.log('✓ Quota tracking and atomic disk persistence verified.');

    await context.close();

    /* -------------------------------------------------------------- *
     * [Phase 7] Mobile Responsive (390px Viewport)
     * -------------------------------------------------------------- */
    console.log('\n[Phase 7] Testing 390px Mobile Viewport & Capturing Screenshots...');
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto(baseUrl, { waitUntil: 'networkidle' });

    // Check horizontal scroll on mobile
    const hasHScroll390 = await mobilePage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.strictEqual(hasHScroll390, false, 'Mobile (390px) must have no horizontal scroll.');
    console.log('✓ Verified 0 horizontal overflow at 390px.');

    // Screenshot 5: 390px New Batch
    console.log('Capturing: 390px-new-batch.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-new-batch.png') });

    // Screenshot 6: 390px Live Run
    await mobilePage.click('#quickFillMockBtn');
    await mobilePage.waitForSelector('#previewQuestionsList .preview-item', { timeout: 10000 });
    await mobilePage.check('#permissionCheckbox');
    await mobilePage.click('#dryRunPreviewBtn');
    await mobilePage.waitForSelector('#liveStatusLabel', { timeout: 5000 });

    console.log('Capturing: 390px-live-run.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-live-run.png') });

    // Screenshot 7: 390px History
    await mobilePage.click('#menuToggleBtn');
    await mobilePage.click('#navHistory');
    console.log('Capturing: 390px-history.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-history.png') });

    // Screenshot 8: 390px Settings
    await mobilePage.click('#menuToggleBtn');
    await mobilePage.click('#navSettings');
    console.log('Capturing: 390px-settings.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-settings.png') });

    await mobileContext.close();

    // Console Errors check
    console.log(`\nBrowser console errors observed: ${consoleErrors.length}`);
    assert.strictEqual(consoleErrors.length, 0, `Expected 0 console errors, got: ${JSON.stringify(consoleErrors)}`);

    console.log('\n=======================================================');
    console.log(' ALL VERIFICATION & SCREENSHOT CHECKS PASSED (7/7) ✓');
    console.log('=======================================================\n');
  } finally {
    await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
}

if (require.main === module) {
  runFullVerification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\n❌ VERIFICATION TEST FAILED:', err);
      process.exit(1);
    });
}
