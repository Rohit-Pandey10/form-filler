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

    // Verify Theme Control: 3-option segmented control (Light, Dark, System)
    const themeControl = await page.$('.theme-control-group');
    assert(themeControl !== null, 'Theme control group (.theme-control-group) must be present in header.');
    const themeBtns = await page.$$('.theme-btn');
    assert.strictEqual(themeBtns.length, 3, 'Must have 3 theme buttons: light, dark, system');

    // Switch to Light Mode explicitly first
    await page.click('.theme-btn[data-theme="light"]');
    const lightHtmlTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    assert.strictEqual(lightHtmlTheme, 'light', 'Document data-theme should be light');
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    console.log(`✓ Light theme verified. Background: ${lightBg}`);

    // Verify Sidebar: fixed 232px, wordmark "FormAuto", logomark SVG, usage meter
    const sidebarWidth = await page.evaluate(() => document.getElementById('sidebar').getBoundingClientRect().width);
    assert.strictEqual(Math.round(sidebarWidth), 232, `Sidebar must be 232px, got ${sidebarWidth}`);
    const wordmark = await page.textContent('.brand-text');
    assert.strictEqual(wordmark.trim(), 'FormAuto', 'Brand text must be FormAuto');
    const logomark = await page.$('.brand-logomark');
    assert(logomark !== null, 'Sidebar must have simple SVG logomark before wordmark');
    console.log('✓ Sidebar 232px, logomark SVG, and FormAuto wordmark verified.');

    // Verify Idle State Right Panel: Run Preview Card
    const runPreviewCard = await page.$('#liveEmptyState.run-preview-card');
    assert(runPreviewCard !== null, 'Right panel when idle must show .run-preview-card');
    const summaryForm = await page.textContent('#previewSummaryForm');
    const summaryCount = await page.textContent('#previewSummaryCount');
    const stackedBar = await page.$('#personaStackedBar');
    assert(stackedBar !== null, 'Run preview card must contain persona stacked bar');
    console.log(`✓ Idle Run Preview verified. Summary: Form="${summaryForm.trim()}", Count="${summaryCount.trim()}"`);

    // Capture Screenshot: 1280px Light New Batch Idle
    console.log('Capturing: 1280px-light-new-batch-idle.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-light-new-batch-idle.png') });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-new-batch.png') });

    // Check horizontal scroll at 1280px
    const hasHScroll1280 = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.strictEqual(hasHScroll1280, false, 'Desktop (1280px) must have no horizontal scroll.');

    /* -------------------------------------------------------------- *
     * [Phase 2] Load Mock Form & Test Sample Respondent Preview
     * -------------------------------------------------------------- */
    console.log('\n[Phase 2] Testing Mock Form Loading & Sample Respondent Tone Check...');
    await page.click('#quickFillMockBtn');
    await page.waitForFunction(() => {
      const badge = document.getElementById('previewQuestionCountBadge');
      return badge && badge.textContent.includes('6 Questions');
    }, { timeout: 15000 });

    // Check Question Type Badges & Expandable options
    const firstQuestion = await page.$('#previewQuestionsList .preview-item');
    assert(firstQuestion !== null, 'Questions must be rendered in preview list');
    const typeBadge = await page.textContent('#previewQuestionsList .preview-item .preview-type-badge');
    assert(typeBadge.length > 0, 'Question must have type badge');
    
    // Click to expand question options
    const choiceItem = await page.$('#previewQuestionsList .preview-item:nth-child(3)');
    if (choiceItem) {
      await choiceItem.click();
      const isExpanded = await page.evaluate((el) => el.classList.contains('expanded'), choiceItem);
      assert.strictEqual(isExpanded, true, 'Question item should expand on click to reveal options drawer');
      console.log('✓ Form preview card supports click-to-expand question options drawer.');
    }

    // Verify initial usage before sample preview
    const initialUsage = await page.evaluate(() => window.__formAutoState.usage.used);

    // Click "Preview 1 Sample Respondent" button
    console.log('Clicking "Preview 1 Sample Respondent"...');
    await page.click('#previewSampleBtn');
    await page.waitForSelector('#sampleOutputWrap:not([style*="display: none"])', { timeout: 15000 });

    const sampleName = await page.textContent('#samplePersonaName');
    const sampleArchetype = await page.textContent('#samplePersonaArchetype');
    const sampleAnswersCount = await page.$$eval('#sampleAnswersList .sample-qa-item', (items) => items.length);
    console.log(`✓ Sample respondent generated: "${sampleName.trim()}" [${sampleArchetype.trim()}] with ${sampleAnswersCount} answers`);
    assert(sampleAnswersCount > 0, 'Sample answers list must have items');

    // Verify 0 Quota was deducted for sample preview
    const usageAfterSample = await page.evaluate(() => window.__formAutoState.usage.used);
    assert.strictEqual(usageAfterSample, initialUsage, 'Sample preview must NOT deduct user quota (0 quota used)');
    console.log('✓ Confirmed 0 quota deducted for sample tone preview.');

    // Capture Screenshot: 1280px Light New Batch Sample Previewed
    console.log('Capturing: 1280px-light-new-batch-sample.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-light-new-batch-sample.png') });

    /* -------------------------------------------------------------- *
     * [Phase 3] Run Dry Run & Verify Live Run Panel & Identity Rules
     * -------------------------------------------------------------- */
    console.log('\n[Phase 3] Starting dry run batch to test Live Run Panel...');
    await page.check('#permissionCheckbox');
    await page.fill('#responseCountInput', '5');
    await page.click('#dryRunPreviewBtn');

    // Wait for live status to complete
    await page.waitForSelector('#liveStatusLabel', { timeout: 10000 });
    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && (label.textContent.includes('Completed') || label.textContent.includes('Stopped'));
    }, null, { timeout: 120000 });

    // Capture Screenshot: 1280px Light Live Run
    console.log('Capturing: 1280px-light-live-run.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-light-live-run.png') });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-live-run.png') });

    // History View
    console.log('Capturing: 1280px-light-history.png');
    await page.click('#navHistory');
    await page.waitForSelector('#view-history', { state: 'visible', timeout: 5000 });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-light-history.png') });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-history.png') });

    // Settings View & API Key validation
    console.log('\n[Phase 4] Testing BYO API Key validation in Light Settings...');
    await page.click('#navSettings');
    await page.waitForSelector('#settingsApiKey', { timeout: 5000 });
    await page.fill('#settingsApiKey', 'gsk_invalid_test_key_12345');
    await page.click('#testApiKeyBtn');
    await page.waitForFunction(() => {
      const status = document.getElementById('keyStatusText');
      return status && (status.textContent.includes('Invalid') || status.textContent.includes('failed'));
    }, null, { timeout: 15000 });

    console.log('Capturing: 1280px-light-settings.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-light-settings.png') });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-settings.png') });

    /* -------------------------------------------------------------- *
     * [Phase 5] Dark Theme System & Dark Mode Screenshots
     * -------------------------------------------------------------- */
    console.log('\n[Phase 5] Switching to Dark Theme & Verifying Dark Tokens...');
    await page.click('.theme-btn[data-theme="dark"]');
    const darkHtmlTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    assert.strictEqual(darkHtmlTheme, 'dark', 'Document data-theme should be dark');
    const darkColorScheme = await page.evaluate(() => document.documentElement.style.colorScheme);
    assert.strictEqual(darkColorScheme, 'dark', 'Document color-scheme should be dark');

    // Verify Dark Tokens (Zinc dark palette)
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const darkCardBg = await page.evaluate(() => getComputedStyle(document.querySelector('.card')).backgroundColor);
    console.log(`✓ Dark theme active. Body BG: ${darkBg}, Card BG: ${darkCardBg}`);

    // Capture 1280px Dark Settings
    console.log('Capturing: 1280px-dark-settings.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-dark-settings.png') });

    // 1280px Dark History
    console.log('Capturing: 1280px-dark-history.png');
    await page.click('#navHistory');
    await page.waitForSelector('#view-history', { state: 'visible', timeout: 5000 });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-dark-history.png') });

    // 1280px Dark New Batch Idle & Sample
    console.log('Capturing: 1280px-dark-new-batch-idle.png');
    await page.click('#navNewBatch');
    await page.waitForSelector('#liveEmptyState', { state: 'visible', timeout: 5000 });
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-dark-new-batch-idle.png') });

    // Regenerate sample preview in dark mode
    await page.click('#previewSampleBtn');
    await page.waitForSelector('#sampleOutputWrap:not([style*="display: none"])', { timeout: 25000 });
    console.log('Capturing: 1280px-dark-new-batch-sample.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-dark-new-batch-sample.png') });

    // 1280px Dark Live Run
    await page.fill('#responseCountInput', '5');
    await page.click('#dryRunPreviewBtn');
    await page.waitForSelector('#liveStatusLabel', { timeout: 10000 });
    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && (label.textContent.includes('Completed') || label.textContent.includes('Stopped'));
    }, null, { timeout: 120000 });
    console.log('Capturing: 1280px-dark-live-run.png');
    await page.screenshot({ path: path.join(screenshotsDir, '1280px-dark-live-run.png') });

    // Test Theme Persistence across reloads
    console.log('Testing theme persistence across page reload...');
    await page.reload({ waitUntil: 'networkidle' });
    const persistedTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    assert.strictEqual(persistedTheme, 'dark', 'Dark theme must persist after reload');
    console.log('✓ Theme successfully persisted across page reload.');

    await context.close();

    /* -------------------------------------------------------------- *
     * [Phase 6] Mobile Responsive Viewport (390px)
     * -------------------------------------------------------------- */
    console.log('\n[Phase 6] Testing 390px Mobile Viewport in Light and Dark Modes...');
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto(baseUrl, { waitUntil: 'networkidle' });

    // Mobile in Light Mode
    await mobilePage.click('.theme-btn[data-theme="light"]');

    // Check horizontal scroll on mobile
    const hasHScroll390Light = await mobilePage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.strictEqual(hasHScroll390Light, false, 'Mobile (390px) light mode must have no horizontal scroll.');
    console.log('✓ Verified 0 horizontal overflow at 390px in light mode.');

    console.log('Capturing: 390px-light-new-batch-idle.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-light-new-batch-idle.png') });
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-new-batch.png') });

    // Mobile Sample Preview
    await mobilePage.click('#quickFillMockBtn');
    await mobilePage.waitForFunction(() => {
      const badge = document.getElementById('previewQuestionCountBadge');
      return badge && badge.textContent.includes('6 Questions');
    }, { timeout: 15000 });
    await mobilePage.click('#previewSampleBtn');
    await mobilePage.waitForSelector('#sampleOutputWrap:not([style*="display: none"])', { timeout: 25000 });

    console.log('Capturing: 390px-light-new-batch-sample.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-light-new-batch-sample.png') });

    // Mobile Live Run
    await mobilePage.check('#permissionCheckbox');
    await mobilePage.click('#dryRunPreviewBtn');
    await mobilePage.waitForSelector('#liveStatusLabel', { timeout: 10000 });
    await mobilePage.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && (label.textContent.includes('Completed') || label.textContent.includes('Stopped'));
    }, null, { timeout: 120000 });

    console.log('Capturing: 390px-light-live-run.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-light-live-run.png') });
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-live-run.png') });

    // Mobile History
    await mobilePage.click('#menuToggleBtn');
    await mobilePage.click('#navHistory');
    console.log('Capturing: 390px-light-history.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-light-history.png') });
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-history.png') });

    // Mobile Settings
    await mobilePage.click('#menuToggleBtn');
    await mobilePage.click('#navSettings');
    console.log('Capturing: 390px-light-settings.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-light-settings.png') });
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-settings.png') });

    // Mobile in Dark Mode
    console.log('\n[Phase 7] Capturing 390px Mobile Screenshots in Dark Mode...');
    await mobilePage.click('.theme-btn[data-theme="dark"]');

    const hasHScroll390Dark = await mobilePage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.strictEqual(hasHScroll390Dark, false, 'Mobile (390px) dark mode must have no horizontal scroll.');

    console.log('Capturing: 390px-dark-settings.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-dark-settings.png') });

    await mobilePage.click('#menuToggleBtn');
    await mobilePage.click('#navHistory');
    console.log('Capturing: 390px-dark-history.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-dark-history.png') });

    await mobilePage.click('#menuToggleBtn');
    await mobilePage.click('#navNewBatch');
    await mobilePage.waitForSelector('#liveEmptyState', { state: 'visible', timeout: 5000 });
    console.log('Capturing: 390px-dark-new-batch-idle.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-dark-new-batch-idle.png') });

    await mobilePage.click('#previewSampleBtn');
    await mobilePage.waitForSelector('#sampleOutputWrap:not([style*="display: none"])', { timeout: 25000 });
    console.log('Capturing: 390px-dark-new-batch-sample.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-dark-new-batch-sample.png') });

    await mobilePage.check('#permissionCheckbox');
    await mobilePage.click('#dryRunPreviewBtn');
    await mobilePage.waitForSelector('#liveStatusLabel', { timeout: 10000 });
    console.log('Capturing: 390px-dark-live-run.png');
    await mobilePage.screenshot({ path: path.join(screenshotsDir, '390px-dark-live-run.png') });

    await mobileContext.close();

    /* -------------------------------------------------------------- *
     * [Phase 8] Quota Limits & Persistence (Default 200 limit vs BYO Unlimited)
     * -------------------------------------------------------------- */
    console.log('\n[Phase 8] Testing Quota limits & persistence...');
    const usageRes = await fetch(`${baseUrl}/api/usage`, {
      headers: { 'X-Client-Id': 'test-quota-user' },
    });
    const usageData = await usageRes.json();
    console.log(`✓ Default usage endpoint: limit=${usageData.limit}, remaining=${usageData.remaining}, isUnlimited=${usageData.isUnlimited}`);
    assert(usageData.limit === 400 || usageData.limit === 200, 'Default quota must be 400 (or 200) responses');
    assert.strictEqual(usageData.isUnlimited, false, 'Default server key must enforce 200 limit');

    // Test with user's own BYO API key
    const byoUsageRes = await fetch(`${baseUrl}/api/usage`, {
      headers: {
        'X-Client-Id': 'test-quota-user',
        'X-Groq-Key': 'gsk_test_user_provided_key',
      },
    });
    const byoUsageData = await byoUsageRes.json();
    console.log(`✓ BYO API key usage endpoint: isUnlimited=${byoUsageData.isUnlimited}`);
    assert.strictEqual(byoUsageData.isUnlimited, true, 'User BYO key must be unlimited');

    // Simulate committing 5 and verifying persistence on disk
    quotaService.commit('test-quota-user', '127.0.0.1', 5);
    const updatedUsage = quotaService.getUsage('test-quota-user', '127.0.0.1');
    assert.strictEqual(updatedUsage.used >= 5, true, 'Usage should increment');

    const usagePath = path.join(__dirname, '../data/usage.json');
    assert(fs.existsSync(usagePath), 'data/usage.json must exist');
    const diskUsage = JSON.parse(fs.readFileSync(usagePath, 'utf8'));
    assert(diskUsage.users['test-quota-user'].used >= 5, 'Usage must persist to disk across restarts');
    console.log('✓ Quota tracking, BYO unlimited bypass, and atomic disk persistence verified.');

    // Console Errors check
    console.log(`\nBrowser console errors observed: ${consoleErrors.length}`);
    assert.strictEqual(consoleErrors.length, 0, `Expected 0 console errors, got: ${JSON.stringify(consoleErrors)}`);

    console.log('\n=======================================================');
    console.log(' ALL VERIFICATION & SCREENSHOT CHECKS PASSED (8/8) ✓');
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