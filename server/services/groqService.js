const { Groq } = require('groq-sdk');

/* ------------------------------------------------------------------ *
 * MODELS
 * ------------------------------------------------------------------ */
const PRIMARY_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
const FALLBACK_MODEL = process.env.GROQ_FALLBACK_MODEL || 'openai/gpt-oss-120b';

const CANDIDATE_MODELS = [
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'llama-3.1-8b-instant',
  'llama-3.3-70b-versatile',
].filter(Boolean);

/* ------------------------------------------------------------------ *
 * NAMES & DEMOGRAPHICS
 * ------------------------------------------------------------------ */
const INDIAN_FIRST_NAMES = [
  'Aarav', 'Priya', 'Rohan', 'Ananya', 'Aditya', 'Sneha', 'Vikram', 'Pooja',
  'Rahul', 'Neha', 'Siddharth', 'Kavita', 'Manish', 'Ritu', 'Arjun', 'Isha',
  'Kunal', 'Divya', 'Varun', 'Shreya', 'Amit', 'Meera', 'Gaurav', 'Tanvi',
  'Nikhil', 'Deepika', 'Akash', 'Simran', 'Harsh', 'Anjali'
];

const INDIAN_LAST_NAMES = [
  'Sharma', 'Nair', 'Verma', 'Patel', 'Iyer', 'Kulkarni', 'Singh', 'Gupta',
  'Mehta', 'Joshi', 'Rao', 'Das', 'Reddy', 'Choudhury', 'Kapoor', 'Bhat',
  'Mishra', 'Pandey', 'Saxena', 'Deshmukh', 'Bose', 'Menon', 'Pillai', 'Tripathi'
];

const NEUTRAL_FIRST_NAMES = [
  'Alex', 'Jordan', 'Taylor', 'Morgan', 'Sam', 'Casey', 'Riley', 'Chris',
  'Jamie', 'Robin', 'Avery', 'Cameron', 'Logan', 'Quinn', 'Harper', 'Rowan',
  'Skyler', 'Finley', 'Hayden', 'Dakota', 'Jesse', 'Kendall', 'Reese', 'Peyton'
];

const NEUTRAL_LAST_NAMES = [
  'Chen', 'Smith', 'Taylor', 'Brown', 'Davis', 'Wilson', 'Miller', 'Evans',
  'Garcia', 'White', 'Johnson', 'Martin', 'Clark', 'Walker', 'Hall', 'Allen',
  'Young', 'King', 'Wright', 'Scott', 'Torres', 'Nguyen', 'Hill', 'Flores'
];

/* ------------------------------------------------------------------ *
 * PERSONAS (Voice, casing, length)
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
  {
    id: 'wildcard',
    name: 'Wildcard / Unpredictable',
    weight: 1,
    desc: 'You are an eccentric, contrarian respondent who does not follow mainstream patterns. You might choose extreme or unexpected choices, or be skeptical about automated systems.',
    radioBiases: {
      'maybe': 0.50,
      'no': 0.45,
      'not sure': 0.40,
      'unlikely': 0.40,
      '1': 0.35,
      '5': 0.35,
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
textarea (paragraph): within the persona's sentence range. Grounded, personal, 2-3 sentences max.
radio / dropdown: return EXACTLY one string matching one of the options listed in the question.
checkbox: return a JSON array containing 1 to 3 strings, each matching an available option.
scale: return a single number within the scale range.

=== 6. OUTPUT FORMAT ===
Return ONLY a valid JSON object with the shape:
{
  "answers": [
    { "id": "q_0", "type": "radio", "value": "Sometimes" },
    { "id": "q_1", "type": "text", "value": "pretty easy to use" }
  ]
}
No markdown fences, no preamble, no postscript.`;

/* ------------------------------------------------------------------ *
 * UTILITY HELPERS
 * ------------------------------------------------------------------ */
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + (item.weight || 1), 0);
  let threshold = Math.random() * total;
  for (const item of items) {
    threshold -= item.weight || 1;
    if (threshold <= 0) return item;
  }
  return items[0];
}

const IDENTITY_RE = /\b(name|e-?mail|phone|mobile|contact|roll|enrol+ment|student id|reg(istration)?|prn|age|city|address)\b/i;

const IDENTITY_FIELD_PATTERNS = {
  name: /\b(full\s*name|your\s*name|first\s*name|last\s*name|\bname\b)\b/i,
  email: /\b(e-?mail|email\s*address)\b/i,
  phone: /\b(phone|mobile|contact\s*no|contact\s*number|cell)\b/i,
  age: /\b(age|how\s*old)\b/i,
  city: /\b(city|town|current\s*city|location|place\s*of\s*living)\b/i,
};

const EMAIL_DOMAINS_WEIGHTED = [
  { domain: 'gmail.com', weight: 76 },
  { domain: 'yahoo.com', weight: 11 },
  { domain: 'outlook.com', weight: 7 },
  { domain: 'rediffmail.com', weight: 4 },
  { domain: 'icloud.com', weight: 2 },
];

const INDIAN_CITIES = ['Bangalore', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Noida'];
const GLOBAL_CITIES = ['San Francisco', 'New York', 'London', 'Toronto', 'Berlin', 'Austin', 'Seattle', 'Singapore', 'Sydney'];

/**
 * Single source of identity generation for simulated respondents.
 * Domain mix: gmail ~76%, yahoo, outlook, rediffmail, icloud.
 */
function makeIdentity(options = {}) {
  const region = (options.regionFlavor || 'india').toLowerCase();
  const first = region === 'neutral' ? pick(NEUTRAL_FIRST_NAMES) : pick(INDIAN_FIRST_NAMES);
  const last = region === 'neutral' ? pick(NEUTRAL_LAST_NAMES) : pick(INDIAN_LAST_NAMES);
  const fullName = `${first} ${last}`;

  const domainObj = weightedPick(EMAIL_DOMAINS_WEIGHTED);
  const domain = domainObj ? domainObj.domain : 'gmail.com';
  const num = rand(11, 99);
  const separator = pick(['.', '_', '']);
  const email = `${first.toLowerCase()}${separator}${last.toLowerCase()}${num}@${domain}`;

  const ageRange = Array.isArray(options.ageRange) && options.ageRange.length === 2
    ? options.ageRange
    : [18, 45];
  const age = rand(Math.min(ageRange[0], ageRange[1]), Math.max(ageRange[0], ageRange[1]));

  const city = region === 'neutral' ? pick(GLOBAL_CITIES) : pick(INDIAN_CITIES);
  const phone = region === 'neutral'
    ? `+1${rand(200, 999)}${rand(1000000, 9999999)}`
    : `+91 ${rand(6, 9)}${rand(100000000, 999999999)}`;

  return {
    name: fullName,
    fullName,
    first,
    last,
    email,
    age,
    city,
    phone,
    region,
  };
}

function detectIdentityFields(questions) {
  const detected = {
    name: false,
    email: false,
    phone: false,
    age: false,
    city: false,
  };
  for (const q of questions || []) {
    const title = (q.title || '').trim();
    if (IDENTITY_FIELD_PATTERNS.name.test(title)) detected.name = true;
    if (IDENTITY_FIELD_PATTERNS.email.test(title)) detected.email = true;
    if (IDENTITY_FIELD_PATTERNS.phone.test(title)) detected.phone = true;
    if (IDENTITY_FIELD_PATTERNS.age.test(title)) detected.age = true;
    if (IDENTITY_FIELD_PATTERNS.city.test(title)) detected.city = true;
  }
  return detected;
}

function identityValueFor(qOrTitle, profile = {}) {
  const title = typeof qOrTitle === 'string' ? qOrTitle : (qOrTitle?.title || '');
  if (IDENTITY_FIELD_PATTERNS.name.test(title)) return profile.name || '';
  if (IDENTITY_FIELD_PATTERNS.email.test(title)) return profile.email || '';
  if (IDENTITY_FIELD_PATTERNS.phone.test(title)) return profile.phone || '';
  if (IDENTITY_FIELD_PATTERNS.age.test(title)) return profile.age ? String(profile.age) : '25';
  if (IDENTITY_FIELD_PATTERNS.city.test(title)) return profile.city || '';
  return null;
}

const isIdentityField = (q) => identityValueFor(q, {}) !== null || IDENTITY_RE.test(q.title || '');

/**
 * Build a fresh respondent profile with both voice, demographics, and technical literacy.
 *
 * @param {number} index
 * @param {number} total
 * @param {Object} [options]
 */
function buildRespondentProfile(index = 0, total = 1, options = {}) {
  const persona = pick(PERSONAS);
  const mood = weightedPick(MOODS);

  // Custom archetype weights if provided
  let techArchetypesWithWeights = TECH_ARCHETYPES.map((t) => ({ ...t }));
  if (options.archetypeWeights && typeof options.archetypeWeights === 'object') {
    const w = options.archetypeWeights;
    techArchetypesWithWeights.forEach((t) => {
      if (t.id === 'unaware_oblivious' && w.unaware !== undefined) t.weight = Math.max(0.1, Number(w.unaware));
      if (t.id === 'casual_busy' && w.casual !== undefined) t.weight = Math.max(0.1, Number(w.casual));
      if (t.id === 'hyper_vigilant' && w.savvy !== undefined) t.weight = Math.max(0.1, Number(w.savvy));
      if (t.id === 'past_victim' && w.past_victim !== undefined) t.weight = Math.max(0.1, Number(w.past_victim));
      if (t.id === 'wildcard' && w.wildcard !== undefined) t.weight = Math.max(0.1, Number(w.wildcard));
    });
  }

  const tech = weightedPick(techArchetypesWithWeights);
  const identity = makeIdentity(options);

  const chaos = typeof options.chaos === 'number' ? Math.max(0, Math.min(100, options.chaos)) : 25;
  const hinglishLevel = options.hinglishLevel || 'off';

  return {
    batchPosition: `${index + 1} of ${total}`,
    name: identity.name,
    email: identity.email,
    age: identity.age,
    city: identity.city,
    phone: identity.phone,
    region: identity.region,
    hinglishLevel,
    chaos,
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

function getRandomPersonaSeed(index = 0, baseContext = '', options = {}) {
  const profile = buildRespondentProfile(index, 50, options);
  let text = `Profile: ${profile.name} (${profile.age}yo, ${profile.persona}, ${profile.techArchetypeName}) | Mood: ${profile.mood}`;
  if (baseContext && baseContext.trim()) {
    text += ` | Context: ${baseContext.trim()}`;
  }
  return text;
}

/* ------------------------------------------------------------------ *
 * GROQ CALL with candidate model fallback
 * ------------------------------------------------------------------ */
async function callGroq(groq, messages, temperature, retries = 5, preferredModel = null) {
  let modelCandidates = [...CANDIDATE_MODELS];
  if (preferredModel && !modelCandidates.includes(preferredModel)) {
    modelCandidates.unshift(preferredModel);
  } else if (preferredModel) {
    modelCandidates = [preferredModel, ...modelCandidates.filter((m) => m !== preferredModel)];
  }

  let modelIndex = 0;
  let model = modelCandidates[modelIndex];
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
      const isRateLimit = status === 429 || err?.message?.includes('rate_limit');

      if (isNotFound && modelIndex < modelCandidates.length - 1) {
        modelIndex++;
        model = modelCandidates[modelIndex];
        continue;
      }

      // If rate limited or daily token limit, switch to next candidate model immediately
      if (isRateLimit && modelIndex < modelCandidates.length - 1) {
        modelIndex++;
        model = modelCandidates[modelIndex];
        continue;
      }

      if (isRateLimit && attempt < retries) {
        const backoffMs = Math.min(1000 * Math.pow(2, attempt) + Math.random() * 500, 5000);
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }

      if (modelIndex < modelCandidates.length - 1) {
        modelIndex++;
        model = modelCandidates[modelIndex];
        continue;
      }

      throw err;
    }
  }
  throw lastErr;
}

const DEFAULT_SERVER_GROQ_KEY = process.env.GROQ_API_KEY || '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';

/* ------------------------------------------------------------------ *
 * PRIMARY EXPORT: generateFormResponses
 * ------------------------------------------------------------------ */
async function generateFormResponses(questions, userContext = '', apiKey = null, options = {}) {
  const activeKey = apiKey || DEFAULT_SERVER_GROQ_KEY;
  if (!activeKey) {
    throw new Error('No Groq API Key found. Provide an API key or configure GROQ_API_KEY.');
  }

  const groq = new Groq({ apiKey: activeKey });
  const profile = options.profile || buildRespondentProfile(options.index || 0, options.total || 1, options.advanced || {});
  const alreadyUsed = (options.alreadyUsed || []).slice(-12);

  let extraInstructions = '';
  if (profile.hinglishLevel === 'low') {
    extraInstructions += '\n- Mild natural Indian English/Hinglish touches (e.g. "yaar", "theek tha", "sahi hai") are acceptable if it feels conversational.';
  } else if (profile.hinglishLevel === 'mixed') {
    extraInstructions += '\n- Frequent natural Indian English/Hinglish phrasing (e.g. "it was totally sahi", "pakka worth it", "koi problem nahi thi") allowed for short & paragraph responses.';
  }

  const payload = {
    yourProfile: {
      name: profile.name,
      email: profile.email,
      age: profile.age,
      persona: profile.persona,
      howYouWrite: profile.personaDescription,
      technicalLiteracy: profile.techArchetypeName,
      techBehavior: profile.techDescription,
      mood: profile.mood,
      casing: profile.casing,
      shortTextLength: profile.shortTextWords,
      paragraphLength: profile.paragraphSentences,
    },
    userContext: userContext?.trim() || 'No special instructions. Answer honestly from your assigned persona and technical literacy perspective.',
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
    { role: 'system', content: SYSTEM_PROMPT + extraInstructions },
    {
      role: 'user',
      content:
        `Fill this form as ${profile.name} (${profile.age}yo) with assigned technical literacy (${profile.techArchetypeName}).\n\n` +
        `${JSON.stringify(payload, null, 2)}\n\n` +
        `Reminder: reflect realistic statistical variance, do NOT pick "Yes" or "Always" for everything, pick exact option strings, no banned phrases, JSON only.`,
    },
  ];

  const chaosFactor = (profile.chaos || 25) / 100;
  const temperature = Math.min(1.2, 0.75 + chaosFactor * 0.35 + Math.random() * 0.08);

  const response = await callGroq(groq, messages, temperature, 5, options.model);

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
 * POST-PROCESSING (Statistical Variance enforcement)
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
  const chaos = profile?.chaos !== undefined ? profile.chaos : 25;
  const jitterChance = 0.12 + (chaos / 100) * 0.30; // 12% to 42%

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

  // Random alternative valid option jitter to prevent single-choice monopoly
  if (options.length > 1 && Math.random() < jitterChance) {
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

    return { id: q.id, type: q.type, value, title: q.title };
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
 * OFFLINE MOCK
 * ------------------------------------------------------------------ */
function generateMockResponses(questions, userContext = '', iterationIndex = 0, customProfile = null) {
  const profile = customProfile || buildRespondentProfile(iterationIndex, 50);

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

  return questions.map((q) => {
    let value;
    switch (q.type) {
      case 'radio':
      case 'dropdown':
        value = selectOptionWithVariance(
          q.options?.length ? q.options[iterationIndex % q.options.length] : 'Yes',
          q.options,
          profile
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
        value = profile.techArchetype === 'unaware_oblivious' ? rand(1, 2) : rand(3, 5);
        break;
      case 'textarea':
        value = paras[iterationIndex % paras.length];
        break;
      default: {
        const idVal = identityValueFor(q, profile);
        if (idVal !== null) {
          value = idVal;
        } else {
          value = texts[iterationIndex % texts.length];
        }
      }
    }
    return { id: q.id, type: q.type, value, title: q.title };
  });
}

module.exports = {
  generateFormResponses,
  generateMockResponses,
  makeIdentity,
  detectIdentityFields,
  identityValueFor,
  buildRespondentProfile,
  getRandomPersonaSeed,
  extractUsedSnippets,
  selectOptionWithVariance,
  SYSTEM_PROMPT,
  PERSONAS,
  PERSONA_STYLES: PERSONAS,
  TECH_ARCHETYPES,
  BANNED_PHRASES,
  PRIMARY_MODEL,
  FALLBACK_MODEL,
  CANDIDATE_MODELS,
};
