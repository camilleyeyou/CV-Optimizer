/**
 * Every template in the registry must download, as PDF and as Word, from the
 * resume shapes the app really stores - not only from the tidy sample.
 *
 * Before this test: the server's own allow-list refused the five newest
 * templates, and a description saved as one string, skills saved as a
 * comma-separated string, or a phone number saved as a number crashed the
 * download for every template.
 */
const { validationResult } = require('express-validator');
const { validatePDF } = require('../src/middleware/validate');
const { listTemplates } = require('../src/templateRegistry');
const { normalizeResume } = require('../src/services/resumeNormalizer');
const pdfService = require('../src/services/pdfService');
const docxService = require('../src/services/docxService');

const TEMPLATE_IDS = listTemplates().map((t) => t.id);

async function runValidators(bodyData) {
  const req = { body: bodyData };
  // The last entry sends the 400; run only the checks and read the result.
  for (const check of validatePDF.slice(0, -1)) {
    // eslint-disable-next-line no-await-in-loop
    await check.run(req);
  }
  return validationResult(req);
}

const MESSY = {
  personal_info: { first_name: 'Ana', last_name: 'Diaz', phone: 5551234, job_title: 'Nurse' },
  summary: 'Caring nurse.',
  work_experience: [
    { position: 'RN', company: 'Clinic', start_date: '2020-01', description: '• Line one\n- Line two' },
    {},
  ],
  education: [{ degree: 'BSc', gpa: 3.8, start_date: 2018, end_date: 2022 }],
  skills: 'Python, SQL; Excel',
  languages: ['English (Native)', 'French - Fluent'],
  certifications: ['BLS'],
  projects: [{ name: 'Triage app', technologies: ['React', 'Node'] }],
};

describe('template downloads', () => {
  it.each(TEMPLATE_IDS)('server accepts the %s template', async (id) => {
    const result = await runValidators({ resumeData: {}, template: id });
    expect(result.isEmpty()).toBe(true);
  });

  it('still refuses an unknown template', async () => {
    const result = await runValidators({ resumeData: {}, template: 'hackerz' });
    expect(result.isEmpty()).toBe(false);
  });

  it.each(TEMPLATE_IDS)('%s downloads from messy data as PDF and Word', async (id) => {
    const pdf = await pdfService.generatePDF(MESSY, id);
    expect(pdf.slice(0, 4).toString()).toBe('%PDF');
    const docx = await docxService.generate(MESSY, id);
    expect(docx.slice(0, 2).toString()).toBe('PK');
  }, 30000);
});

describe('normalizeResume', () => {
  const r = normalizeResume(MESSY);

  it('splits a string description into bullets without their markers', () => {
    expect(r.work_experience[0].description).toEqual(['Line one', 'Line two']);
  });

  it('drops empty entries', () => {
    expect(r.work_experience).toHaveLength(1);
  });

  it('turns skills, languages and certifications saved as strings into lists', () => {
    expect(r.skills).toEqual(['Python', 'SQL', 'Excel']);
    expect(r.languages).toEqual([
      { name: 'English', proficiency: 'Native' },
      { name: 'French', proficiency: 'Fluent' },
    ]);
    expect(r.certifications[0].name).toBe('BLS');
  });

  it('turns numbers into text', () => {
    expect(r.personal_info.phone).toBe('5551234');
    expect(r.education[0].gpa).toBe('3.8');
    expect(r.projects[0].technologies).toBe('React, Node');
  });

  it('survives null and missing input', () => {
    expect(() => normalizeResume(null)).not.toThrow();
    expect(normalizeResume(undefined).skills).toEqual([]);
  });
});

describe('preview and download read the same data', () => {
  it('the client copy of normalizeResume matches the server one', () => {
    const fs = require('fs');
    const path = require('path');
    const read = (p) => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');
    const body = (src) => src
      .replace(/^(\/\/ Client copy[^\n]*\n\/\/[^\n]*\n\/\/[^\n]*\n\n)/, '')
      .replace(/^export \{ normalizeResume \};$/m, 'module.exports = { normalizeResume };');
    expect(body(read('client/src/config/normalizeResume.js')))
      .toBe(read('server/src/services/resumeNormalizer.js'));
  });
});

describe('text comes out as typed', () => {
  it('strips Markdown bold, HTML entities and emoji the PDF cannot draw', () => {
    const r = normalizeResume({
      summary: '**Led** a team &amp; shipped it 🚀',
      skills: ['C++ & C#', '__Go__', 'React 👍🏽'],
      work_experience: [{ description: '**Cut** costs\n• Built &lt;API&gt;' }],
    });
    expect(r.summary).toBe('Led a team & shipped it');
    expect(r.skills).toEqual(['C++ & C#', 'Go', 'React']);
    expect(r.work_experience[0].description).toEqual(['Cut costs', 'Built <API>']);
  });

  it('draws arrows, ticks and stars with a symbol face instead of an empty box', () => {
    const { _internal } = require('../src/services/fontService');
    expect(_internal.scriptOfCodePoint('→'.codePointAt(0))).toBe('math');
    expect(_internal.scriptOfCodePoint('✓'.codePointAt(0))).toBe('symbols');
    expect(_internal.scriptOfCodePoint('★'.codePointAt(0))).toBe('symbols');
    expect(_internal.scriptOfCodePoint('é'.codePointAt(0))).toBe('latin');
  });
});

describe('sidebar templates', () => {
  const longSidebar = {
    personal_info: { first_name: 'Ana', last_name: 'Diaz', email: 'ana@example.com' },
    summary: 'Engineer.',
    skills: Array.from({ length: 70 }, (_, i) => `Skill number ${i + 1}`),
    languages: [{ name: 'French', proficiency: 'Native' }, { name: 'English', proficiency: 'Fluent' }],
  };

  it('moves the same overflowing items to the main column in the PDF and Word', async () => {
    const spill = pdfService.sidebarSpill(longSidebar, 'sidebar');
    expect(spill.skills.length).toBeGreaterThan(0);
    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(await docxService.generate(longSidebar, 'sidebar'));
    const xml = await zip.file('word/document.xml').async('string');
    expect(xml).toContain('ADDITIONAL SKILLS');
    const firstMoved = spill.skills[0];
    // The first moved skill is no longer in the sidebar: it first appears
    // after the main column's "Additional Skills" heading.
    expect(xml.indexOf(firstMoved)).toBeGreaterThan(xml.indexOf('ADDITIONAL SKILLS'));
  });

  it('moves nothing when the sidebar fits', () => {
    expect(pdfService.sidebarSpill({ ...longSidebar, skills: ['SQL'] }, 'sidebar')).toEqual({});
    expect(pdfService.sidebarSpill(longSidebar, 'modern')).toEqual({});
  });
});
