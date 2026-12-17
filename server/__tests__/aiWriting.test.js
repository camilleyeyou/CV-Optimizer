const openaiService = require('../src/services/openaiService');
const { cleanKeywords } = require('../src/services/atsService');

const reply = (content) => ({ choices: [{ message: { content }, finish_reason: 'stop' }] });

describe('years of experience', () => {
  test('reads the snake_case shape the builder sends', () => {
    const now = new Date();
    const start = `${now.getFullYear() - 5}-01`;
    expect(openaiService._calculateYears({ work_experience: [{ start_date: start, current: true }] })).toBe(
      now.getMonth() === 0 ? 4 : 5
    );
  });

  test('still reads the older camelCase shape', () => {
    expect(openaiService._calculateYears({ workExperience: [{ startDate: '2018-03-01', endDate: '2022-03-01' }] })).toBe(4);
  });

  test('returns null instead of claiming 1 year when no dates are known', () => {
    expect(openaiService._calculateYears({ work_experience: [{ position: 'Dev' }] })).toBeNull();
    expect(openaiService._calculateYears({})).toBeNull();
  });
});

describe('AI Write summary', () => {
  afterEach(() => jest.restoreAllMocks());

  test('sends the real experience and fits the 500-character field', async () => {
    const create = jest
      .spyOn(openaiService.client.chat.completions, 'create')
      .mockResolvedValue(reply(`"${'Built reliable payment APIs in Node.js for a fintech team. '.repeat(12)}"`));
    const resume = {
      summary: 'Engineer who ships.',
      skills: ['AWS'],
      work_experience: [{ position: 'Engineer', company: 'Acme', start_date: '2019-01', current: true, description: ['Built payment APIs in Node.js'] }],
    };
    const out = await openaiService.generateSummary(resume, 'Senior Engineer');
    const prompt = create.mock.calls[0][0].messages[1].content;
    expect(prompt).toContain('Built payment APIs in Node.js');
    expect(prompt).toContain('Engineer who ships.');
    expect(prompt).not.toMatch(/\b1\+? years/);
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out.startsWith('"')).toBe(false);
  });
});

describe('AI Enhance bullets', () => {
  afterEach(() => jest.restoreAllMocks());

  test('keeps the user bullet count and forbids invented numbers', async () => {
    const create = jest
      .spyOn(openaiService.client.chat.completions, 'create')
      .mockResolvedValue(reply('{"bullets":["Built APIs","Led migration","Extra one","Another"]}'));
    const out = await openaiService.enhanceExperience({ position: 'Dev', company: 'Acme', description: ['built apis', 'led migration'] });
    expect(out).toEqual(['Built APIs', 'Led migration']);
    const prompt = create.mock.calls[0][0].messages[1].content;
    expect(prompt).toContain('exactly 2 bullets');
    expect(prompt).toMatch(/Do not add any number/);
  });
});

describe('keyword clean-up', () => {
  test('drops job titles and years, keeps the skill', () => {
    expect(cleanKeywords(['senior full stack engineer', '5+ years typescript', 'PostgreSQL', '3+ years of experience with React']))
      .toEqual(['typescript', 'postgresql', 'react']);
  });
});
