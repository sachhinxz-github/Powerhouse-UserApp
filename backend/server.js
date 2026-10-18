const crypto = require('crypto');
const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');

require('./load-env');

const app = express();
app.use(express.json({ limit: '1mb' }));

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT) || 3001;

/**
 * Secret used to hash OTPs at rest and to sign verification tokens. A random
 * per-boot secret is fine for local dev (it just invalidates in-flight OTPs on
 * restart) but MUST be set in production so multiple instances agree.
 */
const OTP_SECRET = process.env.OTP_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.OTP_SECRET) {
  console.warn('OTP_SECRET is not set - using a random per-boot secret. Set it in production.');
}

const OTP_TTL_MS = 5 * 60 * 1000;          // OTP validity window
const OTP_MAX_ATTEMPTS = 5;                // wrong guesses before the OTP is burned
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;  // minimum gap between sends per email
const VERIFICATION_TOKEN_TTL_MS = 10 * 60 * 1000;

// Requests allowed per window, per key, for each rate-limited route.
const RATE_LIMITS = {
  sendOtp: { windowMs: 15 * 60 * 1000, max: 5 },
  verifyOtp: { windowMs: 15 * 60 * 1000, max: 20 },
  ai: { windowMs: 60 * 1000, max: 20 },
};

// ---------------------------------------------------------------------------
// CORS: allowlist only. Native apps send no Origin header, so those pass through.
// ---------------------------------------------------------------------------

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:8081',
  'http://localhost:19006',
  'http://localhost:3000',
];

const allowedOrigins = (process.env.ALLOWED_ORIGINS || DEFAULT_DEV_ORIGINS.join(','))
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    // No Origin means a native app, curl, or a same-origin request.
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed'));
  },
}));

// ---------------------------------------------------------------------------
// OTP storage and crypto
// ---------------------------------------------------------------------------

/** email -> { otpHash, expiresAt, attempts, lastSentAt } */
const otpStore = new Map();

const normalizeEmail = (email) =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const hashOtp = (email, otp) =>
  crypto.createHmac('sha256', OTP_SECRET).update(email + ':' + otp).digest('hex');

/** Constant-time compare so a wrong OTP cannot be discovered by timing. */
function safeEqual(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** 6-digit code from a CSPRNG rather than Math.random(). */
const generateOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

/**
 * Signed proof that this email completed OTP verification. The client sends it
 * back with the privileged action instead of the server trusting success:true.
 */
function issueVerificationToken(email) {
  const payload = Buffer.from(
    JSON.stringify({ email, exp: Date.now() + VERIFICATION_TOKEN_TTL_MS }),
  ).toString('base64url');
  const signature = crypto.createHmac('sha256', OTP_SECRET).update(payload).digest('base64url');
  return payload + '.' + signature;
}

function verifyVerificationToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  const expected = crypto.createHmac('sha256', OTP_SECRET).update(payload).digest('base64url');
  if (!safeEqual(signature, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Minimal in-memory rate limiter (no extra dependency).
//
// NOTE: like the OTP store above, this is per-process. Behind more than one
// instance, move both to Redis or the limits become per-instance, not global.
// ---------------------------------------------------------------------------

const rateBuckets = new Map();

function rateLimit(config, keyFn) {
  return (req, res, next) => {
    const key = req.path + ':' + keyFn(req);
    const now = Date.now();
    const bucket = rateBuckets.get(key);

    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + config.windowMs });
      return next();
    }

    if (bucket.count >= config.max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: 'Too many requests. Please try again in ' + retryAfter + ' seconds.',
      });
    }

    bucket.count += 1;
    return next();
  };
}

const clientIp = (req) => req.ip || req.socket.remoteAddress || 'unknown';
const bodyEmail = (req) => normalizeEmail(req.body && req.body.email) || clientIp(req);

// Drop expired buckets and OTPs periodically so memory does not grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (now > bucket.resetAt) rateBuckets.delete(key);
  }
  for (const [key, record] of otpStore) {
    if (now > record.expiresAt) otpStore.delete(key);
  }
  // Declared further down; the first sweep runs a minute after start-up.
  for (const [key, entry] of tokenCache) {
    if (now > entry.expiresAt) tokenCache.delete(key);
  }
}, 60 * 1000).unref();

// ---------------------------------------------------------------------------
// Mail transport
// ---------------------------------------------------------------------------

let transporter;
let usingEtherealFallback = false;

/** Test seam: lets a test supply a stub transport instead of real SMTP. */
function setTransporter(next) {
  transporter = next;
}

async function setupMailer() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT) || 587,
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    await transporter.verify();
    console.log('Mailer ready: ' + SMTP_HOST + ' as ' + SMTP_USER);
    return;
  }

  // No real SMTP configured - fall back to Ethereal so local dev still works.
  // Ethereal does NOT deliver mail; it only captures it behind a preview URL.
  const testAccount = await nodemailer.createTestAccount();
  transporter = nodemailer.createTransport({
    host: 'smtp.ethereal.email',
    port: 587,
    secure: false,
    auth: { user: testAccount.user, pass: testAccount.pass },
  });
  usingEtherealFallback = true;
  console.warn(
    'No SMTP_* env vars set - using Ethereal. Codes will NOT reach real inboxes; ' +
    'read them from the preview URL logged per send, or set SMTP_HOST/SMTP_USER/SMTP_PASS.',
  );
  console.log('Ethereal account: ' + testAccount.user);
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    mailer: transporter ? (usingEtherealFallback ? 'ethereal' : 'smtp') : 'starting',
    aiProxy: Boolean(process.env.OMNI_ROUTE_API_KEY),
  });
});

app.post(
  '/send-otp',
  rateLimit(RATE_LIMITS.sendOtp, clientIp),
  rateLimit(RATE_LIMITS.sendOtp, bodyEmail),
  async (req, res) => {
    const email = normalizeEmail(req.body.email);

    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }
    if (!transporter) {
      return res.status(503).json({ error: 'Mail service is still starting. Try again shortly.' });
    }

    const existing = otpStore.get(email);
    if (existing && Date.now() - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((OTP_RESEND_COOLDOWN_MS - (Date.now() - existing.lastSentAt)) / 1000);
      return res
        .status(429)
        .json({ error: 'Please wait ' + wait + ' seconds before requesting another code.' });
    }

    const otp = generateOtp();
    otpStore.set(email, {
      // Store only the hash, so a memory dump or log leak does not reveal codes.
      otpHash: hashOtp(email, otp),
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
      lastSentAt: Date.now(),
    });

    try {
      const info = await transporter.sendMail({
        from: process.env.MAIL_FROM || '"PowerHouse App" <noreply@powerhouse.app>',
        to: email,
        subject: 'Your PowerHouse Verification Code',
        text: 'Your verification code is: ' + otp + '. This code expires in 5 minutes.',
        html: '<b>Your verification code is: ' + otp + '</b><br/>This code expires in 5 minutes.',
      });

      if (usingEtherealFallback) {
        console.log('Preview URL (code is NOT emailed):', nodemailer.getTestMessageUrl(info));
      }

      res.json({ success: true, message: 'OTP sent successfully' });
    } catch (error) {
      otpStore.delete(email);
      console.error('Error sending email', error);
      res.status(500).json({ error: 'Failed to send OTP email' });
    }
  },
);

app.post(
  '/verify-otp',
  rateLimit(RATE_LIMITS.verifyOtp, clientIp),
  rateLimit(RATE_LIMITS.verifyOtp, bodyEmail),
  (req, res) => {
    const email = normalizeEmail(req.body.email);
    const otp = req.body.otp;

    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required' });
    }

    const record = otpStore.get(email);
    if (!record) {
      return res.status(400).json({ error: 'No OTP requested for this email' });
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(email);
      return res.status(400).json({ error: 'OTP has expired' });
    }

    // Burn the code after too many wrong guesses, so a 6-digit space cannot be
    // walked through by brute force.
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(email);
      return res.status(429).json({ error: 'Too many incorrect attempts. Request a new code.' });
    }

    if (!safeEqual(hashOtp(email, String(otp)), record.otpHash)) {
      record.attempts += 1;
      const remaining = OTP_MAX_ATTEMPTS - record.attempts;

      // Burn the code the moment the allowance runs out rather than waiting
      // for one more request, so the message and the stored state agree.
      if (remaining <= 0) {
        otpStore.delete(email);
        return res.status(400).json({ error: 'Invalid OTP. Request a new code.' });
      }

      return res.status(400).json({
        error: 'Invalid OTP. ' + remaining + ' attempt' + (remaining === 1 ? '' : 's') + ' remaining.',
      });
    }

    otpStore.delete(email);
    res.json({
      success: true,
      message: 'OTP verified successfully',
      verificationToken: issueVerificationToken(email),
    });
  },
);

// ---------------------------------------------------------------------------
// Member sign-in check for paid routes.
//
// The app sends the member's Firebase ID token as "Authorization: Bearer ...".
// It is checked with Firebase Auth's accounts:lookup endpoint, which needs only
// the project's public web API key (not a secret), so the backend needs no
// service account. Verified tokens are cached briefly to save round trips.
// ---------------------------------------------------------------------------

// Public web API key of the Firebase project (also in src/services/firebaseConfig.ts).
const FIREBASE_WEB_API_KEY =
  process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBxCuyZj93RpKgdhlO1133ug9ncXf90JL0';
const TOKEN_CACHE_MS = 5 * 60 * 1000;
const tokenCache = new Map(); // idToken -> { uid, expiresAt }

async function lookupFirebaseUser(idToken) {
  const response = await fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_API_KEY,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) return null;
  const data = await response.json();
  const user = data.users && data.users[0];
  return user && !user.disabled ? { uid: user.localId } : null;
}

let verifyIdToken = lookupFirebaseUser;

/** Test seam: replaces the Firebase lookup so tests never call Google. */
function setTokenVerifier(next) {
  verifyIdToken = next || lookupFirebaseUser;
  tokenCache.clear();
}

async function requireMember(req, res, next) {
  const header = req.get('authorization') || '';
  const idToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!idToken) {
    return res.status(401).json({ error: 'Sign in to use this feature.' });
  }

  const cached = tokenCache.get(idToken);
  if (cached && cached.expiresAt > Date.now()) {
    req.uid = cached.uid;
    return next();
  }

  try {
    const user = await verifyIdToken(idToken);
    if (!user) return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    tokenCache.set(idToken, { uid: user.uid, expiresAt: Date.now() + TOKEN_CACHE_MS });
    req.uid = user.uid;
    return next();
  } catch (error) {
    console.error('Token check failed', error);
    return res.status(503).json({ error: 'Could not check your sign-in. Try again shortly.' });
  }
}

// Cap what one request can cost: the model is chosen here, not by the caller.
const AI_MODEL = process.env.OMNI_ROUTE_MODEL || 'auto';
const AI_MAX_MESSAGES = 20;
const AI_MAX_CHARS = 8000;
const AI_ROLES = new Set(['system', 'user', 'assistant']);

const validMessages = (messages) =>
  Array.isArray(messages)
  && messages.length > 0
  && messages.length <= AI_MAX_MESSAGES
  && messages.every(m =>
    m && AI_ROLES.has(m.role) && typeof m.content === 'string' && m.content.length <= AI_MAX_CHARS);

/**
 * AI proxy, for signed-in members only. The OmniRoute key stays on the server:
 * anything shipped to the app under EXPO_PUBLIC_* is readable by every user.
 */
app.post(
  '/ai/chat',
  rateLimit(RATE_LIMITS.ai, clientIp),
  requireMember,
  rateLimit(RATE_LIMITS.ai, req => 'uid:' + req.uid),
  async (req, res) => {
  const apiKey = process.env.OMNI_ROUTE_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'AI is not configured on this server.' });
  }

  const messages = (req.body || {}).messages;
  const model = AI_MODEL;

  if (!validMessages(messages)) {
    return res.status(400).json({
      error: 'messages must be 1-' + AI_MAX_MESSAGES + ' chat messages of at most ' + AI_MAX_CHARS + ' characters each',
    });
  }

  const baseUrl = process.env.OMNI_ROUTE_BASE_URL || 'http://localhost:20128/v1';

  try {
    const upstream = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify({ model, messages }),
      signal: AbortSignal.timeout(30000),
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      console.error('OmniRoute error', upstream.status, data);
      return res.status(upstream.status).json({ error: 'AI request failed' });
    }
    res.json(data);
  } catch (error) {
    console.error('AI proxy error', error);
    res.status(502).json({ error: 'Could not reach the AI gateway.' });
  }
  },
);

// CORS rejections surface here rather than as an unhandled error.
app.use((err, req, res, next) => {
  if (err && err.message === 'Origin not allowed') {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  return next(err);
});

/**
 * Only start listening when run directly (`node server.js`). Requiring this
 * file from a test must not bind a port or send mail.
 */
if (require.main === module) {
  setupMailer()
    .catch((err) => console.error('Mailer setup failed:', err.message))
    .finally(() => {
      app.listen(PORT, () => {
        console.log('Backend server running on http://localhost:' + PORT);
      });
    });
}

module.exports = {
  app,
  setupMailer,
  setTransporter,
  setTokenVerifier,
  tokenCache,
  // Exported so a future privileged route can require proof of verification,
  // and so the OTP crypto can be tested without going over HTTP.
  verifyVerificationToken,
  issueVerificationToken,
  hashOtp,
  safeEqual,
  generateOtp,
  normalizeEmail,
  isValidEmail,
  otpStore,
  rateBuckets,
  OTP_MAX_ATTEMPTS,
};
