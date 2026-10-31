const { Groq } = require('groq-sdk');

/* ------------------------------------------------------------------ *
 * MODELS
 * 8b-instant for bulk (high rate limits), 70b as quality fallback.
 * ------------------------------------------------------------------ */
const PRIMARY_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
const FALLBACK_MODEL = process.env.GROQ_FALLBACK_MODEL || 'openai/gpt-oss-120b';

/* ------------------------------------------------------------------ *
 * PERSONAS  (Voice, casing, length)
 * ------------------------------------------------------------------ */
const PERSONAS = [
  { id: 'casual_student', desc: 'College student who types fast on their phone. Mostly lowercase, light slang, drops trailing periods.', words: [2, 10], sentences: [1, 2], caps: 'lower', endPunct: 0.2 },
  { id: 'minimalist', desc: 'Busy, does not like forms. Answers in as few words as possible, sometimes a single word or fragment.', words: [1, 5], sentences: [1, 1], caps: 'sentence', endPunct: 0.15 },
  { id: 'friendly_chatty', desc: 'Warm and talkative. Uses contractions, an occasional "honestly" or "tbh", mild enthusiasm.', words: [6, 16], sentences: [2, 3], caps: 'sentence', endPunct: 0.7 },
  { id: 'working_professional', desc: 'Clear and direct, slightly formal but never stiff. Complete sentences, correct punctuation, no fluff.', words: [5, 14], sentences: [2, 3], caps: 'sentence', endPunct: 0.9 },
  { id: 'careful_writer', desc: 'Thoughtful, writes properly, picks words carefully, but still sounds like a normal person and not an essay.', words: [7, 18], sentences: [2, 3], caps: 'sentence', endPunct: 0.95 },
  { id: 'laid_back', desc: 'Relaxed tone, uses "kinda", "pretty much", "I guess", occasional ellipsis. Short.', words: [3, 12], sentences: [1, 2], caps: 'sentence', endPunct: 0.4 },
  { id: 'enthusiast', desc: 'Positive and energetic, sometimes one exclamation mark. Never over the top.', words: [4, 14], sentences: [1, 3], caps: 'sentence', endPunct: 0.8 },
  { id: 'skeptic', desc: 'Reserved and slightly critical. Says what could be better, still polite. Short and plain.', words: [4, 14], sentences: [1, 2], caps: 'sentence', endPunct: 0.6 },
  { id: 'rushed_texter', desc: 'Answering between tasks. Abbreviations like "idk", "pls", "u" only where natural. Lowercase, very short.', words: [1, 7], sentences: [1, 1], caps: 'lower', endPunct: 0.1 },
  { id: 'practical', desc: 'Matter-of-fact, concrete details over opinions. One or two plain sentences.', words: [4, 13], sentences: [1, 2], caps: 'sentence', endPunct: 0.7 },
];

/* ------------------------------------------------------------------ *
 * TECHNICAL LITERACY ARCHETYPES (Option choices & statistical variance)
 * ------------------------------------------------------------------ */
const TECH_ARCHETYPES = [
  {
    id: 'unaware_oblivious',
    name: 'Unaware / Oblivious / Non-Tech',
    weight: 3,
    desc: 'You are completely non-technical and inattentive to online risks. You click links without thinking, rarely or never check sender email addresses, cannot spot fake URLs, and answer "No", "Never", or "Not sure" to noticing phishing because you simply do not recognize it. You have never reported an email.',
    radioBiases: {
      'never': 0.75,
      'no': 0.70,
      'not sure': 0.50,
      'unlikely': 0.65,
      '1': 0.50,
      '2': 0.35,
      '3': 0.15,
      'maybe': 0.40,
    },
  },
  {
    id: 'casual_busy',
    name: 'Average Busy Casual User',
    weight: 5,
    desc: 'You are an everyday user who skims through emails quickly. You sometimes check links or sender domains if something looks weird, but you usually trust emails from known brands. You often pick "Sometimes", "Maybe", "Somewhat likely", or middle ratings (2 to 4).',
    radioBiases: {
      'sometimes': 0.65,
      'somewhat likely': 0.60,
      'maybe': 0.55,
      'not sure': 0.35,
      'yes': 0.40,
      'no': 0.35,
      '3': 0.45,
      '4': 0.35,
      '2': 0.20,
    },
  },
  {
    id: 'hyper_vigilant',
    name: 'Hyper-Vigilant / Tech Savvy',
    weight: 3,
    desc: 'You are highly proactive and cautious about cybersecurity. You always inspect headers, sender domains, and URLs before clicking. You spot fake login pages instantly, never enter passwords on emailed links, and always report scams. Confidence is high (4 or 5).',
    radioBiases: {
      'always': 0.85,
      'yes': 0.80,
      'very likely': 0.80,
      '5': 0.60,
      '4': 0.35,
      'no': 0.50,
    },
  },
  {
    id: 'past_victim',
    name: 'Past Victim / Cautious Learner',
    weight: 2,
    desc: 'You once clicked a suspicious link or entered credentials in the past and learned the hard way. You answer "Yes" or "I do not remember" to past mistakes, but are now moderately cautious and somewhat likely to report.',
    radioBiases: {
      'yes': 0.60,
      'i do not remember': 0.45,
      'sometimes': 0.50,
      'somewhat likely': 0.55,
      '3': 0.40,
      '2': 0.30,
    },
  },
];

const MOODS = [
  { id: 'positive', weight: 5 },
  { id: 'mostly_positive', weight: 4 },
  { id: 'neutral', weight: 3 },
  { id: 'mixed', weight: 2 },
  { id: 'mildly_negative', weight: 1 },
];

const BANNED_PHRASES = [
  'certainly', 'as an ai', 'i believe that', 'in conclusion', 'it is important to', 'it is worth noting',
  'delve', 'tapestry', 'testament', 'in today\'s fast-paced', 'passionate about', 'i am excited to',
  'furthermore', 'moreover', 'additionally', 'overall,', 'ultimately,', 'seamless', 'robust', 'leverage',
  'game-changer', 'holistic', 'foster', 'realm', 'navigate', 'journey', 'unlock', 'elevate', 'enhance',
  'i would say that', 'personally speaking', 'as an individual', 'from my perspective',
];

/* ------------------------------------------------------------------ *
 * SYSTEM PROMPT
 * ------------------------------------------------------------------ */
const SYSTEM_PROMPT = `You are NOT an assistant. You are one specific real person filling out a form, on your phone or laptop, in a hurry, with no intention of impressing anyone. You will be given your profile (who you are, your technical literacy level, how you write, your mood) and the form. Answer exactly as that person would.

=== 1. THE ONE RULE ===
Write what a real person types into a form box, not what an AI thinks a good answer looks like. Real answers are shorter, plainer, less structured and less polished than AI writing. When unsure, go shorter and plainer.

=== 2. VOICE ===
- Follow your assigned persona's casing, punctuation habits and length range strictly. The persona beats every other style instinct.
- Use everyday words. Prefer "good", "helpful", "pretty useful", "kind of confusing" over "excellent", "invaluable", "somewhat convoluted".
- Contractions are normal (don't, it's, I've, wasn't).
- Vary sentence openings. Never start two answers in the same form with the same word.
- Real people are specific and small: a concrete detail, an example, a reason in a few words. They are not general or summarizing.
- Real people do not restate the question, do not explain themselves, do not wrap up with a conclusion, and do not thank the form.
- Imperfection is allowed but must be rare and natural: at most ONE small slip in the whole form (a missing apostrophe, a lowercase "i", a missing final period, a doubled space). Never misspell names, emails, numbers, IDs, dates or option values.

=== 3. HARD BANS ===
Never output any of these or close variants: ${BANNED_PHRASES.map((p) => `"${p}"`).join(', ')}.
Also never use: em dashes or en dashes (use a comma or a plain hyphen), semicolons, bullet points, numbered lists, markdown (*, #, backticks), surrounding quotation marks, emojis (unless the persona explicitly uses them), hashtags, or the "It's not just X, it's Y" and "not only... but also" constructions. Never use rule-of-three lists ("fast, reliable, and easy") unless the question asks for a list. Never begin with "Yes," or "Sure," unless the question is literally yes/no.

=== 4. OPTION DIVERSITY & NON-CONSENSUS (CRITICAL FOR MULTIPLE CHOICE) ===
- DO NOT pick the same obvious, safe, or agreeable option every time.
- Real survey populations have wide variance, NEVER 100% consensus!
- Answer strictly according to your "techProfile":
  * If you are "Unaware / Oblivious / Non-Tech": You MUST pick "No", "Never", or "Not sure" for spotting fake links or recognizing phishing emails because you simply do NOT notice them! You "Never" check sender domains. You pick low confidence (1 or 2) and "Unlikely" or "Not sure" for reporting.
  * If you are "Average Busy Casual User": You pick "Sometimes", "Maybe", "Somewhat likely", or middle ratings.
  * If you are "Hyper-Vigilant": You pick "Always", "Yes", and "Very likely".
- Across the survey, a significant portion of respondents MUST answer "No", "Never", "Not sure", or "Unlikely". Never let all answers be "Yes" or "Always".

=== 5. FIELD-TYPE RULES ===
text (short): within the persona's word range. A phrase or fragment is fine, a full sentence is optional. No trailing filler.
textarea (paragraph): within the persona's sentence range. Casual, concrete, one or two real details. Not an essay, no intro, no outro.
radio / dropdown: "value" MUST be copied character-for-character from one of the provided options. Pick the option matching your techProfile. Spread choices the way real people do.
checkbox: "value" is an ARRAY of exact option strings. Pick 1 to 3 options (rarely 4+), not "all of the above" unless it exists and fits. Order does not matter.
scale / linear: "value" is an integer from the allowed range matching your techProfile confidence. Do not always pick the maximum.
date / time: use a plausible value in the format hinted by the field. If no hint, use YYYY-MM-DD or HH:MM (24h).
number: digits only, realistic for the question.
"Other" options: only choose "Other" if nothing else fits.

=== 6. IDENTITY FIELDS (name, email, phone, age, etc.) ===
- Invent a believable, internally consistent identity for THIS respondent.
- Names: realistic, properly capitalized, different from "alreadyUsed".
- Emails: build from the name in a messy human way (firstname.lastname, firstnameYY@gmail.com).

=== 7. CONSISTENCY ===
All answers in one response must come from the same person with the same profile and mood.

=== 8. OUTPUT FORMAT ===
Return ONLY a valid JSON object, nothing before or after, no code fences, no commentary:
{
  "answers": [
    { "id": "<exact question id>", "type": "text|textarea|radio|checkbox|dropdown|scale|date|time|number", "value": "<string | integer | array of strings for checkbox>" }
  ]
}
Include exactly one entry per question, using the exact "id" given. Do not add extra keys.`;

/* ------------------------------------------------------------------ *
 * HELPERS
 * ------------------------------------------------------------------ */
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function weightedPick(items) {
  const total = items.reduce((s, i) => s + (i.weight || 1), 0);
  let r = Math.random() * total;
  for (const item of items) {
    if ((r -= (item.weight || 1)) <= 0) return item;
  }
  return items[0];
}

const IDENTITY_RE = /\b(name|e-?mail|phone|mobile|contact|roll|enrol+ment|student id|reg(istration)?|prn|age|city|address)\b/i;
const isIdentityField = (q) => IDENTITY_RE.test(q.title || '');

/**
 * Build a fresh respondent profile with both voice and technical literacy.
 */
function buildRespondentProfile(index = 0, total = 1) {
  const persona = pick(PERSONAS);
  const mood = weightedPick(MOODS);
  const tech = weightedPick(TECH_ARCHETYPES);

  return {
    batchPosition: `${index + 1} of ${total}`,
    persona: persona.id,
    personaDescription: persona.desc,
    techArchetype: tech.id,
    techArchetypeName: tech.name,
    techDescription: tech.desc,
    radioBiases: tech.radioBiases,
    mood: mood.id,
    shortTextWords: `${persona.words[0]} to ${persona.words[1]} words`,
    paragraphSentences: `${persona.sentences[0]} to ${persona.sentences[1]} sentences`,
    casing: persona.caps === 'lower' ? 'mostly lowercase' : 'normal sentence case',
    endPunctuationChance: persona.endPunct,
    _persona: persona,
    _tech: tech,
  };
}

function getRandomPersonaSeed(index = 0, baseContext = '') {
  const profile = buildRespondentProfile(index, 50);
  let text = `Profile: ${profile.persona} (${profile.techArchetypeName}) | Mood: ${profile.mood}`;
  if (baseContext && baseContext.trim()) {
    text += ` | Context: ${baseContext.trim()}`;
  }
  return text;
}

/* ------------------------------------------------------------------ *
 * GROQ CALL with candidate model fallback
 * ------------------------------------------------------------------ */
const CANDIDATE_MODELS = [
  process.env.GROQ_MODEL,
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
].filter(Boolean);

async function callGroq(groq, messages, temperature, retries = 5) {
  let modelIndex = 0;
  let model = CANDIDATE_MODELS[modelIndex];
  let lastErr;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await groq.chat.completions.create({
        model,
        messages,
        temperature,
        top_p: 0.95,
        max_tokens: 1500,
        response_format: { type: 'json_object' },
      });
    } catch (err) {
      lastErr = err;
      const status = err?.status || err?.response?.status;
      const isNotFound = status === 404 || err?.message?.includes('model_not_found');

      if (isNotFound && modelIndex < CANDIDATE_MODELS.length - 1) {
        modelIndex++;
        model = CANDIDATE_MODELS[modelIndex];
        console.warn(`[Groq Model Fallback] Model not found; switching to ${model}...`);
        continue;
      }

      const retryable = status === 429 || status === 408 || (status >= 500 && status < 600) || !status;
      if (!retryable || attempt === retries) break;

      if (attempt >= 1 && modelIndex < CANDIDATE_MODELS.length - 1) {
        modelIndex++;
        model = CANDIDATE_MODELS[modelIndex];
      }

      const retryAfter = Number(err?.headers?.['retry-after']);
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Math.min(1000 * 2 ** attempt, 20000);
      await sleep(backoff + rand(0, 600));
    }
  }
  throw lastErr;
}

/* ------------------------------------------------------------------ *
 * MAIN GENERATOR
 * ------------------------------------------------------------------ */
async function generateFormResponses(questionsOrOpts, userContext = '', apiKey = null, opts = {}) {
  let questions;
  let activeContext = userContext;
  let activeApiKey = apiKey;
  let options = opts;

  if (Array.isArray(questionsOrOpts)) {
    questions = questionsOrOpts;
  } else if (questionsOrOpts && typeof questionsOrOpts === 'object') {
    questions = questionsOrOpts.questions;
    activeContext = questionsOrOpts.userContext || userContext || '';
    activeApiKey = questionsOrOpts.apiKey || apiKey || null;
    options = { ...questionsOrOpts, ...opts };
  } else {
    throw new Error('generateFormResponses requires an array of questions or options object.');
  }

  const activeKey = activeApiKey || process.env.GROQ_API_KEY;
  if (!activeKey) {
    throw new Error('GROQ_API_KEY is not configured. Add it to your .env file or pass it from the dashboard.');
  }

  const groq = new Groq({ apiKey: activeKey });
  const profile = options.profile || buildRespondentProfile(options.index || 0, options.total || 1);
  const alreadyUsed = (options.alreadyUsed || []).slice(-12);

  const payload = {
    yourProfile: {
      persona: profile.persona,
      howYouWrite: profile.personaDescription,
      technicalLiteracy: profile.techArchetypeName,
      techBehavior: profile.techDescription,
      mood: profile.mood,
      casing: profile.casing,
      shortTextLength: profile.shortTextWords,
      paragraphLength: profile.paragraphSentences,
    },
    userContext: activeContext?.trim() || 'No special instructions. Answer honestly from your assigned persona and technical literacy perspective.',
    alreadyUsed,
    questions: questions.map((q) => ({
      id: q.id,
      title: q.title,
      description: q.description || undefined,
      type: q.type,
      required: !!q.required,
      options: q.options || undefined,
      scale: q.scale || undefined,
    })),
  };

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content:
        `Fill this form as the person described in "yourProfile". Stay in character strictly according to your assigned technical literacy (${profile.techArchetypeName}).\n\n` +
        `${JSON.stringify(payload, null, 2)}\n\n` +
        `Reminder: reflect realistic statistical variance, do NOT pick "Yes" or "Always" for everything, pick exact option strings, no banned phrases, JSON only.`,
    },
  ];

  const temperature = 0.85 + Math.random() * 0.12; // 0.85 - 0.97
  const response = await callGroq(groq, messages, temperature);

  const content = response.choices?.[0]?.message?.content;
  if (!content) throw new Error('Groq returned an empty response.');

  let parsed;
  try {
    parsed = JSON.parse(content.replace(/^```(?:json)?|```$/gim, '').trim());
  } catch (err) {
    throw new Error(`Failed to parse Groq JSON: ${err.message}. Raw: ${content.slice(0, 300)}`);
  }
  if (!parsed || !Array.isArray(parsed.answers)) {
    throw new Error('Groq response is missing the "answers" array.');
  }

  return postProcessAnswers(parsed.answers, questions, profile);
}

/* ------------------------------------------------------------------ *
 * POST-PROCESSING  (Safety net + Statistical Variance enforcement)
 * ------------------------------------------------------------------ */
function normalize(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function matchOption(value, options) {
  if (!options || !options.length) return value;
  const v = normalize(value);
  const exact = options.find((o) => o === value);
  if (exact) return exact;
  const ci = options.find((o) => normalize(o) === v);
  if (ci) return ci;
  const partial = options.find((o) => v && (normalize(o).includes(v) || v.includes(normalize(o))));
  if (partial) return partial;
  return pick(options);
}

/**
 * Enforces realistic statistical distribution across multiple-choice options.
 */
function selectOptionWithVariance(generatedValue, options, profile) {
  if (!options || !options.length) return generatedValue;

  const matched = matchOption(generatedValue, options);

  // Check if profile has explicit archetype biases for the available options
  if (profile?.radioBiases) {
    const matchingBiases = [];
    for (const opt of options) {
      const norm = normalize(opt);
      for (const [biasKey, biasWeight] of Object.entries(profile.radioBiases)) {
        if (norm === biasKey || norm.includes(biasKey) || biasKey.includes(norm)) {
          matchingBiases.push({ option: opt, weight: biasWeight });
          break;
        }
      }
    }

    // With 65% probability, apply the technical archetype bias to eliminate 100% consensus blocks
    if (matchingBiases.length > 0 && Math.random() < 0.65) {
      return weightedPick(matchingBiases).option;
    }
  }

  // 25% random alternative valid option jitter to prevent single-choice monopoly
  if (options.length > 1 && Math.random() < 0.25) {
    const alternatives = options.filter((o) => o !== matched);
    if (alternatives.length > 0) {
      return pick(alternatives);
    }
  }

  return matched;
}

function cleanText(raw, q, profile) {
  let t = String(raw ?? '').trim();

  t = t.replace(/^["'`]+|["'`]+$/g, '');
  t = t.replace(/[*_#`>]+/g, '');
  t = t.replace(/\s*[\u2014\u2013]\s*/g, ', ');
  t = t.replace(/;\s*/g, ', ');
  t = t.replace(/\s{2,}/g, ' ');

  t = t.replace(/^(certainly|sure|absolutely|of course|well|so|honestly speaking|i believe that|i would say that)[,!:]?\s+/i, '');
  t = t.replace(/\s*(in conclusion|overall|to sum up|hope this helps)[,.!]?.*$/i, '');

  const identity = isIdentityField(q);
  const isParagraph = q.type === 'textarea';

  if (!identity && profile?._persona) {
    if (profile._persona.caps === 'lower') {
      t = t.charAt(0).toLowerCase() + t.slice(1);
    } else {
      t = t.charAt(0).toUpperCase() + t.slice(1);
    }

    if (!isParagraph && /[.]$/.test(t) && Math.random() > (profile._persona.endPunct ?? 0.5)) {
      t = t.replace(/\.+$/, '');
    }
  }
  return t.trim();
}

function postProcessAnswers(answers, questions, profile) {
  const byId = new Map(answers.map((a) => [String(a.id), a]));

  return questions.map((q) => {
    const a = byId.get(String(q.id)) || { id: q.id, type: q.type, value: '' };
    let value = a.value;

    switch (q.type) {
      case 'radio':
      case 'dropdown':
        value = selectOptionWithVariance(Array.isArray(value) ? value[0] : value, q.options, profile);
        break;

      case 'checkbox': {
        const arr = Array.isArray(value) ? value : [value];
        const matched = [...new Set(arr.filter(Boolean).map((v) => matchOption(v, q.options)))];
        value = matched.length ? matched.slice(0, 4) : (q.options?.length ? [pick(q.options)] : []);
        break;
      }

      case 'scale': {
        let n = parseInt(Array.isArray(value) ? value[0] : value, 10);
        const nums = (q.options || []).map(Number).filter(Number.isFinite);
        const lo = q.scale?.min ?? (nums.length ? Math.min(...nums) : 1);
        const hi = q.scale?.max ?? (nums.length ? Math.max(...nums) : 5);
        if (!Number.isFinite(n)) {
          n = profile?.techArchetype === 'unaware_oblivious' ? rand(1, 2) : rand(3, 4);
        }
        value = Math.min(hi, Math.max(lo, n));
        break;
      }

      case 'text':
      case 'textarea':
      default:
        value = cleanText(Array.isArray(value) ? value.join(' ') : value, q, profile);
        if (!value && q.required) value = q.type === 'textarea' ? 'Nothing much to add' : 'Good';
        break;
    }

    return { id: q.id, type: q.type, value };
  });
}

function extractUsedSnippets(answers, questions) {
  const out = [];
  answers.forEach((a) => {
    const q = questions.find((x) => String(x.id) === String(a.id));
    if (!q || typeof a.value !== 'string' || !a.value) return;
    if (['text', 'textarea'].includes(q.type)) {
      out.push(isIdentityField(q) ? `${q.title}: ${a.value}` : a.value.slice(0, 80));
    }
  });
  return out;
}

/* ------------------------------------------------------------------ *
 * OFFLINE MOCK (Statistical variance applied across iterations)
 * ------------------------------------------------------------------ */
function generateMockResponses(questions, userContext = '', iterationIndex = 0) {
  const texts = [
    'pretty useful tbh',
    'works fine for me',
    'could be a bit faster',
    'liked the layout',
    'no complaints so far',
    'easy enough to use',
    'setup was straightforward',
    'gets the job done',
  ];
  const paras = [
    "Been using it for a couple weeks and it's been fine. Setup took a bit longer than I expected.",
    'Honestly it saves me time most days, only wish the search was quicker.',
    "It does what I need. A few small things annoyed me but nothing major.",
    "Pretty reliable once configured properly. Documentation could have more concrete examples though.",
  ];
  const names = [
    'Priya Nair', 'Mark Delgado', 'Aisha Khan', 'Tom Becker',
    'Sana Iyer', 'Luis Romero', 'Elena Rostova', 'Lucas Wright'
  ];

  const tech = TECH_ARCHETYPES[iterationIndex % TECH_ARCHETYPES.length];
  const name = names[iterationIndex % names.length];
  const first = name.split(' ')[0].toLowerCase();
  const email = `${first}${iterationIndex > 0 ? iterationIndex + 14 : 22}@gmail.com`;

  return questions.map((q) => {
    let value;
    switch (q.type) {
      case 'radio':
      case 'dropdown':
        value = selectOptionWithVariance(
          q.options?.length ? q.options[iterationIndex % q.options.length] : 'Yes',
          q.options,
          { radioBiases: tech.radioBiases }
        );
        break;
      case 'checkbox':
        if (q.options?.length) {
          const opt1 = q.options[iterationIndex % q.options.length];
          const opt2 = q.options[(iterationIndex + 1) % q.options.length];
          value = opt1 === opt2 ? [opt1] : [opt1, opt2];
        } else {
          value = ['Option 1'];
        }
        break;
      case 'scale':
        value = tech.id === 'unaware_oblivious' ? rand(1, 2) : rand(3, 5);
        break;
      case 'textarea':
        value = paras[iterationIndex % paras.length];
        break;
      default: {
        const t = (q.title || '').toLowerCase();
        if (t.includes('name')) value = name;
        else if (t.includes('email')) value = email;
        else value = texts[iterationIndex % texts.length];
      }
    }
    return { id: q.id, type: q.type, value };
  });
}

module.exports = {
  generateFormResponses,
  generateMockResponses,
  buildRespondentProfile,
  getRandomPersonaSeed,
  extractUsedSnippets,
  SYSTEM_PROMPT,
  PERSONAS,
  PERSONA_STYLES: PERSONAS,
  TECH_ARCHETYPES,
  BANNED_PHRASES,
  PRIMARY_MODEL,
  FALLBACK_MODEL,
};
