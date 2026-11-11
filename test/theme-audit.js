const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const app = require('../server/index');

function parseRgb(colorStr) {
  const m = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
  return null;
}

function getLuminance(r, g, b) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function getContrast(rgb1, rgb2) {
  const l1 = getLuminance(rgb1[0], rgb1[1], rgb1[2]);
  const l2 = getLuminance(rgb2[0], rgb2[1], rgb2[2]);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function runThemeAudit() {
  console.log('====================================================');
  console.log('STARTING SECTION 4: THEME, CONTRAST & RESPONSIVE AUDIT');
  console.log('====================================================\n');

  const screenshotsDir = path.join(__dirname, '../artifacts/screenshots');
  fs.mkdirSync(screenshotsDir, { recursive: true });

  const server = http.createServer(app);
  const port = await new Promise((resolve) => server.listen(0, () => resolve(server.address().port)));
  const baseUrl = `http://localhost:${port}`;
  console.log(`Ephemeral server running at ${baseUrl}`);

  const browser = await chromium.launch({ headless: true });

  const viewports = [
    { name: 'desktop', width: 1280, height: 900 },
    { name: 'mobile', width: 390, height: 844 },
  ];

  const themes = ['light', 'dark'];
  const views = ['landing', 'new-batch', 'live-run', 'history', 'settings'];

  const results = {
    contrastIssues: [],
    overflowIssues: [],
    fontFamilyIssues: [],
    checkedElements: 0,
  };

  for (const vp of viewports) {
    for (const theme of themes) {
      console.log(`\nAuditing Viewport: ${vp.name} (${vp.width}x${vp.height}) | Theme: ${theme.toUpperCase()}`);

      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        colorScheme: theme,
      });

      const page = await context.newPage();
      await page.goto(baseUrl, { waitUntil: 'networkidle' });

      // Apply theme explicitly via html attribute
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
        localStorage.setItem('formauto_theme', t);
      }, theme);

      // Audit each view
      for (const viewId of views) {
        // Switch view via nav button click
        await page.evaluate((id) => {
          const navBtn = document.querySelector(`.nav-link[data-view="${id}"]`);
          if (navBtn) navBtn.click();
        }, viewId);

        await page.waitForTimeout(200);

        // Take screenshot of each view
        const shotPath = path.join(screenshotsDir, `${viewId}-${theme}-${vp.name}.png`);
        await page.screenshot({ path: shotPath, fullPage: false });

        // Run in-page accessibility and layout assertions
        const viewAudit = await page.evaluate((currentViewId) => {
          const viewContainer = document.getElementById(`view-${currentViewId}`);
          if (!viewContainer) return { elements: [], overflows: [], fontIssues: [] };

          const visibleElements = [];
          const overflows = [];
          const fontIssues = [];

          const walker = document.createTreeWalker(viewContainer, NodeFilter.SHOW_ELEMENT);
          let node;
          while ((node = walker.nextNode())) {
            const style = window.getComputedStyle(node);
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
              continue;
            }

            const text = (node.innerText || '').trim();
            if (text && node.children.length === 0) {
              const rect = node.getBoundingClientRect();
              if (rect.width > 0 && rect.height > 0) {
                let effectiveBg = style.backgroundColor;
                let p = node.parentElement;
                while (p && (effectiveBg === 'transparent' || effectiveBg === 'rgba(0, 0, 0, 0)')) {
                  effectiveBg = window.getComputedStyle(p).backgroundColor;
                  p = p.parentElement;
                }
                visibleElements.push({
                  tag: node.tagName,
                  text: text.slice(0, 40),
                  color: style.color,
                  bgColor: effectiveBg,
                  fontSize: parseFloat(style.fontSize),
                  fontFamily: style.fontFamily,
                });
              }
            }

            // Check horizontal overflow
            if (node.scrollWidth > node.clientWidth + 2 && style.overflowX !== 'auto' && style.overflowX !== 'scroll') {
              // Ignore intentional wide tables with scroll or text-overflow ellipsis
              if (!node.classList.contains('table-container') && !node.classList.contains('data-table') && style.textOverflow !== 'ellipsis') {
                overflows.push({
                  tag: node.tagName,
                  class: node.className,
                  scrollWidth: node.scrollWidth,
                  clientWidth: node.clientWidth,
                });
              }
            }
          }

          return { elements: visibleElements, overflows, fontIssues };
        }, viewId);

        results.checkedElements += viewAudit.elements.length;

        // Verify contrast for text elements
        for (const el of viewAudit.elements) {
          const textColor = parseRgb(el.color);
          let bgColor = parseRgb(el.bgColor);

          // If background is transparent/pure zero alpha, fallback to page background token
          if (!bgColor || el.bgColor === 'transparent' || el.bgColor === 'rgba(0, 0, 0, 0)') {
            bgColor = theme === 'dark' ? [17, 17, 19] : [255, 255, 255];
          }

          if (textColor && bgColor) {
            const ratio = getContrast(textColor, bgColor);
            const minRequired = el.fontSize >= 18 ? 3.0 : 4.5;
            if (ratio < minRequired) {
              results.contrastIssues.push({
                view: viewId,
                theme,
                viewport: vp.name,
                text: el.text,
                ratio: ratio.toFixed(2),
                required: minRequired,
              });
            }
          }

          // Check font consistency (Inter for text, JetBrains Mono for numbers/code)
          if (!el.fontFamily.includes('Inter') && !el.fontFamily.includes('JetBrains Mono') && !el.fontFamily.includes('system-ui') && !el.fontFamily.includes('-apple-system')) {
            results.fontFamilyIssues.push({
              view: viewId,
              text: el.text,
              font: el.fontFamily,
            });
          }
        }

        if (viewAudit.overflows.length > 0) {
          results.overflowIssues.push({
            view: viewId,
            theme,
            viewport: vp.name,
            overflows: viewAudit.overflows,
          });
        }
      }

      await context.close();
    }
  }

  // =========================================================================
  // REAL BATCH TEST: Run 5-response batch on mock-form with screenshots
  // =========================================================================
  console.log('\nRunning real 5-response batch against mock form in both themes...');
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      colorScheme: theme,
    });
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      localStorage.setItem('formauto_theme', t);
    }, theme);

    // Navigate to new-batch setup view
    await page.evaluate(() => {
      const btn = document.querySelector('.nav-link[data-view="new-batch"]');
      if (btn) btn.click();
    });
    await page.waitForTimeout(300);

    // Quick-fill mock form URL
    await page.click('#quickFillMockBtn');
    await page.waitForTimeout(500);

    // Click permission checkbox
    await page.check('#permissionCheckbox');

    // Run Dry Run batch of 5
    await page.click('#dryRunPreviewBtn');
    await page.waitForTimeout(1500);

    // Wait until completed
    await page.waitForFunction(() => {
      const label = document.getElementById('liveStatusLabel');
      return label && (label.textContent === 'Completed' || label.textContent === 'Done');
    }, { timeout: 15000 });

    const finalScreenshot = path.join(screenshotsDir, `batch-completed-5-${theme}.png`);
    await page.screenshot({ path: finalScreenshot, fullPage: false });
    console.log(`✓ 5-response batch completed in ${theme} mode. Screenshot: ${finalScreenshot}`);

    // Verify counters in UI
    const counters = await page.evaluate(() => ({
      progressVal: document.getElementById('statProgressVal')?.textContent,
      progressPct: document.getElementById('statProgressPct')?.textContent,
      completed: document.getElementById('metricCompletedCount')?.textContent,
      remaining: document.getElementById('metricRemainingCount')?.textContent,
      failures: document.getElementById('statFailuresVal')?.textContent,
      submissionsTabCount: document.getElementById('responsesTabCount')?.textContent,
      tableRows: document.querySelectorAll('#responsesTableBody tr').length,
    }));

    console.log(`UI Counters (${theme}):`, counters);
    assert.strictEqual(counters.progressVal, '5 of 5', 'Progress headline must be 5 of 5');
    assert.strictEqual(counters.progressPct, '100%', 'Progress pct must be 100%');
    assert.strictEqual(counters.completed, '5', 'Completed count must be 5');
    assert.strictEqual(counters.remaining, '0', 'Remaining count must be 0');
    assert.strictEqual(counters.failures, '0', 'Failures count must be 0');
    assert.strictEqual(counters.submissionsTabCount, '5', 'Submissions tab count must be 5');
    assert.strictEqual(counters.tableRows, 5, 'Responses table must have exactly 5 rows');

    await context.close();
  }

  await browser.close();
  server.close();

  console.log('\n====================================================');
  console.log('AUDIT SUMMARY:');
  console.log(`Total Elements Checked: ${results.checkedElements}`);
  console.log(`Contrast Issues: ${results.contrastIssues.length}`);
  console.log(`Overflow Issues: ${results.overflowIssues.length}`);
  console.log(`Font Family Issues: ${results.fontFamilyIssues.length}`);
  console.log('====================================================\n');

  if (results.contrastIssues.length > 0) {
    console.log('Contrast warnings (samples):', results.contrastIssues.slice(0, 5));
  }
  if (results.overflowIssues.length > 0) {
    console.log('Overflow warnings:', results.overflowIssues);
  }

  return results;
}

if (require.main === module) {
  runThemeAudit().catch((err) => {
    console.error('Audit failed:', err);
    process.exit(1);
  });
}

module.exports = { runThemeAudit };
