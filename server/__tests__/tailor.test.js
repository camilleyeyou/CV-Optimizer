const { tailorResume, _internal } = require('../src/services/tailorService');
const { resumeDataToText } = require('../src/services/resumeText');

const resume = {
  personal_info: { first_name: 'Ada', last_name: 'Lee', email: 'ada@example.com', phone: '+1 555 123 4567', job_title: 'Software Engineer' },
  summary: 'I am a developer who likes building web apps.',
  work_experience: [
    {
      position: 'Developer', company: 'Acme', start_date: '2021-01', end_date: '', current: true,
      description: ['Responsible for the React front end', 'Worked on Node.js APIs used by 5000 users'],
    },
    {
      position: 'Intern', company: 'Beta', start_date: '2019-06', end_date: '2020-08',
      description: ['Helped the team with testing'],
    },
  ],
  education: [{ degree: 'BSc', field_of_study: 'Computer Science', institution: 'State U', start_date: '2015', end_date: '2019' }],
  skills: ['JavaScript', 'React', 'Node.js', 'SQL', 'Git'],
};

const jd = 'We need a software engineer with React, Node.js, TypeScript, PostgreSQL and Kubernetes experience to build REST APIs.';
const keywords = ['react', 'node.js', 'typescript', 'postgresql', 'kubernetes', 'rest apis'];

const modelAnswer = {
  summary: 'Software engineer who builds React front ends and Node.js REST APIs used by 5000 users.',
  skills_to_add: ['REST APIs', 'React'],
  experience: [
    { index: 0, bullets: ['Built the React front end', 'Developed Node.js REST APIs used by 5000 users'] },
    { index: 1, bullets: [] },
  ],
  not_added: [{ keyword: 'kubernetes', reason: 'No container work in the resume' }],
};

function fakeClient(handler) {
  const calls = [];
  return {
    calls,
    chat: { completions: { create: async (body, opts) => { calls.push({ model: body.model, opts, body }); return handler(body, opts, calls.length); } } },
  };
}
const answer = (obj) => ({ choices: [{ message: { content: JSON.stringify(obj) } }] });

describe('resume text for scoring', () => {
  test('includes contact details and dates so formatting is scored fairly', () => {
    const t = resumeDataToText(resume);
    expect(t).toContain('ada@example.com');
    expect(t).toContain('+1 555 123 4567');
    expect(t).toContain('2021-01 - Present');
    expect(t).toContain('2015 - 2019');
  });
});

describe('tailorResume', () => {
  test('scores with the real engine before and after, and the model sees the missing keywords', async () => {
    const client = fakeClient(() => answer(modelAnswer));
    const r = await tailorResume({ client, getKeywords: async () => keywords, primaryModel: 'big', fallbackModel: 'small' }, resume, jd);

    const prompt = client.calls[0].body.messages[1].content;
    expect(prompt).toMatch(/MISSING from the resume: .*typescript/);
    expect(prompt).toMatch(/job 0, bullet 0: .*responsible for/);
    expect(client.calls[0].model).toBe('big');

    expect(r.score_before).toBeLessThan(r.score);
    expect(r.keywords_added).toEqual(expect.arrayContaining(['rest apis']));
    expect(r.still_missing.find((m) => m.keyword === 'kubernetes').reason).toMatch(/container/);
    // React is already a skill, so it is not added twice.
    expect(r.tailored_skills.filter((s) => s.toLowerCase() === 'react')).toHaveLength(1);
    // The empty rewrite for job 1 is dropped rather than wiping its bullets.
    expect(r.tailored_experience.map((e) => e.index)).toEqual([0]);
    const exp = r.changes.find((c) => c.section === 'experience');
    expect(exp.index).toBe(0);
    expect(typeof exp.points).toBe('number');
    expect(r.model).toBe('big');
  });

  test('drops a rewrite that loses bullets', () => {
    const edits = _internal.sanitize({ experience: [{ index: 0, bullets: ['Only one left'] }] }, resume);
    expect(edits.experience).toHaveLength(0);
  });

  test('falls back to the faster model when the stronger one fails', async () => {
    const client = fakeClient((body) => {
      if (body.model === 'big') { const e = new Error('timeout'); throw e; }
      return answer(modelAnswer);
    });
    const r = await tailorResume({ client, getKeywords: async () => keywords, primaryModel: 'big', fallbackModel: 'small' }, resume, jd);
    expect(client.calls.map((c) => c.model)).toEqual(['big', 'small']);
    expect(r.model).toBe('small');
    expect(client.calls[0].opts.timeout).toBeLessThanOrEqual(38000);
  });

  test('does not retry on a bad API key', async () => {
    const client = fakeClient(() => { const e = new Error('bad key'); e.status = 401; throw e; });
    await expect(tailorResume({ client, getKeywords: async () => keywords, primaryModel: 'big', fallbackModel: 'small' }, resume, jd)).rejects.toThrow('bad key');
    expect(client.calls).toHaveLength(1);
  });

  test('still works when the keyword lookup fails', async () => {
    const client = fakeClient(() => answer(modelAnswer));
    const r = await tailorResume({ client, getKeywords: async () => { throw new Error('db down'); }, primaryModel: 'big', fallbackModel: 'small' }, resume, jd);
    expect(typeof r.score).toBe('number');
  });
});
