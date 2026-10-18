const request = require('supertest');

// A fixed secret makes signed tokens reproducible across the suite.
process.env.OTP_SECRET = 'test-secret-do-not-use-in-production';

const {
  app,
  setTransporter,
  hashOtp,
  safeEqual,
  generateOtp,
  normalizeEmail,
  isValidEmail,
  issueVerificationToken,
  verifyVerificationToken,
  otpStore,
  rateBuckets,
  OTP_MAX_ATTEMPTS,
} = require('./server');

/** Captures the OTP out of the mail body instead of sending anything. */
const sentCodes = [];
const stubTransport = {
  sendMail: async ({ text }) => {
    const match = /(\d{6})/.exec(text || '');
    sentCodes.push(match ? match[1] : null);
    return { messageId: 'test' };
  },
};

beforeAll(() => setTransporter(stubTransport));

beforeEach(() => {
  sentCodes.length = 0;
  otpStore.clear();
  rateBuckets.clear();
});

const sendOtp = (email) => request(app).post('/send-otp').send({ email });
const verifyOtp = (email, otp) => request(app).post('/verify-otp').send({ email, otp });

describe('email handling', () => {
  it('normalises case and whitespace', () => {
    expect(normalizeEmail('  Test@Example.COM ')).toBe('test@example.com');
    expect(normalizeEmail(undefined)).toBe('');
    expect(normalizeEmail(42)).toBe('');
  });

  it('accepts plausible addresses and rejects junk', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('nope')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a b@c.com')).toBe(false);
  });

  it('treats differently-cased addresses as one account', async () => {
    await sendOtp('Person@Example.com').expect(200);
    // The cooldown is keyed on the normalised address.
    const second = await sendOtp('person@example.com');
    expect(second.status).toBe(429);
  });
});

describe('OTP generation and storage', () => {
  it('always produces six digits, including leading zeroes', () => {
    for (let i = 0; i < 500; i += 1) {
      expect(generateOtp()).toMatch(/^\d{6}$/);
    }
  });

  it('never stores the code in plain text', async () => {
    await sendOtp('store@example.com').expect(200);

    const record = otpStore.get('store@example.com');
    const code = sentCodes[0];

    expect(code).toMatch(/^\d{6}$/);
    expect(record.otpHash).not.toContain(code);
    expect(record.otpHash).toBe(hashOtp('store@example.com', code));
  });

  it('binds the hash to the email, so a code cannot be replayed on another account', () => {
    expect(hashOtp('a@example.com', '123456')).not.toBe(hashOtp('b@example.com', '123456'));
  });
});

describe('safeEqual', () => {
  it('compares equal strings as equal', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
  });

  it('rejects different values and differing lengths without throwing', () => {
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', 'a')).toBe(false);
  });
});

describe('POST /send-otp', () => {
  it('rejects a missing or malformed email', async () => {
    await request(app).post('/send-otp').send({}).expect(400);
    await sendOtp('not-an-email').expect(400);
  });

  it('sends a code for a valid address', async () => {
    const res = await sendOtp('ok@example.com').expect(200);
    expect(res.body.success).toBe(true);
    expect(sentCodes[0]).toMatch(/^\d{6}$/);
  });

  it('applies a resend cooldown', async () => {
    await sendOtp('cool@example.com').expect(200);
    const res = await sendOtp('cool@example.com').expect(429);
    expect(res.body.error).toMatch(/wait/i);
  });

  it('rate limits repeated requests across different addresses', async () => {
    // The per-IP limit is 5 per window; each address is distinct so only the
    // IP limiter can trip here.
    const codes = [];
    for (let i = 0; i < 7; i += 1) {
      const res = await sendOtp(`user${i}@example.com`);
      codes.push(res.status);
    }
    expect(codes.filter(s => s === 200).length).toBe(5);
    expect(codes.filter(s => s === 429).length).toBe(2);
  });
});

describe('POST /verify-otp', () => {
  const email = 'verify@example.com';

  const requestCode = async () => {
    await sendOtp(email).expect(200);
    return sentCodes[sentCodes.length - 1];
  };

  it('requires both fields', async () => {
    await request(app).post('/verify-otp').send({ email }).expect(400);
    await request(app).post('/verify-otp').send({ otp: '123456' }).expect(400);
  });

  it('rejects a code that was never requested', async () => {
    const res = await verifyOtp('nobody@example.com', '123456').expect(400);
    expect(res.body.error).toMatch(/no otp/i);
  });

  it('accepts the correct code and returns a signed token', async () => {
    const code = await requestCode();
    const res = await verifyOtp(email, code).expect(200);

    expect(res.body.success).toBe(true);
    expect(verifyVerificationToken(res.body.verificationToken)).toMatchObject({ email });
  });

  it('burns the code after use, so it cannot be replayed', async () => {
    const code = await requestCode();
    await verifyOtp(email, code).expect(200);

    const replay = await verifyOtp(email, code).expect(400);
    expect(replay.body.error).toMatch(/no otp/i);
  });

  it('counts down remaining attempts and then burns the code', async () => {
    await requestCode();

    for (let i = 1; i < OTP_MAX_ATTEMPTS; i += 1) {
      const res = await verifyOtp(email, '000000').expect(400);
      expect(res.body.error).toMatch(/invalid otp/i);
    }

    // The final wrong guess exhausts the allowance...
    await verifyOtp(email, '000000').expect(400);
    // ...and the code is gone, so brute force cannot continue.
    expect(otpStore.has(email)).toBe(false);
  });

  it('rejects an expired code', async () => {
    await requestCode();
    const record = otpStore.get(email);
    record.expiresAt = Date.now() - 1;

    const res = await verifyOtp(email, '123456').expect(400);
    expect(res.body.error).toMatch(/expired/i);
  });
});

describe('verification tokens', () => {
  it('round-trips a signed token', () => {
    const token = issueVerificationToken('member@example.com');
    expect(verifyVerificationToken(token)).toMatchObject({ email: 'member@example.com' });
  });

  it('rejects a tampered payload', () => {
    const token = issueVerificationToken('member@example.com');
    const [, signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ email: 'attacker@example.com', exp: Date.now() + 60000 }),
    ).toString('base64url');

    expect(verifyVerificationToken(`${forged}.${signature}`)).toBeNull();
  });

  it('rejects a tampered signature and malformed input', () => {
    const token = issueVerificationToken('member@example.com');
    const [payload] = token.split('.');

    expect(verifyVerificationToken(`${payload}.deadbeef`)).toBeNull();
    expect(verifyVerificationToken('garbage')).toBeNull();
    expect(verifyVerificationToken('')).toBeNull();
    expect(verifyVerificationToken(null)).toBeNull();
  });

  it('rejects an expired token', () => {
    const payload = Buffer.from(
      JSON.stringify({ email: 'member@example.com', exp: Date.now() - 1000 }),
    ).toString('base64url');
    const crypto = require('crypto');
    const signature = crypto
      .createHmac('sha256', process.env.OTP_SECRET)
      .update(payload)
      .digest('base64url');

    expect(verifyVerificationToken(`${payload}.${signature}`)).toBeNull();
  });
});

describe('CORS', () => {
  it('allows a request with no Origin (native apps)', async () => {
    await sendOtp('native@example.com').expect(200);
  });

  it('rejects a browser origin that is not allowlisted', async () => {
    const res = await request(app)
      .post('/send-otp')
      .set('Origin', 'https://evil.example')
      .send({ email: 'x@example.com' });

    expect(res.status).toBe(403);
  });
});

describe('GET /health', () => {
  it('reports service status', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.body.ok).toBe(true);
  });
});

describe('POST /ai/chat', () => {
  const { setTokenVerifier } = require('./server');
  const chat = (token, body) => {
    const req = request(app).post('/ai/chat');
    if (token) req.set('Authorization', 'Bearer ' + token);
    return req.send(body);
  };
  const hello = { messages: [{ role: 'user', content: 'Plan me a workout' }] };
  const realFetch = global.fetch;

  beforeEach(() => {
    process.env.OMNI_ROUTE_API_KEY = 'test-key';
    setTokenVerifier(async token => (token === 'good-token' ? { uid: 'member-1' } : null));
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ choices: [] }) }));
  });

  afterAll(() => {
    delete process.env.OMNI_ROUTE_API_KEY;
    setTokenVerifier(null);
    global.fetch = realFetch;
  });

  it('refuses callers who are not signed in, without touching the gateway', async () => {
    await chat(null, hello).expect(401);
    await chat('forged-token', hello).expect(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('forwards a signed-in member with the server-chosen model', async () => {
    await chat('good-token', { ...hello, model: 'some-expensive-model' }).expect(200);
    const sent = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(sent.model).toBe('auto');
    expect(sent.messages).toEqual(hello.messages);
  });

  it('rejects oversized or malformed conversations', async () => {
    await chat('good-token', { messages: [] }).expect(400);
    await chat('good-token', { messages: [{ role: 'user', content: 'x'.repeat(8001) }] }).expect(400);
    await chat('good-token', { messages: [{ role: 'tool', content: 'hi' }] }).expect(400);
    const many = Array.from({ length: 21 }, () => ({ role: 'user', content: 'hi' }));
    await chat('good-token', { messages: many }).expect(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('reports a sign-in check outage as unavailable, not as success', async () => {
    setTokenVerifier(async () => {
      throw new Error('network down');
    });
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await chat('good-token', hello).expect(503);
    errorSpy.mockRestore();
  });
});
