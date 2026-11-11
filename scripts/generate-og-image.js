const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function generateOgImage() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 2, // High DPI render (2400x1260 downscaled to crisp 1200x630)
  });

  const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@600;700&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet">
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      width: 1200px;
      height: 630px;
      overflow: hidden;
      background-color: #000000;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #ededed;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 56px 64px 48px;
      position: relative;
    }

    /* Ambient spotlight glow */
    .spotlight {
      position: absolute;
      top: -140px;
      left: 50%;
      transform: translateX(-50%);
      width: 800px;
      height: 400px;
      background: radial-gradient(ellipse at center, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0) 70%);
      pointer-events: none;
      z-index: 1;
    }

    /* Subtle grid overlay */
    .grid-bg {
      position: absolute;
      inset: 0;
      background-image: 
        linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px);
      background-size: 32px 32px;
      mask-image: radial-gradient(circle at 50% 30%, black 40%, transparent 85%);
      -webkit-mask-image: radial-gradient(circle at 50% 30%, black 40%, transparent 85%);
      pointer-events: none;
      z-index: 1;
    }

    /* Content container */
    .content {
      position: relative;
      z-index: 2;
      display: flex;
      flex-direction: column;
      height: 100%;
      justify-content: space-between;
    }

    /* Top branding bar */
    .top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .brand-icon {
      width: 44px;
      height: 44px;
      background: #09090b;
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.15);
    }

    .brand-name {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #ffffff;
    }

    .brand-pill {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #888888;
      background: #111111;
      border: 1px solid #222222;
      padding: 4px 10px;
      border-radius: 9999px;
      font-weight: 600;
      margin-left: 6px;
    }

    .status-badge {
      display: flex;
      align-items: center;
      gap: 8px;
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.25);
      padding: 6px 14px;
      border-radius: 9999px;
      font-size: 13px;
      font-weight: 600;
      color: #34d399;
      font-family: 'JetBrains Mono', monospace;
    }

    .status-dot {
      width: 8px;
      height: 8px;
      background: #10b981;
      border-radius: 50%;
      box-shadow: 0 0 10px #10b981;
    }

    /* Hero section */
    .hero {
      margin-top: 16px;
    }

    .headline {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 54px;
      font-weight: 700;
      line-height: 1.12;
      letter-spacing: -0.035em;
      color: #ffffff;
      max-width: 980px;
      background: linear-gradient(180deg, #ffffff 40%, #a1a1a1 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .subheadline {
      margin-top: 16px;
      font-size: 21px;
      line-height: 1.45;
      color: #a1a1a1;
      max-width: 920px;
      font-weight: 400;
    }

    /* Cards grid */
    .cards-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 18px;
      margin-top: 28px;
    }

    .feature-card {
      background: #09090b;
      border: 1px solid #1f1f23;
      border-radius: 14px;
      padding: 20px 22px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 140px;
    }

    .card-label {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #71717a;
    }

    .card-val {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 26px;
      font-weight: 700;
      color: #ffffff;
      letter-spacing: -0.02em;
    }

    .card-desc {
      font-size: 12px;
      color: #888888;
      line-height: 1.4;
    }

    .persona-bar {
      display: flex;
      height: 6px;
      border-radius: 3px;
      overflow: hidden;
      margin-top: 8px;
      background: #27272a;
    }
    .bar-seg1 { width: 40%; background: #3b82f6; }
    .bar-seg2 { width: 25%; background: #10b981; }
    .bar-seg3 { width: 20%; background: #f59e0b; }
    .bar-seg4 { width: 15%; background: #ec4899; }

    /* Footer meta */
    .footer-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 14px;
      border-top: 1px solid #18181b;
      font-size: 13px;
      color: #71717a;
    }

    .footer-tags {
      display: flex;
      gap: 16px;
      align-items: center;
    }

    .footer-tag {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .dot-separator {
      color: #3f3f46;
    }
  </style>
</head>
<body>
  <div class="spotlight"></div>
  <div class="grid-bg"></div>

  <div class="content">
    <!-- Top Bar -->
    <div class="top-bar">
      <div class="brand">
        <div class="brand-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
          </svg>
        </div>
        <span class="brand-name">FormAuto</span>
        <span class="brand-pill">AI Automation Engine</span>
      </div>

      <div class="status-badge">
        <span class="status-dot"></span>
        <span>400 FREE RESPONSES</span>
      </div>
    </div>

    <!-- Main Headline -->
    <div class="hero">
      <h1 class="headline">Simulate Realistic Audiences for Any Google Form</h1>
      <p class="subheadline">
        Autonomous synthetic respondents with distinct personas, authentic demographic distribution, and instant statistical analysis powered by Groq LPUs.
      </p>
    </div>

    <!-- 3 Cards -->
    <div class="cards-row">
      <div class="feature-card">
        <div class="card-label">Persona Distribution</div>
        <div class="persona-bar">
          <div class="bar-seg1"></div>
          <div class="bar-seg2"></div>
          <div class="bar-seg3"></div>
          <div class="bar-seg4"></div>
        </div>
        <div class="card-desc">Casual (40%) · Savvy (25%) · Skeptical (20%) · Edge (15%)</div>
      </div>

      <div class="feature-card">
        <div class="card-label">LPU Performance</div>
        <div class="card-val">&lt; 1.2s <span style="font-size: 14px; font-weight: 500; color: #a1a1a1;">per respondent</span></div>
        <div class="card-desc">Zero queue latency with direct HTTP streaming execution</div>
      </div>

      <div class="feature-card">
        <div class="card-label">Zero Configuration</div>
        <div class="card-val">Paste &amp; Run</div>
        <div class="card-desc">Automatic form inspection, field typing, and full CSV export</div>
      </div>
    </div>

    <!-- Footer Bar -->
    <div class="footer-bar">
      <div class="footer-tags">
        <span class="footer-tag">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
          No Credit Card Required
        </span>
        <span class="dot-separator">·</span>
        <span class="footer-tag">BYO API Key for Unlimited</span>
        <span class="dot-separator">·</span>
        <span class="footer-tag">Vercel Geist Dark Mode</span>
      </div>
      <div>https://form-filler.vercel.app</div>
    </div>
  </div>
</body>
</html>
  `;

  await page.setContent(htmlContent, { waitUntil: 'networkidle' });
  
  // Wait for Google Fonts to be rendered
  await page.evaluate(async () => {
    await document.fonts.ready;
  });

  const outPath = path.join(__dirname, '../public/og-image.png');
  await page.screenshot({ path: outPath, type: 'png' });
  console.log('✓ Successfully generated Open Graph image at:', outPath);

  await browser.close();
}

generateOgImage().catch((err) => {
  console.error('Failed to generate OG image:', err);
  process.exit(1);
});
