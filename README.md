# AI Google Form Auto-Filler & Bulk Submissions Platform

An autonomous full-stack platform built with **Node.js/Express**, **Playwright (Chromium)**, and the **Groq API (`llama-3.1-8b-instant` & `llama-3.3-70b-versatile`)**.

**Live App:** [form-filler-rohit.vercel.app](https://form-filler-rohit.vercel.app)

Paste any Google Form URL, select from 1 to 50 responses, and the application will automatically:
1. Extract form questions, choices, descriptions, and required constraints via Playwright headless Chromium.
2. For each submission in the batch, generate a distinct dynamic persona prompt seed (pragmatic engineer, junior dev, tech lead, minimalist, etc.) with high temperature (0.85–0.95) so all responses have completely distinct wording, casing, and sentence structures.
3. Automatically fill text fields with human-like typing delays (30–90ms jitter), click matching options/checkboxes, and submit the form.
4. Wipe storage state / cookies across isolated browser contexts, inject 3–7s anti-bot jitter delays between submissions, and stream progress via Server-Sent Events (`EventSource`).
5. Verify the submission confirmation page ("Your response has been recorded") and capture verification screenshots.

---

## 🛠️ Tech Stack

- **Backend**: Node.js, Express, Playwright Chromium, `groq-sdk`, dotenv, cors, uuid
- **Frontend**: Single Page Application (HTML5, Tailwind CSS, SSE Streaming, JetBrains Mono)
- **AI Model**: `llama-3.1-8b-instant` (with rate-limit backoff retry and 70b fallback)
- **Anti-Bot Safeguards**: Isolated `BrowserContext` per iteration, cookie wiping, user-agent spoofing, `navigator.webdriver` masking, 3–7s inter-submission jitter pauses.

---

## 🚀 Quick Start

### 1. Install Dependencies & Playwright
```bash
npm install
npx playwright install chromium
```

### 2. Configure Environment
Copy `.env.example` to `.env` and set your `GROQ_API_KEY`:
```bash
cp .env.example .env
```
If `GROQ_API_KEY` is not set on the server, AI-powered endpoints will return an error prompting you to configure `GROQ_API_KEY` or supply your own key in the UI (**Settings → Bring Your Own Key**). You can also toggle **Mock Mode** for fast offline testing without an API key.

### 3. Start the Application
```bash
npm start
```
Open your browser at `http://localhost:3000`.

---

## 🧪 Testing & Verification

Run the automated end-to-end verification suite:
```bash
npm test
```
The test suite spins up an ephemeral test server, loads the local mock Google Form at `/mock-form`, extracts all 6 question types, verifies dynamic persona variation and answer uniqueness, simulates human typing jitter, executes a bulk batch of 3 submissions confirming heap memory stability, tests the SSE stream `/api/stream-progress/:batchId`, and tests clean batch abortion via `/api/batch-stop/:batchId`.

---

## 📡 Batch API Endpoints

- `POST /api/batch-start`
  - Body: `{ formUrl, count: 5, userContext, apiKey, mockAi, minDelayMs, maxDelayMs }`
  - Returns: `{ success: true, batchId, total, streamUrl }`
- `GET /api/stream-progress/:batchId`
  - Server-Sent Events (`text/event-stream`) streaming real-time `log`, `progress`, `complete`, and `stopped` events.
- `POST /api/batch-stop/:batchId`
  - Aborts an active batch cleanly.
- `GET /api/batch-status/:batchId`
  - Snapshot of batch status, completed count, and logs count.
- `POST /api/parse`
  - Extracts form schema and returns detected question types without submitting.
