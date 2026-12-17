/**
 * Tailor a builder resume to a job description.
 *
 * The old version asked the model to "match the job" without telling it what
 * the score checks, then showed the model's own guess as the score. This one:
 *   1. scores the resume first with the real engine and the same keyword list
 *      the ATS score uses (cached per job description);
 *   2. hands the model that list of missing keywords and the exact bullets
 *      that lose points (no action verb, first person, weak phrases), with a
 *      firm rule to add only what the resume already supports;
 *   3. builds the before/after list itself (the model returns only what it
 *      changed, which keeps the answer short enough for the stronger model);
 *   4. re-scores the tailored resume with the same engine and reports the real
 *      before and after, plus what each change is worth.
 */

const MODELS = require('../config/models');
const {
  computeATSScore,
  ACTION_VERBS,
  WEAK_PHRASES,
  startsWithActionVerb,
  hasFirstPerson,
  weakPhrasesIn,
} = require('./atsScoring');
const { resumeDataToText, skillList } = require('./resumeText');

// Vercel stops the function at 60s. Keep a margin for the keyword lookup,
// scoring and the response.
const TOTAL_BUDGET_MS = 52000;
const MIN_FALLBACK_MS = 9000;
const PRIMARY_MAX_MS = 38000;

const str = (v) => String(v == null ? '' : v).trim();

function workOf(resume) {
  const w = resume.work_experience || resume.workExperience || [];
  return Array.isArray(w) ? w : [];
}

function scoreOf(resume, jobDescription, keywords) {
  return computeATSScore({
    resumeText: resumeDataToText(resume),
    structured: resume,
    jobDescription,
    providedKeywords: keywords,
  });
}

/** What each bullet loses points for, so the model fixes exactly those. */
function bulletNotes(work) {
  const notes = [];
  work.forEach((exp, i) => {
    const desc = Array.isArray(exp.description) ? exp.description : [];
    desc.forEach((b, j) => {
      const text = str(b);
      if (!text) return;
      const issues = [];
      if (!startsWithActionVerb(text)) issues.push('does not start with an action verb');
      if (hasFirstPerson(text)) issues.push('uses first person');
      const weak = weakPhrasesIn(text);
      if (weak.length) issues.push(`uses "${weak.join('", "')}"`);
      if (issues.length) notes.push(`job ${i}, bullet ${j}: ${issues.join('; ')}`);
    });
  });
  return notes;
}

function buildPrompt(resume, jobDescription, before) {
  const work = workOf(resume).map((e, index) => ({
    index,
    position: str(e.position),
    company: str(e.company),
    bullets: (Array.isArray(e.description) ? e.description : []).map(str).filter(Boolean),
  }));
  const missing = before.keyword_match.missing;
  const found = before.keyword_match.found;
  const notes = bulletNotes(workOf(resume));

  const system = [
    'You are an expert resume writer who tailors resumes to a job so they pass applicant tracking systems (ATS) and read well to a recruiter.',
    'You never invent facts. You may reword, reorder and sharpen what the resume already says, and use the job\'s exact wording for things the person has clearly done or used.',
    'You do not add employers, titles, dates, degrees, certifications, tools or numbers the resume does not support. You keep every number the resume already has.',
    'Always respond with valid JSON only.',
  ].join(' ');

  const user = `Tailor this resume to the job below.

THE ATS CHECKS THESE JOB KEYWORDS (exact words, matched loosely for plurals and tense):
- Already in the resume: ${found.length ? found.join(', ') : '(none)'}
- MISSING from the resume: ${missing.length ? missing.join(', ') : '(none)'}

For each missing keyword:
- If the resume already shows the person has this skill, tool or experience (it is named, implied by a closely related tool, or clearly described in a bullet), work the keyword in using its exact wording: in the summary, in a bullet where it fits, and in skills if it is a skill or tool.
- If the resume gives no evidence for it, do NOT add it anywhere. List it in "not_added" with a short reason.

Bullets that lose points:
${notes.length ? notes.map((n) => `- ${n}`).join('\n') : '- (none)'}
Start every bullet with a strong past-tense action verb, preferably one of: ${ACTION_VERBS.join(', ')}. Never use first person (I, me, my). Never use these phrases: ${WEAK_PHRASES.join(', ')}. Keep every number and result that is already there; do not invent new numbers.

RESUME
Summary: ${str(resume.summary) || '(none)'}
Skills: ${JSON.stringify(skillList(resume.skills))}
Experience: ${JSON.stringify(work)}

JOB DESCRIPTION
${String(jobDescription).slice(0, 9000)}

Return JSON with exactly these keys:
{
  "summary": "the tailored 2-4 sentence summary, or null if it needs no change",
  "skills_to_add": ["only skills or tools from the missing keywords that the resume supports"],
  "experience": [
    { "index": 0, "bullets": ["every bullet for this job, in order, rewritten where needed"] }
  ],
  "not_added": [ { "keyword": "missing keyword", "reason": "why the resume does not support it" } ]
}

Rules:
- Include a job in "experience" only if you changed at least one of its bullets, and then return ALL of its bullets.
- Keep the same number of bullets per job, or one more at most. Do not drop a bullet.
- Each bullet is one line, under 35 words.
- Do not repeat the same keyword in every bullet; use each where it reads naturally.`;

  return { system, user };
}

function sanitize(raw, resume) {
  const work = workOf(resume);
  const out = { summary: null, skillsToAdd: [], experience: [], notAdded: [] };
  if (!raw || typeof raw !== 'object') return out;

  const summary = str(raw.summary);
  if (summary && summary.toLowerCase() !== 'null' && summary !== str(resume.summary)) out.summary = summary;

  const current = new Set(skillList(resume.skills).map((s) => s.toLowerCase()));
  const seen = new Set();
  for (const s of Array.isArray(raw.skills_to_add) ? raw.skills_to_add : []) {
    const v = str(s);
    const k = v.toLowerCase();
    if (v && v.length <= 60 && !current.has(k) && !seen.has(k)) {
      seen.add(k);
      out.skillsToAdd.push(v);
    }
  }
  out.skillsToAdd = out.skillsToAdd.slice(0, 12);

  const used = new Set();
  for (const e of Array.isArray(raw.experience) ? raw.experience : []) {
    const index = Number(e && e.index);
    if (!Number.isInteger(index) || index < 0 || index >= work.length || used.has(index)) continue;
    const original = (Array.isArray(work[index].description) ? work[index].description : []).map(str).filter(Boolean);
    const bullets = (Array.isArray(e.bullets) ? e.bullets : Array.isArray(e.description) ? e.description : [])
      .map(str)
      .filter(Boolean);
    // Never lose content: a rewrite with fewer bullets than before is dropped.
    if (!bullets.length || bullets.length < original.length || bullets.length > original.length + 1) continue;
    if (bullets.join('\n') === original.join('\n')) continue;
    used.add(index);
    out.experience.push({ index, bullets });
  }

  for (const n of Array.isArray(raw.not_added) ? raw.not_added : []) {
    const keyword = str(n && n.keyword);
    if (keyword) out.notAdded.push({ keyword, reason: str(n.reason).slice(0, 200) });
  }
  return out;
}

function applyEdits(resume, edits) {
  const next = { ...resume };
  if (edits.summary) next.summary = edits.summary;
  if (edits.skillsToAdd && edits.skillsToAdd.length) {
    next.skills = [...skillList(resume.skills), ...edits.skillsToAdd];
  }
  if (edits.experience && edits.experience.length) {
    const work = [...workOf(resume)];
    for (const e of edits.experience) {
      work[e.index] = { ...work[e.index], description: e.bullets };
    }
    next.work_experience = work;
  }
  return next;
}

function buildChanges(resume, edits, jobDescription, keywords, beforeScore) {
  const changes = [];
  const gain = (partial) =>
    scoreOf(applyEdits(resume, partial), jobDescription, keywords).overall_score - beforeScore;

  if (edits.summary) {
    changes.push({
      id: 'summary',
      section: 'summary',
      label: 'Summary rewritten for this job',
      before: str(resume.summary),
      after: edits.summary,
      points: gain({ summary: edits.summary }),
    });
  }
  if (edits.skillsToAdd.length) {
    const list = edits.skillsToAdd;
    changes.push({
      id: 'skills',
      section: 'skills',
      label: `Add ${list.length} skill${list.length > 1 ? 's' : ''}: ${list.slice(0, 4).join(', ')}${list.length > 4 ? '…' : ''}`,
      before: skillList(resume.skills).join(', '),
      after: [...skillList(resume.skills), ...list].join(', '),
      added: list,
      points: gain({ skillsToAdd: list }),
    });
  }
  const work = workOf(resume);
  for (const e of edits.experience) {
    const job = work[e.index] || {};
    const original = (Array.isArray(job.description) ? job.description : []).map(str).filter(Boolean);
    const title = [str(job.position), str(job.company)].filter(Boolean).join(' at ') || `Job ${e.index + 1}`;
    changes.push({
      id: `experience_${e.index}`,
      section: 'experience',
      index: e.index,
      label: `${title}: bullets reworded`,
      before: original.map((b) => `• ${b}`).join('\n'),
      after: e.bullets.map((b) => `• ${b}`).join('\n'),
      points: gain({ experience: [e] }),
    });
  }
  return changes;
}

function isFatal(err) {
  const status = err && err.status;
  return status === 401 || status === 403;
}

/**
 * @param {object} deps
 * @param {object} deps.client           OpenAI client
 * @param {(jd:string)=>Promise<string[]|null>} deps.getKeywords  cached keyword list
 * @param {string} [deps.primaryModel]
 * @param {string} [deps.fallbackModel]
 */
async function tailorResume({ client, getKeywords, primaryModel, fallbackModel }, resume, jobDescription) {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  const jd = String(jobDescription || '');
  resume = resume && typeof resume === 'object' ? resume : {};

  let keywords = null;
  try {
    keywords = await getKeywords(jd);
  } catch {
    keywords = null; // the engine falls back to its built-in extractor
  }
  const before = scoreOf(resume, jd, keywords);
  const { system, user } = buildPrompt(resume, jd, before);

  const primary = primaryModel || MODELS.TAILOR;
  const fallback = fallbackModel || MODELS.DEFAULT;

  const call = (model, timeout) =>
    client.chat.completions.create(
      {
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_completion_tokens: 6000,
        temperature: 0.3,
      },
      { timeout, maxRetries: 0 }
    );

  let response;
  let modelUsed = primary;
  const canFallBack = fallback && fallback !== primary;
  try {
    const budget = TOTAL_BUDGET_MS - elapsed();
    const primaryTimeout = canFallBack
      ? Math.min(PRIMARY_MAX_MS, budget - MIN_FALLBACK_MS)
      : budget;
    response = await call(primary, Math.max(primaryTimeout, MIN_FALLBACK_MS));
  } catch (err) {
    const left = TOTAL_BUDGET_MS - elapsed();
    if (!canFallBack || isFatal(err) || left < MIN_FALLBACK_MS) throw err;
    modelUsed = fallback;
    response = await call(fallback, left);
  }

  const content = response?.choices?.[0]?.message?.content || '';
  let raw = null;
  try {
    const m = content.match(/\{[\s\S]*\}/);
    raw = m ? JSON.parse(m[0]) : null;
  } catch {
    raw = null;
  }
  if (!raw) throw new Error('Failed to parse AI response');

  const edits = sanitize(raw, resume);
  const tailored = applyEdits(resume, edits);
  const after = scoreOf(tailored, jd, keywords);
  const changes = buildChanges(resume, edits, jd, keywords, before.overall_score);

  const beforeFound = new Set(before.keyword_match.found);
  const notAddedReasons = new Map(edits.notAdded.map((n) => [n.keyword.toLowerCase(), n.reason]));
  const keywordTotal = before.keyword_match.found.length + before.keyword_match.missing.length;

  return {
    score: after.overall_score,
    score_before: before.overall_score,
    breakdown_before: pickParts(before),
    breakdown_after: pickParts(after),
    keywords_added: after.keyword_match.found.filter((k) => !beforeFound.has(k)),
    still_missing: after.keyword_match.missing.map((k) => ({
      keyword: k,
      reason: notAddedReasons.get(k.toLowerCase()) || '',
    })),
    // Roughly what one more matched keyword adds to the overall score.
    points_per_keyword: keywordTotal && after.weights.keywords
      ? Math.round((100 * after.weights.keywords / keywordTotal) * 10) / 10
      : 0,
    tailored_summary: edits.summary || str(resume.summary),
    tailored_skills: tailored.skills ? skillList(tailored.skills) : skillList(resume.skills),
    tailored_experience: edits.experience.map((e) => ({ index: e.index, description: e.bullets })),
    changes,
    model: modelUsed,
  };
}

function pickParts(b) {
  const c = b.components;
  return {
    keywords: c.keywords.applicable ? c.keywords.score : null,
    formatting: c.formatting.score,
    content: c.content.score,
    completeness: c.completeness.score,
  };
}

module.exports = {
  tailorResume,
  _internal: { buildPrompt, sanitize, applyEdits, buildChanges, bulletNotes, scoreOf },
};
