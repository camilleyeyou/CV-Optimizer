/**
 * Turn a builder resume (the JSON the editor keeps) into the plain text an ATS
 * would read from the downloaded file. The score is worked out from this
 * text, so it has to hold everything the downloaded resume shows: contact
 * details, dates, projects, certifications and languages as well as the
 * summary, jobs, education and skills. Leaving the contact line and the dates
 * out cost every builder resume up to 35 of the 100 formatting points.
 */

const clean = (v) => String(v == null ? '' : v).trim();

function dateRange(start, end, current) {
  const s = clean(start);
  const e = current ? 'Present' : clean(end);
  if (s && e) return `${s} - ${e}`;
  return s || e;
}

function skillList(skills) {
  if (Array.isArray(skills)) {
    return skills
      .map((s) => (typeof s === 'string' ? s : s && (s.name || s.skill)))
      .map(clean)
      .filter(Boolean);
  }
  if (skills && typeof skills === 'object') {
    return Object.values(skills).flat().map(clean).filter(Boolean);
  }
  return [];
}

function resumeDataToText(data = {}) {
  const parts = [];
  const p = data.personal_info || {};

  const name = `${clean(p.first_name)} ${clean(p.last_name)}`.trim();
  if (name) parts.push(name);
  if (clean(p.job_title)) parts.push(clean(p.job_title));
  const contact = [p.email, p.phone, p.location, p.linkedin, p.website].map(clean).filter(Boolean);
  if (contact.length) parts.push(contact.join(' | '));

  if (clean(data.summary)) parts.push(`Summary: ${clean(data.summary)}`);

  const work = data.work_experience || data.workExperience || [];
  if (Array.isArray(work) && work.length) {
    parts.push('Experience:');
    for (const exp of work) {
      const head = [`${clean(exp.position)} at ${clean(exp.company)}`];
      const when = dateRange(exp.start_date, exp.end_date, exp.current);
      if (when) head.push(when);
      if (clean(exp.location)) head.push(clean(exp.location));
      parts.push(head.join(', '));
      const desc = Array.isArray(exp.description) ? exp.description : [];
      desc.map(clean).filter(Boolean).forEach((d) => parts.push(`- ${d}`));
    }
  }

  if (Array.isArray(data.education) && data.education.length) {
    parts.push('Education:');
    for (const edu of data.education) {
      const line = [`${clean(edu.degree)} ${clean(edu.field_of_study)}`.trim(), clean(edu.institution)]
        .filter(Boolean)
        .join(' - ');
      const when = dateRange(edu.start_date, edu.end_date || edu.graduation_date, false);
      parts.push([line, when].filter(Boolean).join(', '));
    }
  }

  const skills = skillList(data.skills);
  if (skills.length) parts.push(`Skills: ${skills.join(', ')}`);

  if (Array.isArray(data.projects) && data.projects.length) {
    parts.push('Projects:');
    for (const pr of data.projects) {
      const line = [clean(pr.name), clean(pr.description), clean(pr.technologies)].filter(Boolean).join(' - ');
      if (line) parts.push(`- ${line}`);
    }
  }

  if (Array.isArray(data.certifications) && data.certifications.length) {
    parts.push('Certifications:');
    for (const c of data.certifications) {
      const line = [clean(c.name), clean(c.issuer), clean(c.date)].filter(Boolean).join(', ');
      if (line) parts.push(`- ${line}`);
    }
  }

  if (Array.isArray(data.languages) && data.languages.length) {
    const langs = data.languages
      .map((l) => {
        if (typeof l === 'string') return clean(l);
        const n = clean(l && l.name);
        const lvl = clean(l && l.proficiency);
        return n && lvl ? `${n} (${lvl})` : n;
      })
      .filter(Boolean);
    if (langs.length) parts.push(`Languages: ${langs.join(', ')}`);
  }

  return parts.join('\n');
}

module.exports = { resumeDataToText, skillList };
