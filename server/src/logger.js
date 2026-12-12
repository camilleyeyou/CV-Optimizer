const pino = require('pino');

// Secret-shaped strings never reach the logs. Upstream errors echo request
// values back: OpenAI repeated an API key in full in a "model not found"
// error after the key had been pasted into OPENAI_MODEL_DEFAULT, and that
// message went straight into the production logs.
const SECRET_PATTERNS = [
  /sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, // OpenAI keys
  /\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}/g, // Stripe secret / restricted keys
  /\bwhsec_[A-Za-z0-9]{10,}/g, // Stripe webhook secrets
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWTs (Supabase keys, sessions)
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/gi, // Authorization headers
];

const redactString = (str) =>
  SECRET_PATTERNS.reduce((out, re) => out.replace(re, (m) => `[REDACTED ${m.slice(0, 7)}…]`), str);

function redact(value, depth = 0) {
  if (typeof value === 'string') return redactString(value);
  if (depth > 6 || value === null || typeof value !== 'object') return value;
  if (value instanceof Error) {
    return { type: value.name, message: redactString(value.message), stack: value.stack && redactString(value.stack) };
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = redact(v, depth + 1);
  return out;
}

const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  hooks: {
    logMethod(args, method) {
      return method.apply(this, args.map((a) => redact(a)));
    },
  },
  ...(process.env.NODE_ENV !== 'production' && {
    transport: {
      target: 'pino/file',
      options: { destination: 1 }, // stdout
    },
  }),
});

module.exports = logger;
module.exports.redact = redact;
