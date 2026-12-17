// Client copy of server/src/services/resumeNormalizer.js - keep the two identical.
// server/__tests__/templateDownloads.test.js fails if they drift apart.
// The preview runs it so what you see on screen is what the download prints.

// Coerce a saved resume into the exact shape the PDF and DOCX renderers expect.
//
// Real résumé rows do not always match the builder's shape. Bullets come back
// as one newline-separated string (pasted text, older AI output), skills as
// objects or a comma list, languages and certifications as bare strings, and
// phone numbers, GPAs and years as numbers. The live preview already tolerated
// most of this, so a résumé looked right on screen and then either failed to
// download ("filter is not a function", "replace is not a function") or came
// out with "[object Object]", empty language lines and missing bullets.
//
// Every renderer calls normalizeResume() first, so they all see one shape:
//   personal_info  object of strings
//   summary        string
//   work_experience[{ position, company, location, start_date, end_date, current, description: string[] }]
//   education      [{ degree, field_of_study, institution, start_date, end_date, gpa }]
//   skills         string[]
//   projects       [{ name, description, technologies, url }]
//   certifications [{ name, issuer, date }]
//   languages      [{ name, proficiency }]
// It never throws and never mutates its input.

// Text pasted from the web or returned by the AI sometimes carries markup that
// the browser hides but a PDF prints literally: HTML entities ("&amp;"),
// Markdown bold ("**Led** a team") and emoji, which no resume font has a glyph
// for (they came out as empty boxes in the PDF). Clean it once, here, so the
// preview, the PDF and the Word file all show the same words.
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
};
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}]/gu;
function clean(text) {
  let out = text
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m, k) => ENTITIES[k])
    .replace(/\*\*(\S(?:[^*]*\S)?)\*\*/g, '$1')
    .replace(/__(\S(?:[^_]*\S)?)__/g, '$1');
  if (EMOJI.test(out)) out = out.replace(EMOJI, '').replace(/[ \t]{2,}/g, ' ');
  EMOJI.lastIndex = 0;
  return out;
}

const str = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return clean(v).trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
};

const list = (v) => {
  if (Array.isArray(v)) return v;
  if (v == null || v === '') return [];
  return [v];
};

// "• Did a thing" / "- Did a thing" / "1. Did a thing" -> "Did a thing"
const stripMarker = (s) => s.replace(/^\s*(?:[•\-–—*▪●◦]|\d+[.)])\s+/, '').trim();

const splitLines = (s) => clean(s).split(/\r?\n/).map(stripMarker).filter(Boolean);

/** Bullets as an array of non-empty strings. */
function bullets(v) {
  if (typeof v === 'string') return splitLines(v);
  return list(v).flatMap((b) => {
    if (typeof b === 'string') return splitLines(b);
    if (b && typeof b === 'object') return splitLines(str(b.text || b.description || b.content));
    const s = str(b);
    return s ? [s] : [];
  });
}

/** Text from a value that may be a string or an object with a likely key. */
const textOf = (v, keys) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of keys) {
      const s = str(v[k]);
      if (s) return s;
    }
    return '';
  }
  return str(v);
};

function skills(v) {
  const raw = typeof v === 'string' ? v.split(/[,\n;]/) : list(v);
  const out = [];
  raw.forEach((s) => {
    // A skill item can itself hold a comma list ("Python, SQL").
    const text = textOf(s, ['name', 'skill', 'label', 'title', 'value']);
    text.split(/\n/).forEach((t) => {
      const clean = stripMarker(t);
      if (clean) out.push(clean);
    });
  });
  return out;
}

// "English (Native)" or "English - Native" from a bare string.
function language(v) {
  if (typeof v === 'string' || typeof v === 'number') {
    const s = str(v);
    const m = s.match(/^(.*?)\s*\((.+)\)\s*$/) || s.match(/^(.*?)\s+[-–—:]\s+(.+)$/);
    return m ? { name: m[1].trim(), proficiency: m[2].trim() } : { name: s, proficiency: '' };
  }
  if (v && typeof v === 'object') {
    return {
      name: textOf(v, ['name', 'language', 'label', 'title']),
      proficiency: textOf(v, ['proficiency', 'level', 'fluency']),
    };
  }
  return { name: '', proficiency: '' };
}

function certification(v) {
  if (v && typeof v === 'object') {
    return {
      name: textOf(v, ['name', 'title', 'certification']),
      issuer: textOf(v, ['issuer', 'organization', 'authority', 'provider']),
      date: textOf(v, ['date', 'issued', 'year']),
    };
  }
  return { name: str(v), issuer: '', date: '' };
}

function experience(v) {
  if (!v || typeof v !== 'object') return null;
  return {
    position: textOf(v, ['position', 'title', 'role', 'job_title']),
    company: textOf(v, ['company', 'employer', 'organization']),
    location: str(v.location),
    start_date: str(v.start_date),
    end_date: str(v.end_date),
    current: v.current === true || v.current === 'true',
    description: bullets(v.description ?? v.bullets ?? v.achievements),
  };
}

function education(v) {
  if (typeof v === 'string') {
    const s = str(v);
    return s ? { degree: s, field_of_study: '', institution: '', start_date: '', end_date: '', gpa: '' } : null;
  }
  if (!v || typeof v !== 'object') return null;
  return {
    degree: textOf(v, ['degree', 'title']),
    field_of_study: textOf(v, ['field_of_study', 'field', 'major']),
    institution: textOf(v, ['institution', 'school', 'university']),
    start_date: str(v.start_date),
    end_date: str(v.end_date ?? v.graduation_date),
    gpa: str(v.gpa),
  };
}

function project(v) {
  if (typeof v === 'string') {
    const s = str(v);
    return s ? { name: s, description: '', technologies: '', url: '' } : null;
  }
  if (!v || typeof v !== 'object') return null;
  const tech = Array.isArray(v.technologies)
    ? v.technologies.map(str).filter(Boolean).join(', ')
    : str(v.technologies);
  const desc = Array.isArray(v.description) ? bullets(v.description).join(' ') : str(v.description);
  return {
    name: textOf(v, ['name', 'title']),
    description: desc,
    technologies: tech,
    url: textOf(v, ['url', 'link']),
  };
}

const notEmpty = (o) => o && Object.values(o).some((x) => (Array.isArray(x) ? x.length : x));

function normalizeResume(input) {
  const r = input && typeof input === 'object' ? input : {};
  const p = r.personal_info && typeof r.personal_info === 'object' ? r.personal_info : {};
  const personal = {};
  ['first_name', 'last_name', 'job_title', 'email', 'phone', 'location', 'linkedin', 'website']
    .forEach((k) => { personal[k] = str(p[k]); });

  return {
    ...r,
    personal_info: personal,
    summary: typeof r.summary === 'string' ? clean(r.summary).trim() : bullets(r.summary).join(' '),
    work_experience: list(r.work_experience).map(experience).filter(notEmpty),
    education: list(r.education).map(education).filter(notEmpty),
    skills: skills(r.skills),
    projects: list(r.projects).map(project).filter(notEmpty),
    certifications: list(r.certifications).map(certification).filter((c) => c.name || c.issuer),
    languages: list(r.languages).map(language).filter((l) => l.name),
  };
}

export { normalizeResume };
