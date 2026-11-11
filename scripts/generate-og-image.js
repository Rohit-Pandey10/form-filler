const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function generateOgImages() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1, // 1200x630 1x for crisp lightweight JPEG (< 80KB) ideal for WhatsApp/Twitter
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
      padding: 48px 56px 40px;
      position: relative;
    }

    /* Ambient spotlight glow */
    .spotlight {
      position: absolute;
      top: -100px;
      right: 150px;
      width: 650px;
      height: 450px;
      background: radial-gradient(ellipse at center, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0) 70%);
      pointer-events: none;
      z-index: 1;
    }

    /* Subtle grid overlay */
    .grid-bg {
      position: absolute;
      inset: 0;
      background-image: 
        linear-gradient(to right, rgba(255, 255, 255, 0.035) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
      background-size: 32px 32px;
      mask-image: radial-gradient(circle at 60% 40%, black 50%, transparent 90%);
      -webkit-mask-image: radial-gradient(circle at 60% 40%, black 50%, transparent 90%);
      pointer-events: none;
      z-index: 1;
    }

    /* Container */
    .container {
      position: relative;
      z-index: 2;
      display: flex;
      flex-direction: column;
      height: 100%;
      justify-content: space-between;
    }

    /* Main two-column body */
    .hero-split {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 40px;
      margin-top: 10px;
    }

    /* Left column */
    .left-col {
      width: 580px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .brand-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-icon {
      width: 38px;
      height: 38px;
      background: #111113;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.8);
    }

    .brand-title {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 24px;
      font-weight: 700;
      color: #ffffff;
      letter-spacing: -0.02em;
    }

    .badge-pill {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #a1a1a1;
      background: #121214;
      border: 1px solid #27272a;
      padding: 4px 10px;
      border-radius: 9999px;
    }

    .headline {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 46px;
      font-weight: 700;
      line-height: 1.15;
      letter-spacing: -0.035em;
      color: #ffffff;
      background: linear-gradient(180deg, #ffffff 50%, #b0b0b0 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .subheadline {
      font-size: 18px;
      line-height: 1.45;
      color: #a1a1a1;
      font-weight: 400;
    }

    .cta-row {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-top: 6px;
    }

    .cta-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: #ffffff;
      color: #09090b;
      font-weight: 600;
      font-size: 14px;
      padding: 10px 20px;
      border-radius: 8px;
      box-shadow: 0 4px 16px rgba(255, 255, 255, 0.15);
    }

    .quota-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.25);
      color: #34d399;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
      font-weight: 600;
      padding: 8px 14px;
      border-radius: 8px;
    }

    .green-dot {
      width: 7px;
      height: 7px;
      background: #10b981;
      border-radius: 50%;
      box-shadow: 0 0 8px #10b981;
    }

    /* Right column: floating UI mockup card */
    .right-col {
      width: 480px;
      perspective: 1000px;
    }

    .ui-mock-card {
      background: #09090b;
      border: 1px solid #27272a;
      border-radius: 14px;
      padding: 22px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(255, 255, 255, 0.06);
      transform: rotate(2deg);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #1f1f23;
      padding-bottom: 12px;
    }

    .window-dots {
      display: flex;
      gap: 6px;
    }

    .w-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #27272a;
    }

    .card-url-bar {
      background: #141416;
      border: 1px solid #27272a;
      border-radius: 6px;
      padding: 8px 12px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      color: #888888;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .parsed-badge {
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 600;
    }

    .mock-metrics {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }

    .metric-box {
      background: #111113;
      border: 1px solid #1f1f23;
      border-radius: 8px;
      padding: 10px 12px;
    }

    .metric-title {
      font-family: 'JetBrains Mono', monospace;
      font-size: 10px;
      text-transform: uppercase;
      color: #71717a;
    }

    .metric-val {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 18px;
      font-weight: 700;
      color: #ffffff;
      margin-top: 2px;
    }

    .mock-row {
      background: #111113;
      border: 1px solid #1f1f23;
      border-radius: 8px;
      padding: 10px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
    }

    .row-persona {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .avatar {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #27272a;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 600;
      color: #ffffff;
    }

    .persona-bar {
      display: flex;
      height: 5px;
      border-radius: 3px;
      overflow: hidden;
      margin-top: 4px;
    }
    .p-1 { width: 40%; background: #3b82f6; }
    .p-2 { width: 25%; background: #10b981; }
    .p-3 { width: 20%; background: #f59e0b; }
    .p-4 { width: 15%; background: #ec4899; }

    /* Footer feature badges */
    .footer-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 14px;
      border-top: 1px solid #18181b;
      font-size: 13px;
      color: #71717a;
    }

    .features-list {
      display: flex;
      gap: 20px;
      align-items: center;
    }

    .feature-item {
      display: flex;
      align-items: center;
      gap: 6px;
      color: #a1a1a1;
      font-weight: 500;
      font-size: 13px;
    }

    .feature-item svg {
      color: #10b981;
    }
  </style>
</head>
<body>
  <div class="spotlight"></div>
  <div class="grid-bg"></div>

  <div class="container">
    <div class="hero-split">
      <!-- Left Column -->
      <div class="left-col">
        <div class="brand-row">
          <div class="brand-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
            </svg>
          </div>
          <span class="brand-title">FormAuto</span>
          <span class="badge-pill">AI Automation Engine</span>
        </div>

        <h1 class="headline">Simulate Realistic Audiences for Any Google Form</h1>
        <p class="subheadline">
          Autonomous synthetic respondents with distinct demographic personas, authentic typing emulation, and instant statistical analysis powered by Groq LPUs.
        </p>

        <div class="cta-row">
          <div class="cta-btn">
            <span>Automate Form</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </div>
          <div class="quota-badge">
            <span class="green-dot"></span>
            <span>400 Free Responses</span>
          </div>
        </div>
      </div>

      <!-- Right Column: Floating Mockup Card -->
      <div class="right-col">
        <div class="ui-mock-card">
          <div class="card-top">
            <div class="window-dots">
              <div class="w-dot"></div>
              <div class="w-dot"></div>
              <div class="w-dot"></div>
            </div>
            <span style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #a1a1a1;">Live Batch Run</span>
          </div>

          <div class="card-url-bar">
            <span>docs.google.com/forms/d/e/...</span>
            <span class="parsed-badge">6 Questions</span>
          </div>

          <div class="mock-metrics">
            <div class="metric-box">
              <div class="metric-title">Responses</div>
              <div class="metric-val">25 <span style="font-size: 12px; color: #71717a; font-weight: 500;">/ 25</span></div>
            </div>
            <div class="metric-box">
              <div class="metric-title">Throughput</div>
              <div class="metric-val">&lt; 1.2s <span style="font-size: 12px; color: #10b981; font-weight: 500;">HTTP</span></div>
            </div>
          </div>

          <div>
            <div style="display: flex; justify-content: space-between; font-size: 11px; color: #71717a; font-family: 'JetBrains Mono', monospace; margin-bottom: 2px;">
              <span>Persona Distribution</span>
              <span style="color: #ffffff;">100% Mix</span>
            </div>
            <div class="persona-bar">
              <div class="p-1"></div>
              <div class="p-2"></div>
              <div class="p-3"></div>
              <div class="p-4"></div>
            </div>
          </div>

          <div class="mock-row">
            <div class="row-persona">
              <div class="avatar">PS</div>
              <div>
                <div style="font-weight: 600; color: #ffffff;">Priya Sharma · 27</div>
                <div style="font-size: 10px; color: #71717a;">Senior Cloud Architect · Skeptical</div>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; color: #34d399; font-weight: 600; font-size: 11px;">
              <span class="green-dot"></span> Done
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Footer Bar -->
    <div class="footer-bar">
      <div class="features-list">
        <div class="feature-item">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
          No Credit Card Required
        </div>
        <div class="feature-item">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
          Direct HTTP Submission
        </div>
        <div class="feature-item">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
          Instant CSV Export
        </div>
      </div>
      <div style="font-family: 'JetBrains Mono', monospace; font-size: 12px; color: #52525b;">https://form-filler-rohit.vercel.app</div>
    </div>
  </div>
</body>
</html>
  `;

  await page.setContent(htmlContent, { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });

  // Output 1: High quality progressive JPEG (optimized under 80 KB for WhatsApp/Telegram/Facebook)
  const outJpg = path.join(__dirname, '../public/og-image.jpg');
  await page.screenshot({ path: outJpg, type: 'jpeg', quality: 85 });
  const jpgSize = fs.statSync(outJpg).size;
  console.log(`✓ Successfully generated og-image.jpg at: ${outJpg} (${Math.round(jpgSize / 1024)} KB)`);

  // Output 2: High DPI PNG (for Twitter / LinkedIn)
  const outPng = path.join(__dirname, '../public/og-image.png');
  await page.screenshot({ path: outPng, type: 'png' });
  const pngSize = fs.statSync(outPng).size;
  console.log(`✓ Successfully generated og-image.png at: ${outPng} (${Math.round(pngSize / 1024)} KB)`);

  await browser.close();
}

generateOgImages().catch((err) => {
  console.error('Failed to generate OG images:', err);
  process.exit(1);
});
