// Central OpenAI model configuration. Override via env vars to change the model
// everywhere with no code edits. Verify exact model IDs in the OpenAI dashboard.
const DEFAULTS = {
  DEFAULT: 'gpt-5.4-mini',
  PREMIUM: 'gpt-5.4',
};

// A model name is short and has no secret prefix. An API key pasted into
// OPENAI_MODEL_* (it happened) would otherwise be sent to OpenAI as the
// model, fail every request, and come back in full inside the error message.
const looksLikeModelName = (v) => /^[A-Za-z0-9][A-Za-z0-9._:-]{1,63}$/.test(v) && !/^(sk|rk|pk)[-_]/.test(v);

function pick(envName, fallback) {
  const raw = (process.env[envName] || '').trim();
  if (!raw) return fallback;
  if (looksLikeModelName(raw)) return raw;
  // Never log the value itself: it may be a secret.
  console.warn(`${envName} is not a valid model name (it looks like an API key or junk); using ${fallback}.`);
  return fallback;
}

const DEFAULT = pick('OPENAI_MODEL_DEFAULT', DEFAULTS.DEFAULT);
const PREMIUM = pick('OPENAI_MODEL_PREMIUM', DEFAULTS.PREMIUM);

module.exports = {
  DEFAULT,
  PREMIUM,
  // Tailoring decides how good the user's resume gets, so it runs on the
  // stronger model; it falls back to DEFAULT if that one is too slow.
  TAILOR: pick('OPENAI_MODEL_TAILOR', PREMIUM),
  looksLikeModelName,
};
