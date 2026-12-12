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

module.exports = {
  DEFAULT: pick('OPENAI_MODEL_DEFAULT', DEFAULTS.DEFAULT),
  PREMIUM: pick('OPENAI_MODEL_PREMIUM', DEFAULTS.PREMIUM),
  looksLikeModelName,
};
