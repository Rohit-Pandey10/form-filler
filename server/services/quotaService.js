const fs = require('fs');
const path = require('path');

const isServerless = Boolean(process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT);
const DATA_DIR = isServerless ? path.join('/tmp', 'form-filler-data') : path.join(__dirname, '../../data');
const USAGE_FILE = path.join(DATA_DIR, 'usage.json');

const QUOTA_PER_USER = parseInt(process.env.QUOTA_PER_USER, 10) || 400;
const QUOTA_PER_IP = parseInt(process.env.QUOTA_PER_IP, 10) || 800;
const MAX_PER_BATCH = parseInt(process.env.MAX_PER_BATCH, 10) || 50;
const QUOTA_PERIOD = process.env.QUOTA_PERIOD || 'lifetime';

// In-memory cache synced with disk
let usageData = {
  users: {},
  ips: {},
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadUsage() {
  ensureDataDir();
  if (fs.existsSync(USAGE_FILE)) {
    try {
      const raw = fs.readFileSync(USAGE_FILE, 'utf8');
      usageData = JSON.parse(raw);
      if (!usageData.users) usageData.users = {};
      if (!usageData.ips) usageData.ips = {};
    } catch (e) {
      console.error('Error reading usage file, initializing fresh:', e);
      usageData = { users: {}, ips: {} };
    }
  } else {
    usageData = { users: {}, ips: {} };
    saveUsageSync();
  }
}

function saveUsageSync() {
  ensureDataDir();
  const tmpFile = `${USAGE_FILE}.tmp.${Date.now()}`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(usageData, null, 2), 'utf8');
    fs.renameSync(tmpFile, USAGE_FILE);
  } catch (e) {
    console.error('Error atomically writing usage file:', e);
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch (_) {}
  }
}

// In-flight reservations: key -> count
const reservations = new Map();

function getReservationKey(id, ip) {
  return `${id || 'anonymous'}:${ip || 'unknown'}`;
}

function getUsage(id, ip = '') {
  loadUsage();
  const userRecord = (id && usageData.users[id]) || { used: 0 };
  const ipRecord = (ip && usageData.ips[ip]) || { used: 0 };

  const userUsed = userRecord.used || 0;
  const ipUsed = ipRecord.used || 0;

  const userRemaining = Math.max(0, QUOTA_PER_USER - userUsed);
  const ipRemaining = Math.max(0, QUOTA_PER_IP - ipUsed);

  const effectiveRemaining = Math.min(userRemaining, ipRemaining);

  return {
    userId: id,
    used: userUsed,
    limit: QUOTA_PER_USER,
    remaining: effectiveRemaining,
    ipUsed,
    ipLimit: QUOTA_PER_IP,
    ipRemaining,
    maxPerBatch: MAX_PER_BATCH,
    quotaPeriod: QUOTA_PERIOD,
  };
}

/**
 * Reserve responses before batch starts.
 * @returns {{ allowed: boolean, remaining: number, used: number, limit: number, error?: string }}
 */
function reserve(id, ip, count) {
  const usage = getUsage(id, ip);
  if (count > usage.remaining) {
    return {
      allowed: false,
      error: 'quota_exceeded',
      used: usage.used,
      limit: usage.limit,
      remaining: usage.remaining,
    };
  }

  const key = getReservationKey(id, ip);
  const currentReserved = reservations.get(key) || 0;
  reservations.set(key, currentReserved + count);

  return {
    allowed: true,
    used: usage.used,
    limit: usage.limit,
    remaining: usage.remaining - count,
  };
}

/**
 * Commit successfully submitted responses (1 per response).
 */
function commit(id, ip, count = 1) {
  loadUsage();
  if (id) {
    if (!usageData.users[id]) usageData.users[id] = { used: 0, lastUpdated: Date.now() };
    usageData.users[id].used += count;
    usageData.users[id].lastUpdated = Date.now();
  }
  if (ip) {
    if (!usageData.ips[ip]) usageData.ips[ip] = { used: 0, lastUpdated: Date.now() };
    usageData.ips[ip].used += count;
    usageData.ips[ip].lastUpdated = Date.now();
  }

  const key = getReservationKey(id, ip);
  const currentReserved = reservations.get(key) || 0;
  reservations.set(key, Math.max(0, currentReserved - count));

  saveUsageSync();
  return getUsage(id, ip);
}

/**
 * Release reserved responses on failure, stop, or dry run finish.
 */
function release(id, ip, count = 1) {
  const key = getReservationKey(id, ip);
  const currentReserved = reservations.get(key) || 0;
  reservations.set(key, Math.max(0, currentReserved - count));
  return getUsage(id, ip);
}

// Initial load
loadUsage();

module.exports = {
  getUsage,
  reserve,
  commit,
  release,
  QUOTA_PER_USER,
  QUOTA_PER_IP,
  MAX_PER_BATCH,
  QUOTA_PERIOD,
};

