const { redact } = require('../src/logger');

describe('log redaction', () => {
  const openaiKey = `sk-proj-${'A1b2C3d4'.repeat(10)}`;

  test('scrubs an OpenAI key echoed inside an upstream error message', () => {
    const out = redact({
      status: 404,
      err: `404 The model \`${openaiKey}\` does not exist or you do not have access to it.`,
    });
    expect(out.err).not.toContain(openaiKey);
    expect(out.err).toContain('[REDACTED');
    expect(out.status).toBe(404);
  });

  test('scrubs Stripe, webhook, JWT and bearer secrets, including in Error objects', () => {
    const jwt = `eyJ${'a'.repeat(20)}.${'b'.repeat(20)}.${'c'.repeat(20)}`;
    const out = redact({
      nested: { stripe: `key sk_live_${'x'.repeat(24)}`, hook: `whsec_${'y'.repeat(24)}` },
      header: `Bearer ${'z'.repeat(40)}`,
      jwt,
      error: new Error(`failed with ${openaiKey}`),
    });
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/sk_live_x{10}|whsec_y{10}|z{30}|a{20}\.b{20}/);
    expect(text).not.toContain(openaiKey);
  });

  test('leaves ordinary messages alone', () => {
    expect(redact('AI request failed for user 42')).toBe('AI request failed for user 42');
  });
});

describe('model name validation', () => {
  const load = (env) => {
    jest.resetModules();
    const saved = { ...process.env };
    Object.assign(process.env, env);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const models = require('../src/config/models');
    const warned = warn.mock.calls.map((c) => c.join(' ')).join('\n');
    warn.mockRestore();
    process.env = saved;
    return { models, warned };
  };

  test('an API key in OPENAI_MODEL_DEFAULT falls back to the default model, without logging the key', () => {
    const key = `sk-proj-${'Q9'.repeat(40)}`;
    const { models, warned } = load({ OPENAI_MODEL_DEFAULT: key });
    expect(models.DEFAULT).toBe('gpt-5.4-mini');
    expect(warned).toContain('OPENAI_MODEL_DEFAULT');
    expect(warned).not.toContain(key);
  });

  test('a real model name is used as given', () => {
    const { models } = load({ OPENAI_MODEL_PREMIUM: 'gpt-5.4-2026-03-17' });
    expect(models.PREMIUM).toBe('gpt-5.4-2026-03-17');
  });
});
