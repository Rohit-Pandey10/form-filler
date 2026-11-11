# FormAuto — Context Map & Architecture (`index.md`)

## 1. App Architecture & File Locations
- **Backend Entry**: `server/index.js` (Express 5.3 server with Serverless adapter)
- **Vercel Serverless Function**: `api/index.js`
- **Frontend Core**:
  - `public/index.html`: Main SPA document with 4 distinct views (`new-batch`, `live-run`, `history`, `settings`)
  - `public/styles.css`: CSS design system, color variables, layout, responsive queries
  - `public/app.js`: State store (`__formAutoState`), SSE streaming client, batch runner, DOM listeners
- **Automation & LLM Services**:
  - `server/services/formAutomation.js`: Form parser (Cheerio HTTP & Playwright Chromium) and batch submission executor
  - `server/services/groqService.js`: Groq AI client, persona engine, fallback model cascade
  - `server/services/quotaService.js`: Client & IP quota enforcement (200 responses default)
- **Test Suites**:
  - `test/verify.test.js`: End-to-end automation test suite
  - `test/runner.test.js`: Batch state machine and Direct HTTP parser tests
  - `test/vercel.test.js`: Vercel Serverless deployment verification
  - `test/theme-audit.js`: Contrast ratio & responsive layout verification

## 2. Key Data Models & State Stores
- **State Store (`window.__formAutoState`)**:
  - `activeBatch`: Current running/paused/completed batch state, progress counters, logs, submissions
  - `batches`: Historical batches stored in `localStorage`
  - `settings`: API keys, default models (`openai/gpt-oss-20b`), typing jitter, region flavour, mock mode
- **Batch Object**: `{ id, formUrl, count, completed, failed, total, status, logs: [], results: [] }`
- **Question Schema**: `{ id, index, title, description, type, required, options: [], entryId }`

## 3. Key API Endpoints
- `GET /api/health`: Health status & serverless flag
- `GET /api/models`: Candidate Groq LLM models
- `GET /api/usage`: Current IP/Client quota usage
- `POST /api/parse`: Cheerio/Playwright form schema parser
- `POST /api/start-batch` / `/api/batch-start`: Initiates batch run
- `GET /api/stream-progress/:batchId`: Server-Sent Events (SSE) live updates
- `POST /api/batch-stop/:batchId`: Cancels active batch
- `POST /api/pause-batch/:batchId` & `/api/resume-batch/:batchId`: Batch flow control
- `POST /api/submit-single`: Client-orchestrated serverless submission
