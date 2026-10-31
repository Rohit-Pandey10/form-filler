let chromium = null;
try {
  chromium = require('playwright').chromium;
} catch (_) {
  // Graceful fallback for serverless environments (Netlify) where Chromium is not available
}

const cheerio = require('cheerio');
const {
  generateFormResponses,
  generateMockResponses,
  getRandomPersonaSeed,
  buildRespondentProfile,
  extractUsedSnippets,
} = require('./groqService');

/**
 * Random jitter helper between min and max ms.
 */
function randomDelay(min = 30, max = 90) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Sleep helper.
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Types text into an element with human-like keystroke delays and natural micro-pauses.
 *
 * @param {import('playwright').Page} page
 * @param {import('playwright').Locator} locator
 * @param {string} text
 * @param {Function} [onLog]
 */
async function humanType(page, locator, text, onLog = () => {}) {
  await locator.scrollIntoViewIfNeeded();
  await locator.click();
  await sleep(randomDelay(100, 250));

  // Clear existing content if any
  await locator.fill('');
  await sleep(randomDelay(50, 150));

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    await page.keyboard.type(char, { delay: randomDelay(30, 90) });

    // Occasional brief micro-pause after spaces or punctuation to mimic thought/hesitation
    if (char === ' ' && Math.random() < 0.25) {
      await sleep(randomDelay(100, 220));
    } else if (['.', ',', '?', '!'].includes(char) && Math.random() < 0.35) {
      await sleep(randomDelay(120, 280));
    }
  }
  await sleep(randomDelay(150, 300));
}

/**
 * Extract question items from a Google Form or standard HTML form using pure HTTP and Cheerio.
 * No browser binary or Playwright required; runs fast and works in serverless environments (Netlify).
 *
 * @param {string} formUrl
 * @param {string} [htmlOverride]
 * @returns {Promise<{ title: string, questions: Array }>}
 */
async function extractFormQuestionsHttp(formUrl, htmlOverride = null) {
  let html = htmlOverride;
  if (!html) {
    const res = await fetch(formUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} when fetching form`);
    }
    html = await res.text();
  }

  // 1. Google Forms FB_PUBLIC_LOAD_DATA_
  const fbMatch =
    html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(.*?);<\/script>/s) ||
    html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(.*?);/s);
  if (fbMatch) {
    try {
      const raw = JSON.parse(fbMatch[1]);
      const formData = raw[1];
      const formTitle = formData[8] || formData[0] || 'Google Form';
      const rawQuestions = formData[1] || [];
      const questions = [];

      rawQuestions.forEach((q, idx) => {
        const title = q[1];
        const desc = q[2] || '';
        const typeCode = q[3];
        const sub = q[4] && q[4][0] ? q[4][0] : null;
        const entryNum = sub ? sub[0] : null;
        const entryId = entryNum ? 'entry.' + entryNum : null;
        const required = sub ? sub[2] === 1 : false;
        const rawOptions = sub && sub[1] ? sub[1].map((o) => o[0]) : [];

        let type = 'text';
        if (typeCode === 0) type = 'text';
        else if (typeCode === 1) type = 'textarea';
        else if (typeCode === 2) type = 'radio';
        else if (typeCode === 3) type = 'dropdown';
        else if (typeCode === 4) type = 'checkbox';
        else if (typeCode === 5) type = 'scale';

        questions.push({
          id: 'q_' + idx,
          index: idx,
          title: (title || 'Question ' + (idx + 1)).trim(),
          description: desc,
          type,
          required,
          options: rawOptions,
          entryId,
        });
      });

      if (questions.length > 0) {
        return { title: formTitle, questions };
      }
    } catch (_) {}
  }

  // 2. DOM-based extraction via Cheerio
  const $ = cheerio.load(html);
  let formTitle = $('h1, .header-title, title').first().text().trim() || 'Survey Form';
  let items = $('div[role="listitem"], .Qr7Oae, .question-card, .form-group, fieldset').toArray();

  if (items.length === 0) {
    items = $('form > div, .card').toArray();
  }

  const questions = [];
  items.forEach((el, idx) => {
    const item = $(el);
    const heading = item.find('div[role="heading"], .M7eMe, h2, h3, h4, label, legend, .question-title').first();
    const headingClone = heading.clone();
    headingClone.find('span[aria-label="Required question"], .v3YIBe, .required-star').remove();
    const title = headingClone.text().trim();
    if (!title || title.length < 2) return;

    let type = 'text';
    const options = [];
    let required = item.find('.required-star, [aria-label*="Required"], span[aria-required="true"]').length > 0;
    let entryId = null;

    const input = item.find('input, textarea, select').first();
    if (input.length) {
      const name = input.attr('name') || '';
      if (name.startsWith('entry.')) entryId = name;
      const tag = input.prop('tagName').toLowerCase();
      const inputType = (input.attr('type') || '').toLowerCase();

      if (tag === 'textarea') type = 'textarea';
      else if (tag === 'select') {
        type = 'dropdown';
        item.find('select option').each((_, opt) => {
          const val = $(opt).text().trim();
          if (val && !val.includes('Choose') && !val.includes('Select')) options.push(val);
        });
      } else if (inputType === 'radio') {
        type = 'radio';
        item.find('input[type="radio"]').each((_, r) => {
          const parent = $(r).closest('label, div');
          options.push(parent.text().trim());
        });
      } else if (inputType === 'checkbox') {
        type = 'checkbox';
        item.find('input[type="checkbox"]').each((_, c) => {
          const parent = $(c).closest('label, div');
          options.push(parent.text().trim());
        });
      }
    } else {
      if (item.find('[role="radiogroup"], [role="radio"]').length) {
        type = 'radio';
        item.find('[role="radio"]').each((_, r) => {
          const optText = $(r).attr('aria-label') || $(r).text().trim();
          if (optText) options.push(optText);
        });
      } else if (item.find('[role="checkbox"]').length) {
        type = 'checkbox';
        item.find('[role="checkbox"]').each((_, c) => {
          const optText = $(c).attr('aria-label') || $(c).text().trim();
          if (optText) options.push(optText);
        });
      }
    }

    questions.push({
      id: 'q_' + idx,
      index: idx,
      title,
      description: '',
      type,
      required,
      options: [...new Set(options.filter(Boolean))],
      entryId,
    });
  });

  return { title: formTitle, questions };
}

/**
 * Extract question items from a Google Form or standard HTML form.
 *
 * @param {import('playwright').Page} page
 * @param {Function} [onLog]
 * @returns {Promise<Array>} Array of parsed question objects
 */
async function extractFormQuestions(page, onLog = () => {}) {
  onLog('info', 'Scanning page DOM for question blocks...');

  // Wait for either Google Form listitems or generic form containers
  try {
    await page.waitForSelector('div[role="listitem"], form, .freebirdFormviewerViewItemList, .Qr7Oae', {
      timeout: 10000,
    });
  } catch (e) {
    onLog('warn', 'Timeout waiting for standard list items; attempting immediate parse...');
  }

  const questions = await page.evaluate(() => {
    const results = [];
    let questionIndex = 0;

    // Detect Google Form question items: role="listitem" or .Qr7Oae
    let items = Array.from(document.querySelectorAll('div[role="listitem"], .Qr7Oae'));

    // Fallback for standard HTML forms or mock forms
    if (items.length === 0) {
      items = Array.from(document.querySelectorAll('.form-group, .question-card, fieldset, form > div'));
    }

    // If still empty, fall back to any label or input wrapper
    if (items.length === 0) {
      items = Array.from(document.querySelectorAll('label, input, textarea, select')).map((el) => el.closest('div') || el);
      // Deduplicate
      items = [...new Set(items)];
    }

    for (const item of items) {
      // 1. Title & Description
      let title = '';
      const headingEl = item.querySelector('div[role="heading"], .M7eMe, h2, h3, h4, label, legend, .question-title');
      if (headingEl) {
        const clone = headingEl.cloneNode(true);
        const reqBadge = clone.querySelector('span[aria-label="Required question"], .v3YIBe, .required-star');
        if (reqBadge) reqBadge.remove();
        title = clone.textContent.trim().replace(/\s+/g, ' ');
      }

      if (!title) {
        const inputWithLabel = item.querySelector('input, textarea, select');
        if (inputWithLabel) {
          title = inputWithLabel.getAttribute('aria-label') ||
                  inputWithLabel.getAttribute('placeholder') ||
                  inputWithLabel.getAttribute('name') ||
                  '';
        }
      }

      const hasInputs = item.querySelector('input, textarea, select, div[role="radio"], div[role="checkbox"], div[role="listbox"], div[role="radiogroup"]');
      if (!title && !hasInputs) continue;
      if (!title) title = `Question ${questionIndex + 1}`;

      // Required status
      const isRequired = !!(
        item.querySelector('span[aria-label="Required question"]') ||
        item.querySelector('.v3YIBe') ||
        item.querySelector('[aria-required="true"]') ||
        item.querySelector('[required]') ||
        headingEl?.textContent.includes('*')
      );

      // Description
      let description = '';
      const descEl = item.querySelector('div[id$="_desc"], .BHMild, .question-desc, small');
      if (descEl) {
        description = descEl.textContent.trim();
      }

      // 2. Determine Question Type and Options
      let type = 'text';
      const options = [];

      // A. Textarea / Paragraph
      if (item.querySelector('textarea, .KHxj8b')) {
        type = 'textarea';
      }
      // B. Radio / Multiple Choice
      else if (item.querySelector('div[role="radiogroup"], div[role="radio"], input[type="radio"]')) {
        type = 'radio';
        const radioEls = Array.from(item.querySelectorAll('div[role="radio"], input[type="radio"]'));
        for (const r of radioEls) {
          let labelText = '';
          const labelSpan = r.closest('label')?.querySelector('.aDTYNe') ||
                            r.parentElement?.querySelector('.aDTYNe') ||
                            r.closest('.docssharedWizToggleLabeledContainer')?.querySelector('.aDTYNe') ||
                            r.closest('label');
          if (labelSpan) {
            labelText = labelSpan.textContent.trim();
          } else {
            labelText = r.getAttribute('aria-label') || r.getAttribute('value') || r.textContent.trim();
          }
          if (labelText) {
            if (r.getAttribute('aria-label')?.includes('Other') || labelText.startsWith('Other:')) {
              labelText = 'Other';
            }
            if (!options.includes(labelText)) {
              options.push(labelText);
            }
          }
        }
      }
      // C. Checkboxes
      else if (item.querySelector('div[role="checkbox"], input[type="checkbox"]')) {
        type = 'checkbox';
        const checkEls = Array.from(item.querySelectorAll('div[role="checkbox"], input[type="checkbox"]'));
        for (const c of checkEls) {
          let labelText = '';
          const labelSpan = c.closest('label')?.querySelector('.aDTYNe') ||
                            c.parentElement?.querySelector('.aDTYNe') ||
                            c.closest('.docssharedWizToggleLabeledContainer')?.querySelector('.aDTYNe') ||
                            c.closest('label');
          if (labelSpan) {
            labelText = labelSpan.textContent.trim();
          } else {
            labelText = c.getAttribute('aria-label') || c.getAttribute('value') || c.textContent.trim();
          }
          if (labelText && !options.includes(labelText)) {
            options.push(labelText);
          }
        }
      }
      // D. Dropdown / Listbox / Select
      else if (item.querySelector('div[role="listbox"], select, div[role="combobox"]')) {
        type = 'dropdown';
        const selectEl = item.querySelector('select');
        if (selectEl) {
          Array.from(selectEl.options).forEach((opt) => {
            if (opt.value && opt.text.trim()) options.push(opt.text.trim());
          });
        }
      }
      // E. Standard Text input
      else if (item.querySelector('input[type="text"], input:not([type="hidden"])')) {
        type = 'text';
      }

      // Detect entryId if present (for direct HTTP submission)
      let entryId = null;
      const entryInput = item.querySelector('[name^="entry."]');
      if (entryInput) {
        entryId = entryInput.getAttribute('name');
      } else {
        const match = item.innerHTML.match(/entry\.(\d+)/);
        if (match) entryId = `entry.${match[1]}`;
      }

      const id = `q_${questionIndex++}`;

      results.push({
        id,
        index: questionIndex - 1,
        title,
        description,
        type,
        required: isRequired,
        options,
        entryId,
      });
    }

    return results;
  });

  onLog('info', `Successfully extracted ${questions.length} questions from form.`);
  return questions;
}

/**
 * Fills in the answers on the page using human-like delays and proper locators.
 *
 * @param {import('playwright').Page} page
 * @param {Array} questions - Array of parsed questions
 * @param {Array} answers - Array of answer objects { id, type, value }
 * @param {Function} [onLog]
 * @returns {Promise<Array>} Array of fill results per question
 */
async function fillFormQuestions(page, questions, answers, onLog = () => {}, isAborted = () => false) {
  const fillResults = [];

  let itemLocators = page.locator('div[role="listitem"], .Qr7Oae');
  let count = await itemLocators.count();

  if (count === 0) {
    itemLocators = page.locator('.form-group, .question-card, fieldset, form > div');
    count = await itemLocators.count();
  }

  for (let i = 0; i < questions.length; i++) {
    if (isAborted && isAborted()) {
      throw new Error('Batch stopped by user.');
    }
    const q = questions[i];
    const answerObj = answers.find((a) => a.id === q.id) || answers[i];
    const answerVal = answerObj?.value;

    if (answerVal === undefined || answerVal === null || answerVal === '') {
      onLog('warn', `No answer provided for question #${i + 1}: "${q.title}". Skipping...`);
      fillResults.push({ id: q.id, title: q.title, value: null, status: 'skipped' });
      continue;
    }

    onLog('info', `Filling Q#${i + 1} (${q.type}): "${q.title}" -> "${JSON.stringify(answerVal)}"`);

    try {
      const itemContainer = itemLocators.nth(q.index || i);

      if (q.type === 'text') {
        const inputLocator = itemContainer.locator('input[type="text"], input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"])').first();
        if (await inputLocator.count() > 0) {
          await humanType(page, inputLocator, String(answerVal), onLog);
        } else {
          const fallback = page.locator(`input[aria-label*="${q.title.slice(0, 20)}"]`).first();
          if (await fallback.count() > 0) {
            await humanType(page, fallback, String(answerVal), onLog);
          }
        }
      } else if (q.type === 'textarea') {
        const textareaLocator = itemContainer.locator('textarea, .KHxj8b textarea, [role="textbox"]').first();
        if (await textareaLocator.count() > 0) {
          await humanType(page, textareaLocator, String(answerVal), onLog);
        }
      } else if (q.type === 'radio') {
        const targetOption = String(answerVal).trim();
        const radioOption = itemContainer.locator(`div[role="radio"]:has-text("${targetOption}"), label:has-text("${targetOption}"), div[role="radio"][aria-label*="${targetOption}"]`).first();

        if (await radioOption.count() > 0) {
          await radioOption.scrollIntoViewIfNeeded();
          await sleep(randomDelay(100, 250));
          await radioOption.click();
          await sleep(randomDelay(100, 200));
        } else {
          const firstRadio = itemContainer.locator('div[role="radio"], input[type="radio"]').first();
          if (await firstRadio.count() > 0) {
            await firstRadio.scrollIntoViewIfNeeded();
            await firstRadio.click();
          }
        }
      } else if (q.type === 'checkbox') {
        const targets = Array.isArray(answerVal) ? answerVal : [answerVal];
        for (const target of targets) {
          const targetStr = String(target).trim();
          const checkLocator = itemContainer.locator(`div[role="checkbox"]:has-text("${targetStr}"), label:has-text("${targetStr}"), div[role="checkbox"][aria-label*="${targetStr}"]`).first();

          if (await checkLocator.count() > 0) {
            await checkLocator.scrollIntoViewIfNeeded();
            await sleep(randomDelay(80, 180));
            const isChecked = await checkLocator.getAttribute('aria-checked') === 'true';
            if (!isChecked) {
              await checkLocator.click();
              await sleep(randomDelay(80, 150));
            }
          }
        }
      } else if (q.type === 'dropdown') {
        const selectEl = itemContainer.locator('select').first();
        if (await selectEl.count() > 0) {
          await selectEl.selectOption({ label: String(answerVal) });
        } else {
          const listbox = itemContainer.locator('div[role="listbox"]').first();
          if (await listbox.count() > 0) {
            await listbox.click();
            await sleep(randomDelay(200, 400));
            const option = page.locator(`div[role="option"]:has-text("${String(answerVal).trim()}")`).first();
            if (await option.count() > 0) {
              await option.click();
            }
          }
        }
      }

      fillResults.push({ id: q.id, title: q.title, value: answerVal, status: 'filled' });
    } catch (err) {
      onLog('error', `Failed filling question "${q.title}": ${err.message}`);
      fillResults.push({ id: q.id, title: q.title, value: answerVal, status: 'error', error: err.message });
    }
  }

  return fillResults;
}

/**
 * Handle form submission and confirmation detection.
 *
 * @param {import('playwright').Page} page
 * @param {Function} [onLog]
 * @returns {Promise<{ success: boolean, confirmationText?: string, error?: string, screenshotBase64?: string }>}
 */
async function submitForm(page, onLog = () => {}) {
  onLog('info', 'Searching for form Submit button...');
  await sleep(randomDelay(400, 800));

  const submitLocators = [
    page.locator('div[role="button"]:has-text("Submit")').first(),
    page.locator('button[type="submit"]').first(),
    page.locator('span:text-is("Submit")').first(),
    page.locator('div[role="button"]:has-text("Send")').first(),
    page.locator('input[type="submit"]').first(),
  ];

  let submitBtn = null;
  for (const loc of submitLocators) {
    if (await loc.count() > 0 && await loc.isVisible()) {
      submitBtn = loc;
      break;
    }
  }

  const nextBtn = page.locator('div[role="button"]:has-text("Next"), button:has-text("Next")').first();
  if (!submitBtn && (await nextBtn.count() > 0 && await nextBtn.isVisible())) {
    onLog('info', 'Found "Next" button on multi-page form. Clicking Next...');
    await nextBtn.scrollIntoViewIfNeeded();
    await nextBtn.click();
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    return {
      success: false,
      isMultiPage: true,
      message: 'Reached next page in multi-step form. Additional filling required.',
    };
  }

  if (!submitBtn) {
    const errorMsg = 'Could not find a visible "Submit" button on the form.';
    onLog('error', errorMsg);
    const screenshot = await page.screenshot({ encoding: 'base64' });
    return { success: false, error: errorMsg, screenshotBase64: screenshot };
  }

  onLog('info', 'Clicking "Submit" button...');
  await submitBtn.scrollIntoViewIfNeeded();
  await sleep(randomDelay(200, 400));
  await submitBtn.click();

  onLog('info', 'Waiting for form submission confirmation...');

  try {
    await page.waitForSelector(
      '.freebirdFormviewerViewResponseConfirmationMessage, div[role="heading"]:has-text("recorded"), div:has-text("Your response has been recorded"), .confirmation-message, h1:has-text("recorded")',
      { timeout: 12000 }
    );

    const confText = await page.evaluate(() => {
      const el = document.querySelector(
        '.freebirdFormviewerViewResponseConfirmationMessage, div[role="heading"]:has-text("recorded"), .confirmation-message'
      ) || document.body;
      return el.textContent.trim().slice(0, 300);
    });

    onLog('info', `Submission confirmed! Message: "${confText}"`);
    const screenshot = await page.screenshot({ encoding: 'base64' });

    return {
      success: true,
      confirmationText: confText || 'Your response has been recorded.',
      screenshotBase64: screenshot,
    };
  } catch (err) {
    const validationError = await page.evaluate(() => {
      const errEl = document.querySelector('div[role="alert"], .RHiGI, .error-message');
      return errEl ? errEl.textContent.trim() : null;
    });

    const screenshot = await page.screenshot({ encoding: 'base64' });

    if (validationError) {
      const msg = `Form validation error: ${validationError}`;
      onLog('error', msg);
      return { success: false, error: msg, screenshotBase64: screenshot };
    }

    const bodyText = await page.textContent('body');
    if (bodyText.includes('Your response has been recorded') || bodyText.includes('has been recorded')) {
      onLog('info', 'Submission confirmed via body text match.');
      return {
        success: true,
        confirmationText: 'Your response has been recorded.',
        screenshotBase64: screenshot,
      };
    }

    const errorMsg = `Submission confirmation not detected within timeout. (${err.message})`;
    onLog('warn', errorMsg);
    return {
      success: false,
      error: errorMsg,
      screenshotBase64: screenshot,
    };
  }
}

/**
 * Creates an isolated browser context with anti-bot safeguards and cleared storage.
 */
async function createIsolatedContext(browser) {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
  });

  // Clear existing cookies / storage state
  await context.clearCookies();

  // Mask navigator.webdriver
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  return context;
}

/**
 * Direct HTTP POST submission for standard Google Forms (Fast Hybrid Path).
 */
async function submitFormDirectHttp(formUrl, questions, answers, onLog = () => {}) {
  let postUrl = formUrl.replace(/\/(viewform|formResponse|edit)(\?.*)?$/, '/formResponse');
  if (!postUrl.endsWith('/formResponse')) {
    postUrl = postUrl.replace(/\/+$/, '') + '/formResponse';
  }

  const params = new URLSearchParams();
  params.append('pageHistory', '0');
  params.append('fvv', '1');

  for (const q of questions) {
    if (!q.entryId) continue;
    const ans = answers.find((a) => a.id === q.id);
    if (!ans || ans.value === undefined || ans.value === null || ans.value === '') continue;
    if (Array.isArray(ans.value)) {
      ans.value.forEach((v) => params.append(q.entryId, String(v)));
    } else {
      params.append(q.entryId, String(ans.value));
    }
  }

  onLog('info', `Submitting via direct HTTP POST to ${postUrl}...`);
  const response = await fetch(postUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    },
    body: params.toString(),
    redirect: 'follow',
  });

  const responseText = await response.text();
  const isOk =
    response.ok ||
    response.status === 200 ||
    responseText.includes('Your response has been recorded') ||
    responseText.includes('has been recorded');

  if (isOk) {
    onLog('info', `Direct HTTP POST submission successful!`);
    return {
      success: true,
      method: 'HTTP',
      confirmationText: 'Your response has been recorded.',
    };
  }

  throw new Error(`Direct HTTP returned status ${response.status}`);
}

/**
 * Executes a single form submission workflow inside an isolated context (or simulates if dryRun).
 */
async function executeSubmission({
  browser,
  formUrl,
  iterationIndex = 0,
  total = 1,
  userContext = '',
  apiKey = null,
  mockAi = false,
  questionsCache = null,
  alreadyUsed = [],
  dryRun = false,
  model = null,
  advanced = {},
  onLog = () => {},
  isAborted = () => false,
  isPaused = () => false,
}) {
  const startTime = Date.now();
  if (isAborted()) throw new Error('Batch stopped by user.');
  while (isPaused() && !isAborted()) {
    await sleep(200);
  }
  if (isAborted()) throw new Error('Batch stopped by user.');

  const profile = buildRespondentProfile(iterationIndex, total, advanced);
  const personaLabel = `${profile.name} (${profile.age}yo, ${profile.persona}, ${profile.techArchetypeName}) | mood: ${profile.mood}`;

  // If dry-run: generate answers without browser navigation or form submission
  if (dryRun) {
    onLog('info', `[#${iterationIndex + 1}] [Dry Run] Generating persona: ${personaLabel}`, 'generating');

    let questions = questionsCache || [];
    if (!questions || questions.length === 0) {
      throw new Error('No form questions available for dry run generation.');
    }

    let answers;
    if (mockAi) {
      answers = generateMockResponses(questions, userContext, iterationIndex, profile);
    } else {
      try {
        const genPromise = generateFormResponses(questions, userContext, apiKey, {
          profile,
          index: iterationIndex,
          total,
          alreadyUsed,
          advanced,
          model,
        });
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('AI generation timed out after 5s')), 5000)
        );
        answers = await Promise.race([genPromise, timeoutPromise]);
      } catch (genErr) {
        onLog('warn', `AI generation note: ${genErr.message}. Falling back to variance mock.`);
        answers = generateMockResponses(questions, userContext, iterationIndex, profile);
      }
    }

    // Small simulated processing time
    await sleep(randomDelay(50, 150));
    const durationMs = Date.now() - startTime;

    onLog('success', `[#${iterationIndex + 1}] [Dry Run] Successfully simulated response for ${profile.name}!`);

    return {
      success: true,
      dryRun: true,
      method: 'Dry Run',
      iterationIndex,
      respondentName: profile.name,
      respondentEmail: profile.email,
      age: profile.age,
      city: profile.city,
      persona: profile.persona,
      personaSeed: personaLabel,
      archetype: profile.techArchetype,
      archetypeName: profile.techArchetypeName,
      mood: profile.mood,
      status: 'done',
      durationMs,
      timestamp: new Date().toLocaleTimeString(),
      questions,
      answers,
      confirmationText: '[DRY RUN] Generated successfully (browser submission skipped).',
    };
  }

  // Check if eligible for high-speed direct HTTP submission
  const isGoogleForm = formUrl.includes('docs.google.com/forms');
  const hasEntryIds =
    questionsCache && questionsCache.length > 0 && questionsCache.some((q) => q.entryId);

  if (isGoogleForm && hasEntryIds) {
    onLog('info', `[#${iterationIndex + 1}] Testing high-speed HTTP path for ${profile.name}...`, 'submitting');
    try {
      let answers;
      if (mockAi) {
        answers = generateMockResponses(questionsCache, userContext, iterationIndex, profile);
      } else {
        try {
          answers = await generateFormResponses(questionsCache, userContext, apiKey, {
            profile,
            index: iterationIndex,
            total,
            alreadyUsed,
            advanced,
            model,
          });
        } catch (genErr) {
          onLog('warn', `AI generation warning: ${genErr.message}. Falling back to variance mock.`);
          answers = generateMockResponses(questionsCache, userContext, iterationIndex, profile);
        }
      }

      if (isAborted()) throw new Error('Batch stopped by user.');

      const httpRes = await submitFormDirectHttp(formUrl, questionsCache, answers, onLog);
      const durationMs = Date.now() - startTime;

      return {
        success: true,
        dryRun: false,
        method: 'HTTP',
        iterationIndex,
        respondentName: profile.name,
        respondentEmail: profile.email,
        age: profile.age,
        city: profile.city,
        persona: profile.persona,
        personaSeed: personaLabel,
        archetype: profile.techArchetype,
        archetypeName: profile.techArchetypeName,
        mood: profile.mood,
        status: 'done',
        durationMs,
        timestamp: new Date().toLocaleTimeString(),
        questions: questionsCache,
        answers,
        confirmationText: httpRes.confirmationText,
      };
    } catch (httpErr) {
      onLog('warn', `HTTP direct failed (${httpErr.message}). Falling back to browser automation...`);
    }
  }

  // Live submit with Playwright Browser
  if (!browser) {
    throw new Error('Live submission requires an active browser instance.');
  }

  if (isAborted()) throw new Error('Batch stopped by user.');

  const context = await createIsolatedContext(browser);
  let page;

  try {
    page = await context.newPage();
    onLog('info', `[#${iterationIndex + 1}] Navigating to form...`, 'fetching');
    await page.goto(formUrl, { waitUntil: 'networkidle', timeout: 30000 });

    let questions = questionsCache;
    if (!questions || questions.length === 0) {
      onLog('info', `[#${iterationIndex + 1}] Extracting form questions...`, 'parsing');
      questions = await extractFormQuestions(page, onLog);
    }

    if (!questions || questions.length === 0) {
      throw new Error('No interactive questions found on form page.');
    }

    if (isAborted()) throw new Error('Batch stopped by user.');

    onLog('info', `[#${iterationIndex + 1}] Persona: ${personaLabel}`, 'generating');

    let answers;
    if (mockAi) {
      answers = generateMockResponses(questions, userContext, iterationIndex, profile);
    } else {
      try {
        const genPromise = generateFormResponses(questions, userContext, apiKey, {
          profile,
          index: iterationIndex,
          total,
          alreadyUsed,
          advanced,
          model,
        });
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('AI generation timed out after 5s')), 5000)
        );
        answers = await Promise.race([genPromise, timeoutPromise]);
      } catch (genErr) {
        onLog('warn', `AI generation note: ${genErr.message}. Falling back to variance mock.`);
        answers = generateMockResponses(questions, userContext, iterationIndex, profile);
      }
    }

    if (isAborted()) throw new Error('Batch stopped by user.');

    onLog('info', `[#${iterationIndex + 1}] Generated ${answers.length} answers. Filling inputs...`, 'filling');
    const fillDetails = await fillFormQuestions(page, questions, answers, onLog, isAborted);

    if (isAborted()) throw new Error('Batch stopped by user.');

    onLog('info', `[#${iterationIndex + 1}] Submitting response...`, 'submitting');
    const submitResult = await submitForm(page, onLog);
    const durationMs = Date.now() - startTime;

    return {
      success: submitResult.success,
      dryRun: false,
      method: 'Browser',
      iterationIndex,
      respondentName: profile.name,
      respondentEmail: profile.email,
      age: profile.age,
      city: profile.city,
      persona: profile.persona,
      personaSeed: personaLabel,
      archetype: profile.techArchetype,
      archetypeName: profile.techArchetypeName,
      mood: profile.mood,
      status: submitResult.success ? 'done' : 'failed',
      durationMs,
      timestamp: new Date().toLocaleTimeString(),
      questions,
      answers,
      fillDetails,
      confirmationText: submitResult.confirmationText,
      screenshotBase64: submitResult.screenshotBase64,
      error: submitResult.error,
    };
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
  }
}

/**
 * Single submission wrapper.
 */
async function runFormAutomation({ formUrl, userContext = '', apiKey = null, mockAi = false, onLog = () => {} }) {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
    ],
  });

  try {
    const res = await executeSubmission({
      browser,
      formUrl,
      iterationIndex: 0,
      userContext,
      apiKey,
      mockAi,
      onLog,
    });
    if (res.success) {
      onLog('info', 'Form submission completed successfully!', 'completed');
    }
    return res;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

/**
 * Bulk Batch Automation Pipeline (supports up to 50 submissions).
 * Reuses browser instance with isolated contexts and anti-bot jitter delays.
 *
 * @param {Object} options
 * @param {string} options.batchId
 * @param {string} options.formUrl
 * @param {number} [options.count=5]
 * @param {string} [options.userContext]
 * @param {string} [options.apiKey]
 * @param {boolean} [options.mockAi]
 * @param {number} [options.minDelayMs=3000]
 * @param {number} [options.maxDelayMs=7000]
 * @param {Function} [options.onProgress]
 * @param {Function} [options.onLog]
 * @param {Function} [options.isAborted]
 * @returns {Promise<Object>} Batch summary
 */
async function runBatchFormAutomation({
  batchId,
  formUrl,
  count = 5,
  userContext = '',
  apiKey = null,
  mockAi = false,
  minDelayMs = 3000,
  maxDelayMs = 7000,
  dryRun = false,
  model = null,
  advanced = {},
  cachedQuestions = null,
  onProgress = () => {},
  onLog = () => {},
  isAborted = () => false,
  isPaused = () => false,
}) {
  const total = Math.min(Math.max(parseInt(count, 10) || 1, 1), 50);
  const modeTag = dryRun ? '[DRY RUN] ' : '';
  onLog('info', `[Batch ${batchId}] ${modeTag}Initializing batch of ${total} submissions...`, 'fetching');

  let browser = null;
  const results = [];
  let completed = 0;
  let failed = 0;
  let questionsCache = Array.isArray(cachedQuestions) && cachedQuestions.length > 0 ? cachedQuestions : null;

  try {
    // If questions are not cached, launch browser once to extract them
    if (!questionsCache || questionsCache.length === 0) {
      onLog('info', `[Batch ${batchId}] Performing initial question extraction...`, 'parsing');
      browser = await chromium.launch({
        headless: true,
        args: [
          '--disable-blink-features=AutomationControlled',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
        ],
      });

      const warmupContext = await createIsolatedContext(browser);
      try {
        const warmupPage = await warmupContext.newPage();
        await warmupPage.goto(formUrl, { waitUntil: 'networkidle', timeout: 30000 });
        questionsCache = await extractFormQuestions(warmupPage, onLog);
        onLog('info', `[Batch ${batchId}] Cached ${questionsCache.length} form questions.`);
        await warmupPage.close().catch(() => {});
      } finally {
        await warmupContext.close().catch(() => {});
      }

      // If dry run mode, we don't need browser anymore
      if (dryRun) {
        await browser.close().catch(() => {});
        browser = null;
      }
    } else if (!dryRun && !browser) {
      browser = await chromium.launch({
        headless: true,
        args: [
          '--disable-blink-features=AutomationControlled',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
        ],
      });
    }

    const alreadyUsed = [];

    for (let i = 0; i < total; i++) {
      if (isAborted()) {
        onLog('warn', `[Batch ${batchId}] Batch aborted by user at submission #${i + 1}.`);
        break;
      }

      // Handle pause state
      let wasPausedLogged = false;
      while (isPaused() && !isAborted()) {
        if (!wasPausedLogged) {
          onLog('warn', `[Batch ${batchId}] Batch paused.`);
          wasPausedLogged = true;
        }
        await sleep(300);
      }
      if (wasPausedLogged && !isAborted()) {
        onLog('info', `[Batch ${batchId}] Batch resumed.`);
      }

      if (isAborted()) break;

      onLog('info', `>>> [Batch ${batchId}] ${modeTag}Starting submission ${i + 1} of ${total} <<<`);

      try {
        const submissionResult = await executeSubmission({
          browser,
          formUrl,
          iterationIndex: i,
          total,
          userContext,
          apiKey,
          mockAi,
          questionsCache,
          alreadyUsed,
          dryRun,
          model,
          advanced,
          onLog,
          isAborted,
          isPaused,
        });

        results.push(submissionResult);
        if (submissionResult.success) {
          completed++;
          const used = extractUsedSnippets(submissionResult.answers, questionsCache || []);
          alreadyUsed.push(...used);
          onLog('success', `[#${i + 1}/${total}] ${modeTag}Successfully recorded response!`);
        } else {
          failed++;
          onLog('warn', `[#${i + 1}/${total}] Finished with warning: ${submissionResult.error}`);
        }

        onProgress({
          batchId,
          iteration: i + 1,
          total,
          completed,
          failed,
          currentResult: submissionResult,
          status: isPaused() ? 'paused' : 'running',
        });
      } catch (err) {
        failed++;
        onLog('error', `[#${i + 1}/${total}] Execution error: ${err.message}`);
        const failItem = {
          iterationIndex: i,
          success: false,
          error: err.message,
          respondentName: 'Respondent #' + (i + 1),
          status: 'failed',
          timestamp: new Date().toLocaleTimeString(),
        };
        results.push(failItem);
        onProgress({
          batchId,
          iteration: i + 1,
          total,
          completed,
          failed,
          currentResult: failItem,
          status: isPaused() ? 'paused' : 'running',
        });
      }

      // Anti-bot jitter delay between submissions (unless it's the last submission or aborted)
      if (i < total - 1 && !isAborted()) {
        const delayMin = dryRun ? Math.min(minDelayMs, 100) : minDelayMs;
        const delayMax = dryRun ? Math.min(maxDelayMs, 250) : maxDelayMs;
        const pauseMs = randomDelay(delayMin, delayMax);
        onLog('info', `Anti-bot cooldown: pausing ${(pauseMs / 1000).toFixed(1)}s before next submission...`);

        // Chunk sleep to react promptly if aborted or paused
        const startPause = Date.now();
        while (Date.now() - startPause < pauseMs) {
          if (isAborted()) break;
          while (isPaused() && !isAborted()) {
            await sleep(300);
          }
          await sleep(250);
        }
      }
    }

    const finalStatus = isAborted() ? 'stopped' : 'completed';
    onLog('info', `[Batch ${batchId}] ${modeTag}Finished with status: ${finalStatus.toUpperCase()} (${completed} succeeded, ${failed} failed).`, 'completed');

    const summary = {
      batchId,
      total,
      completed,
      failed,
      status: finalStatus,
      results,
    };

    onProgress({
      batchId,
      total,
      completed,
      failed,
      status: finalStatus,
      isFinal: true,
      summary,
    });

    return summary;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

module.exports = {
  extractFormQuestions,
  extractFormQuestionsHttp,
  fillFormQuestions,
  submitForm,
  createIsolatedContext,
  executeSubmission,
  runFormAutomation,
  runBatchFormAutomation,
  humanType,
};
