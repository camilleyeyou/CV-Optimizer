const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const logger = require('../logger');

const router = express.Router();

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

/**
 * Only Vercel Cron may call these. Vercel sends `Authorization: Bearer
 * $CRON_SECRET` when that env var is set on the project; without it configured
 * the endpoints stay closed rather than open to anyone.
 */
const requireCronSecret = (req, res, next) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
};

/**
 * Keep the Supabase project from pausing.
 *
 * Free-tier projects pause after a week of low database activity. Supabase
 * says "a few user requests to the database each day" is typically enough,
 * so one head-only count every three days was not: the project paused on
 * 29 Nov 2026 even though this cron ran on schedule. Now scheduled daily in
 * vercel.json (the most Vercel Hobby allows) and each run makes several real
 * queries, including one small write.
 */
const KEEPALIVE_WINDOW_MS = 24 * 60 * 60 * 1000;

router.get('/keepalive', requireCronSecret, async (req, res) => {
  const checks = await Promise.all([
    supabase.from('user_profiles').select('id', { count: 'exact', head: true }),
    supabase.from('resumes').select('id', { count: 'exact', head: true }),
    supabase.from('user_profiles').select('id').limit(1),
    // A real write on an existing table, so the day shows write activity too.
    supabase.rpc('increment_rate_limit', {
      p_key: 'keepalive:daily',
      p_window_ms: KEEPALIVE_WINDOW_MS,
    }),
  ]);

  const failed = checks.filter((r) => r.error).map((r) => r.error);
  if (failed.length > 0) {
    logger.error({ errors: failed }, 'Supabase keepalive query failed');
    return res.status(502).json({ status: 'error', failed: failed.length });
  }
  res.json({ status: 'ok', queries: checks.length, timestamp: new Date().toISOString() });
});

module.exports = router;
