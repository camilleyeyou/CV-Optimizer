#!/usr/bin/env node
/**
 * Live smoke test: calls every AI feature against the real OpenAI API with a
 * realistic resume and job description, then checks each reply has the shape
 * the app needs. The unit tests mock OpenAI, so they cannot catch what breaks
 * in production: a wrong model name, a dead key, a reply cut off at the token
 * limit, JSON the app cannot parse, or a call too slow for Vercel's 60s limit.
 *
 *   cd server && npm run smoke:ai             # uses server/.env
 *   npm run smoke:ai -- tailor parse          # only checks whose name matches
 *   npm run smoke:ai -- --large               # long senior resume (token limits)
 *
 * Costs a few cents per full run. Exits 1 if any check fails.
 */
require('dotenv').config();

const openaiService = require('../src/services/openaiService');
const atsService = require('../src/services/atsService');
const MODELS = require('../src/config/models');

const VERCEL_LIMIT_MS = 60000;

const JOB = `Senior Backend Engineer — Fintech Payments Platform
We are hiring a Senior Backend Engineer to design and scale our payments APIs.
Requirements: 5+ years building backend services in Node.js or Go; strong PostgreSQL
and Redis; AWS (ECS, Lambda, SQS); event-driven architecture with Kafka; REST and
gRPC API design; CI/CD and observability (Datadog, OpenTelemetry). Experience with
PCI-DSS, idempotent payment processing and mentoring engineers is a plus.`;

const RESUME = {
  personal_info: {
    first_name: 'Alex', last_name: 'Rivera', email: 'alex@example.com',
    job_title: 'Backend Engineer', location: 'Austin, TX',
  },
  summary: 'Backend engineer with 6 years of experience building APIs and data pipelines.',
  skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Docker', 'AWS', 'REST APIs'],
  work_experience: [
    {
      position: 'Backend Engineer', company: 'ShopWave', location: 'Austin, TX',
      start_date: '2021-03', end_date: '', current: true,
      description: [
        'Built order and checkout APIs in Node.js serving 2M requests per day',
        'Moved reporting jobs from cron scripts to a queue-based worker system',
        'Worked with the payments team on refund handling',
        'On-call for production incidents',
      ],
    },
    {
      position: 'Software Engineer', company: 'DataNest', location: 'Remote',
      start_date: '2018-06', end_date: '2021-02', current: false,
      description: [
        'Wrote ETL pipelines in Python loading data into PostgreSQL',
        'Added monitoring dashboards for pipeline failures',
        'Reviewed pull requests for a team of 5',
      ],
    },
  ],
  education: [{ institution: 'University of Texas', degree: 'B.S.', field_of_study: 'Computer Science', end_date: '2018' }],
};
// --large: a long, senior resume (6 jobs x 7 bullets). Long inputs are what
// push replies past their token limit, so run this before shipping AI changes.
if (process.argv.includes('--large')) {
  const verbs = ['Led', 'Designed', 'Shipped', 'Reduced', 'Automated', 'Migrated', 'Mentored'];
  RESUME.work_experience = Array.from({ length: 6 }, (_, i) => ({
    position: i === 0 ? 'Staff Backend Engineer' : `Senior Software Engineer ${i}`,
    company: `Company ${i + 1}`, location: 'Austin, TX',
    start_date: `${2023 - i * 2}-01`, end_date: i === 0 ? '' : `${2024 - i * 2}-12`, current: i === 0,
    description: verbs.map((v, j) => `${v} a ${['payments', 'search', 'billing', 'identity', 'analytics', 'messaging', 'checkout'][j]} service in Node.js and PostgreSQL handling ${(j + 1) * 3}M daily requests, improving reliability and cutting p95 latency by ${10 + j * 5}% across ${j + 2} regions`),
  }));
  RESUME.skills = [...RESUME.skills, 'Go', 'Redis', 'Kafka', 'gRPC', 'Terraform', 'Kubernetes', 'Datadog', 'GraphQL', 'Python', 'CI/CD', 'OpenTelemetry', 'SQS', 'Lambda', 'ECS'];
  RESUME.summary = `${RESUME.summary} Led platform teams of up to 8 engineers across payments, identity and data infrastructure, owning architecture, on-call and hiring.`;
}
// Some service methods read camelCase (resume builder state), others snake_case.
RESUME.workExperience = RESUME.work_experience.map((e) => ({ ...e, startDate: e.start_date, endDate: e.end_date }));

const RESUME_TEXT = `Alex Rivera — Backend Engineer — Austin, TX — alex@example.com
SUMMARY
${RESUME.summary}
EXPERIENCE
${RESUME.work_experience.map((e) => `${e.position}, ${e.company} (${e.start_date} – ${e.end_date || 'Present'})\n${e.description.map((d) => `- ${d}`).join('\n')}`).join('\n')}
EDUCATION
B.S. Computer Science, University of Texas, 2018
SKILLS
${RESUME.skills.join(', ')}`;

const nonEmptyString = (v) => typeof v === 'string' && v.trim().length > 20;
const nonEmptyArray = (v) => Array.isArray(v) && v.length > 0;

// Each check: what the feature is, the call, and the minimum shape its page needs.
const CHECKS = [
  ['summary', 'Generate summary', () => openaiService.generateSummary(RESUME, 'Senior Backend Engineer'),
    (r) => nonEmptyString(r) || 'expected summary text'],
  ['enhance', 'Enhance experience bullets', () => openaiService.enhanceExperience(RESUME.work_experience[0]),
    (r) => (nonEmptyArray(r) && r.every((b) => typeof b === 'string')) || 'expected an array of bullet strings'],
  ['cover-letter', 'Cover letter', () => openaiService.generateCoverLetter(RESUME, JOB),
    (r) => nonEmptyString(r) || 'expected cover letter text'],
  ['skills', 'Suggest skills', () => openaiService.suggestSkills(RESUME, JOB),
    (r) => (nonEmptyArray(r?.technical) || nonEmptyArray(r?.soft)) || 'expected technical/soft skill arrays'],
  ['tailor', 'Tailor resume to job', () => openaiService.tailorResume(RESUME, JOB),
    (r) => (nonEmptyString(r?.tailored_summary) && Array.isArray(r?.tailored_skills)
      && Array.isArray(r?.tailored_experience) && nonEmptyArray(r?.changes))
      || 'expected tailored_summary, tailored_skills, tailored_experience, changes'],
  ['questions', 'AI creator: questions', () => openaiService.generateQuestions(JOB),
    (r) => (r && typeof r === 'object') || 'expected a questions object'],
  ['creator', 'AI creator: build resume', () => openaiService.generateResumeFromAnswers(JOB, {
    'What is your most relevant experience?': 'Built checkout and refund APIs at ShopWave in Node.js and PostgreSQL',
    'What technologies do you use daily?': 'Node.js, TypeScript, PostgreSQL, Redis, AWS SQS, Docker',
    'Biggest achievement?': 'Cut checkout API p95 latency from 800ms to 220ms',
  }, 'Senior Backend Engineer'),
    (r) => (r && typeof r === 'object' && Object.keys(r).length > 0) || 'expected a resume object'],
  ['interview', 'Interview prep: questions', () => openaiService.generateInterviewQuestions(RESUME, JOB),
    (r) => nonEmptyArray(r) || 'expected an array of questions'],
  ['evaluate', 'Interview prep: grade answer', () => openaiService.evaluateAnswer(
    'Tell me about a time you handled a production incident.',
    'At ShopWave a refund job double-processed payments. I paused the queue, added an idempotency key and backfilled the bad rows within two hours.',
    JOB),
    (r) => (r && typeof r === 'object' && Object.keys(r).length > 0) || 'expected an evaluation object'],
  ['email', 'Follow-up email', () => openaiService.generateEmail('follow-up', { position: 'Senior Backend Engineer', company: 'PayCo' }),
    (r) => (r && typeof r === 'object' && Object.keys(r).length > 0) || 'expected an email object'],
  ['translate', 'Translate resume', () => openaiService.translateResume(RESUME, 'Spanish'),
    (r) => nonEmptyString(r?.summary) || 'expected a translated summary'],
  ['parse', 'Import PDF: parse resume text', () => atsService.parseResumeToJSON(RESUME_TEXT),
    (r) => (r?.personal_info?.first_name && nonEmptyArray(r?.work_experience)) || 'expected personal_info and work_experience'],
  ['ats-analyze', 'ATS checker: analyze', () => atsService.analyzeATS(RESUME_TEXT, 'Senior Backend Engineer', JOB),
    (r) => (r && typeof r === 'object' && Object.keys(r).length > 0) || 'expected an analysis object'],
  ['ats-optimize', 'ATS checker: optimize', () => atsService.optimizeResume(RESUME_TEXT, 'Senior Backend Engineer', JOB, null),
    (r) => (r && typeof r === 'object' && Object.keys(r).length > 0) || 'expected an optimized resume object'],
];

async function run() {
  if (!process.env.OPENAI_API_KEY) {
    console.error('OPENAI_API_KEY is not set (server/.env).');
    process.exit(1);
  }
  // A key pasted into OPENAI_MODEL_* is rejected (with a warning) by config/models.js.

  const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const selected = filters.length ? CHECKS.filter(([id]) => filters.some((f) => id.includes(f))) : CHECKS;
  console.log(`Models: default=${MODELS.DEFAULT} premium=${MODELS.PREMIUM} — running ${selected.length} checks in parallel\n`);

  const results = await Promise.all(selected.map(async ([id, name, call, validate]) => {
    const started = Date.now();
    try {
      const out = await call();
      const ms = Date.now() - started;
      const verdict = validate(out);
      if (verdict !== true) return { id, name, ms, ok: false, why: `bad shape: ${verdict}` };
      if (ms > VERCEL_LIMIT_MS * 0.8) return { id, name, ms, ok: false, why: `too slow: close to Vercel's ${VERCEL_LIMIT_MS / 1000}s limit` };
      return { id, name, ms, ok: true };
    } catch (err) {
      const why = [err.status, err.code, err.message].filter(Boolean).join(' ');
      return { id, name, ms: Date.now() - started, ok: false, why };
    }
  }));

  for (const r of results) {
    const line = `${r.ok ? 'PASS' : 'FAIL'}  ${r.id.padEnd(13)} ${String((r.ms / 1000).toFixed(1)).padStart(5)}s  ${r.name}`;
    console.log(r.ok ? line : `${line}\n      -> ${r.why}`);
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}

run();
