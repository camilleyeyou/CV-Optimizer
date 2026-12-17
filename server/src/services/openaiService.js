const OpenAI = require('openai');
const MODELS = require('../config/models');
const tailorService = require('./tailorService');
const atsService = require('./atsService');

// Calls that return a whole resume (or most of one) can take 20-50s on a long
// resume. Give them one attempt that fits Vercel's 60s function limit; a
// retry after a timeout would only be killed mid-way.
const LONG_CALL = { timeout: 55000, maxRetries: 0 };

class OpenAIService {
  constructor() {
    this.client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY || '',
      timeout: 25000,
      maxRetries: 1, // worst case ~50s, inside Vercel's 60s function limit
    });
    this.model = MODELS.DEFAULT;
    this.premiumModel = MODELS.PREMIUM;
  }

  _safeJsonParse(content, fallback) {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      return fallback;
    }
  }

  _safeJsonArrayParse(content) {
    const jsonMatch = content.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return null;
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      return null;
    }
  }

  _getResponse(response) {
    const choice = response.choices?.[0];
    // A reply cut off at max_completion_tokens is unparseable JSON. Say so,
    // with the token counts, instead of a vague "failed to parse" later.
    // (Reasoning models spend part of the budget on hidden reasoning tokens.)
    if (choice?.finish_reason === 'length') {
      const u = response.usage || {};
      const reasoning = u.completion_tokens_details?.reasoning_tokens;
      throw new Error(
        `AI response cut off at token limit (model ${response.model}, completion ${u.completion_tokens}` +
          `${reasoning != null ? `, reasoning ${reasoning}` : ''})`
      );
    }
    if (!choice?.message?.content) {
      throw new Error(`Empty response from AI (finish_reason ${choice?.finish_reason})`);
    }
    return choice.message.content.trim();
  }

  async generateSummary(resumeData, jobTitle) {
    const facts = this._resumeFacts(resumeData);
    const position = jobTitle || facts.position || 'professional';
    const years = this._calculateYears(resumeData);

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content:
            'You are an expert resume writer. You write short, specific professional summaries using only the facts you are given. ' +
            'You never invent numbers, employers, tools, team sizes or results.',
        },
        {
          role: 'user',
          content:
            `Write a professional summary for this person, targeting the role: ${position}.\n\n` +
            (years ? `Years of experience: ${years}\n` : '') +
            (facts.summary ? `Their current summary (keep what is true and specific, improve the wording):\n${facts.summary}\n\n` : '') +
            (facts.experience ? `Their experience:\n${facts.experience}\n\n` : '') +
            (facts.skills ? `Skills: ${facts.skills}\n\n` : '') +
            'Rules:\n' +
            '- 2 to 3 sentences, under 420 characters in total\n' +
            '- Third person without pronouns, no "I"\n' +
            '- Lead with the strongest real qualification\n' +
            '- Use only facts stated above; you may reuse numbers that appear above, never add new ones\n' +
            (years ? '' : '- Do not state a number of years of experience\n') +
            '- Return only the summary text',
        },
      ],
      max_completion_tokens: 220,
      temperature: 0.5,
    });

    return this._fitLength(this._getResponse(response).replace(/^["\s]+|["\s]+$/g, ''), 500);
  }

  async enhanceExperience(experience) {
    const current = (Array.isArray(experience?.description)
      ? experience.description
      : String(experience?.description || '').split('\n'))
      .map((b) => String(b || '').replace(/^[-•*\s]+/, '').trim())
      .filter(Boolean);
    // Keep the user's own bullet count. With nothing written yet, draft 3
    // short duty-style bullets the user can then make specific.
    const count = current.length ? Math.min(current.length, 8) : 3;

    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are an expert resume writer. You rewrite bullet points so they are clear and lead with impact, ' +
            'using only the facts the person gave. You never invent numbers, percentages, money, team sizes, tools, ' +
            'clients or results. Respond with JSON {"bullets": [...]}.',
        },
        {
          role: 'user',
          content:
            `Role: ${experience?.position || 'Role'} at ${experience?.company || 'Company'}\n\n` +
            (current.length ? `Current bullets:\n${current.map((b) => `- ${b}`).join('\n')}` : 'No bullets written yet.') +
            '\n\nRules:\n' +
            `- Return exactly ${count} bullets${current.length ? ', one rewrite per current bullet, in the same order' : ''}\n` +
            '- Start each with a strong action verb\n' +
            '- Keep every number, tool and fact that is already there\n' +
            '- Do not add any number, percentage, amount, team size, tool or outcome that is not in the current bullets\n' +
            '- Under 25 words each',
        },
      ],
      max_completion_tokens: 600,
      temperature: 0.4,
    });

    const content = this._getResponse(response);
    const parsed = this._safeJsonParse(content, null);
    let bullets = Array.isArray(parsed?.bullets) ? parsed.bullets : this._safeJsonArrayParse(content);
    if (!Array.isArray(bullets)) {
      bullets = content
        .split('\n')
        .map((line) => line.replace(/^[-•\d.]\s*/, '').trim())
        .filter(Boolean);
    }
    bullets = bullets.map((b) => String(b || '').trim()).filter(Boolean).slice(0, count);
    return bullets.length ? bullets : current;
  }

  async generateCoverLetter(resume, jobDescription) {
    const pi = resume.personal_info || resume.personalInfo || {};
    const name = `${pi.first_name || pi.firstName || ''} ${pi.last_name || pi.lastName || ''}`.trim();
    const we = resume.work_experience || resume.workExperience || [];
    const position = we[0]?.position || pi.job_title || '';
    const skills = Array.isArray(resume.skills)
      ? resume.skills.join(', ')
      : Object.values(resume.skills || {}).flat().join(', ');

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: 'system',
          content:
            'You are an expert cover letter writer. Write professional, personalized cover letters that connect the candidate\'s experience to the job requirements.',
        },
        {
          role: 'user',
          content: `Write a cover letter.\n\nCandidate: ${name}\nCurrent role: ${position}\nSkills: ${skills}\n${this._calculateYears(resume) ? `Experience: ${this._calculateYears(resume)} years\n` : ''}${this._resumeFacts(resume).experience ? `Work history:\n${this._resumeFacts(resume).experience}\n` : ''}\nJob Description:\n${jobDescription}\n\nRules:\n- Use only facts from the candidate details above; never invent numbers, employers or results\n- 3 paragraphs max\n- Under 250 words\n- Reference specific requirements from the job description\n- Highlight matching skills and experience\n- Professional but warm tone\n- Do not include addresses or date headers`,
        },
      ],
      max_completion_tokens: 500,
      temperature: 0.7,
    });

    return this._getResponse(response);
  }

  async suggestSkills(resume, jobDescription) {
    const facts = this._resumeFacts(resume);
    const have = new Set(facts.skillList.map((k) => k.toLowerCase()));

    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a career advisor. You suggest skills for a resume. First pick skills the person\'s own resume text ' +
            'shows they use but has not listed; then add skills the target role usually expects. Always respond with valid JSON.',
        },
        {
          role: 'user',
          content:
            `Target: ${jobDescription}\n\n` +
            (facts.summary ? `Summary:\n${facts.summary}\n\n` : '') +
            (facts.experience ? `Experience:\n${facts.experience}\n\n` : '') +
            `Skills already listed: ${facts.skills || 'none'}\n\n` +
            'Return JSON: {"technical": ["skill1", "skill2"], "soft": ["skill1", "skill2"]}\n' +
            '- Only skills NOT already listed\n' +
            '- Put skills named in the summary or experience first\n' +
            '- Max 6 technical, 3 soft\n' +
            '- Be specific and use the usual spelling (e.g. "React", "PostgreSQL", not "frontend")',
        },
      ],
      max_completion_tokens: 300,
      temperature: 0.3,
    });

    const content = this._getResponse(response);
    const parsed = this._safeJsonParse(content, { technical: [], soft: [] });
    const clean = (list) => {
      const out = [];
      (Array.isArray(list) ? list : []).forEach((k) => {
        const v = String(k || '').trim();
        if (v && !have.has(v.toLowerCase())) {
          have.add(v.toLowerCase());
          out.push(v);
        }
      });
      return out;
    };
    return { technical: clean(parsed.technical), soft: clean(parsed.soft) };
  }

  // Tailoring lives in tailorService: it scores first with the real engine,
  // tells the model exactly which keywords and bullets lose points, then
  // re-scores the result. Kept here so the controller's call is unchanged.
  async tailorResume(resume, jobDescription) {
    return tailorService.tailorResume(
      {
        client: this.client,
        getKeywords: (jd) => atsService.extractKeywordsLLM(jd),
        primaryModel: MODELS.TAILOR,
        fallbackModel: this.model,
      },
      resume,
      jobDescription
    );
  }

  async generateQuestions(jobDescription) {
    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are a career coach helping someone build a resume tailored to a specific job. Based on the job description, generate smart questions to gather the information needed to build a perfect resume. Always respond with valid JSON.',
        },
        {
          role: 'user',
          content: `Based on this job description, generate questions to ask the candidate so we can build a tailored resume.

Job Description:
${jobDescription}

Return JSON:
{
  "job_title": "extracted job title",
  "company": "extracted company name or empty string",
  "questions": [
    {"id": "personal", "question": "What is your full name, email, phone number, and location?", "type": "text", "placeholder": "John Doe, john@email.com, +1-555-0000, New York, NY"},
    {"id": "experience", "question": "relevant question about their work experience for this role", "type": "textarea", "placeholder": "example answer"},
    {"id": "skills", "question": "relevant question about technical and soft skills", "type": "textarea", "placeholder": "example answer"},
    {"id": "education", "question": "relevant question about education", "type": "text", "placeholder": "example answer"},
    {"id": "achievements", "question": "relevant question about key achievements", "type": "textarea", "placeholder": "example answer"},
    {"id": "projects", "question": "relevant question about relevant projects", "type": "textarea", "placeholder": "example answer"}
  ]
}

Rules:
- Always include the personal info question first
- Make questions specific to the job requirements
- 6-8 questions total
- Each question should help extract info for a specific resume section
- Placeholders should show example answers relevant to the job`,
        },
      ],
      // Needs headroom: 6-8 questions with placeholders is a large JSON object.
      // Too small a budget truncates the response into invalid JSON (a 500 in
      // production where the model is more verbose than a terse local one).
      max_completion_tokens: 4000,
      temperature: 0.5,
    }, LONG_CALL);

    const content = this._getResponse(response);
    const parsed = this._safeJsonParse(content, null);
    if (!parsed) throw new Error('Failed to parse questions');
    return parsed;
  }

  async generateResumeFromAnswers(jobDescription, answers, jobTitle) {
    const response = await this.client.chat.completions.create({
      model: this.premiumModel,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are an expert resume writer. Create a complete, ATS-optimized resume from candidate answers tailored to the specific job. Always respond with valid JSON.',
        },
        {
          role: 'user',
          content: `Create a complete resume tailored to this job.

Job Title: ${jobTitle || 'Not specified'}
Job Description:
${jobDescription}

Candidate's Answers:
${Object.entries(answers).map(([q, a]) => `Q: ${q}\nA: ${a}`).join('\n\n')}

Return JSON in this exact format:
{
  "personal_info": {
    "first_name": "", "last_name": "", "email": "", "phone": "",
    "job_title": "${jobTitle || ''}", "location": "", "linkedin": "", "website": ""
  },
  "summary": "3-4 sentence professional summary tailored to the job",
  "work_experience": [
    {
      "id": "1", "position": "", "company": "", "location": "",
      "start_date": "YYYY-MM", "end_date": "YYYY-MM", "current": false,
      "description": ["achievement bullet 1", "achievement bullet 2", "achievement bullet 3"]
    }
  ],
  "education": [
    {"id": "1", "institution": "", "degree": "", "field_of_study": "", "start_date": "", "end_date": "", "gpa": ""}
  ],
  "skills": ["skill1", "skill2", "skill3"],
  "projects": [],
  "certifications": [],
  "languages": [{"name": "English", "proficiency": "Native"}]
}

Rules:
- Extract personal info from the candidate's answers
- Write achievement-focused bullet points with action verbs and metrics
- Include keywords from the job description for ATS optimization
- Only include information the candidate actually provided
- Skills should include both what the candidate mentioned and relevant ones from the job`,
        },
      ],
      max_completion_tokens: 6000,
      temperature: 0.5,
    }, LONG_CALL);

    const content = this._getResponse(response);
    const parsed = this._safeJsonParse(content, null);
    if (!parsed) throw new Error('Failed to generate resume');
    return parsed;
  }

  async generateInterviewQuestions(resumeData, jobDescription) {
    const summary = resumeData.summary || '';
    const skills = (resumeData.skills || []).join(', ');
    const experience = (resumeData.work_experience || [])
      .map((e) => `${e.position} at ${e.company}`)
      .join('; ');

    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are an expert interview coach. Generate realistic interview questions based on the candidate\'s resume and the job they\'re applying for. Always respond with valid JSON.',
        },
        {
          role: 'user',
          content: `Generate 8 interview questions for this candidate and job.

Resume Summary: ${summary}
Skills: ${skills}
Experience: ${experience}

Job Description:
${jobDescription}

Return JSON with a "questions" array:
{
  "questions": [
    {
      "id": "q1",
      "question": "the interview question",
      "type": "behavioral|technical|situational",
      "tip": "brief tip on how to approach this question"
    }
  ]
}

Mix of types: 3 behavioral, 3 technical, 2 situational. Tailor to the specific job and candidate background.`,
        },
      ],
      // 8 questions with tips is a large JSON array — headroom prevents
      // truncation that would otherwise yield an empty question set.
      max_completion_tokens: 4000,
      temperature: 0.6,
    }, LONG_CALL);

    const content = this._getResponse(response);
    // json_object returns an object; accept {questions:[...]}, a bare array, or
    // fall back to extracting the array from the raw text. Always return an array.
    const parsed = this._safeJsonParse(content, null);
    if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
    if (Array.isArray(parsed)) return parsed;
    const arr = this._safeJsonArrayParse(content);
    return Array.isArray(arr) ? arr : [];
  }

  async evaluateAnswer(question, answer, jobDescription) {
    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are an expert interview coach. Evaluate candidate answers and provide constructive feedback. Always respond with valid JSON.',
        },
        {
          role: 'user',
          content: `Evaluate this interview answer.

Question: ${question}
Candidate's Answer: ${answer}
Job Context: ${jobDescription.slice(0, 500)}

Return JSON:
{
  "score": <1-10>,
  "strengths": ["strength 1", "strength 2"],
  "improvements": ["improvement 1", "improvement 2"],
  "sample_answer": "a strong example answer for comparison"
}`,
        },
      ],
      max_completion_tokens: 600,
      temperature: 0.4,
    });

    const content = this._getResponse(response);
    const parsed = this._safeJsonParse(content, null);
    if (!parsed) throw new Error('Failed to evaluate answer');
    return parsed;
  }

  async generateEmail(type, context) {
    const templates = {
      'follow-up': `Write a professional follow-up email after a job application.
Context: Applied for ${context.position} at ${context.company}${context.appliedDate ? ` on ${context.appliedDate}` : ''}.
${context.notes ? `Additional context: ${context.notes}` : ''}

Rules:
- Subject line included
- Polite, brief (under 150 words body)
- Reaffirm interest in the role
- Reference something specific about the company if possible
- Professional but warm tone`,

      'thank-you': `Write a professional thank-you email after a job interview.
Context: Interviewed for ${context.position} at ${context.company}.
${context.interviewerName ? `Interviewer: ${context.interviewerName}` : ''}
${context.notes ? `Topics discussed: ${context.notes}` : ''}

Rules:
- Subject line included
- Under 200 words body
- Reference specific topics from the interview
- Express enthusiasm for the role
- Professional and genuine tone`,

      'accept': `Write a professional job offer acceptance email.
Context: Accepting the ${context.position} role at ${context.company}.
${context.startDate ? `Start date: ${context.startDate}` : ''}
${context.notes ? `Additional details: ${context.notes}` : ''}

Rules:
- Subject line included
- Under 150 words body
- Confirm acceptance clearly
- Express excitement
- Ask about next steps if appropriate`,

      'decline': `Write a professional and gracious job offer decline email.
Context: Declining the ${context.position} role at ${context.company}.
${context.notes ? `Reason (keep vague): ${context.notes}` : ''}

Rules:
- Subject line included
- Under 150 words body
- Be gracious and leave the door open
- Don't over-explain
- Thank them for the opportunity`,
    };

    const prompt = templates[type];
    if (!prompt) throw new Error('Invalid email type');

    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are a professional communication expert. Write concise, effective job-related emails. Return JSON with "subject" and "body" fields only.',
        },
        {
          role: 'user',
          content: `${prompt}\n\nReturn JSON:\n{"subject": "email subject line", "body": "full email body text"}`,
        },
      ],
      max_completion_tokens: 400,
      temperature: 0.6,
    });

    const content = this._getResponse(response);
    const parsed = this._safeJsonParse(content, null);
    if (!parsed) throw new Error('Failed to generate email');
    return parsed;
  }

  async translateResume(resumeData, targetLanguage) {
    const response = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `You are a professional translator specializing in resume/CV translation. Translate the resume content to ${targetLanguage}. Keep formatting, structure, and professional tone. Do NOT translate proper nouns (company names, school names, certifications). Always respond with valid JSON.`,
        },
        {
          role: 'user',
          content: `Translate this resume to ${targetLanguage}. Return the SAME JSON structure with translated content.

${JSON.stringify({
  summary: resumeData.summary || '',
  work_experience: (resumeData.work_experience || []).map((e) => ({
    position: e.position,
    description: e.description,
  })),
  education: (resumeData.education || []).map((e) => ({
    degree: e.degree,
    field_of_study: e.field_of_study,
  })),
  skills: resumeData.skills || [],
}, null, 2)}

Return JSON:
{
  "summary": "translated summary",
  "work_experience": [{"position": "translated", "description": ["translated bullets"]}],
  "education": [{"degree": "translated", "field_of_study": "translated"}],
  "skills": ["translated skill1", "translated skill2"],
  "language_name": "${targetLanguage}"
}`,
        },
      ],
      max_completion_tokens: 8000,
      temperature: 0.3,
    }, LONG_CALL);

    const content = this._getResponse(response);
    const parsed = this._safeJsonParse(content, null);
    if (!parsed) throw new Error('Failed to translate resume');
    return parsed;
  }

  /** Accepts both the client's snake_case and older camelCase resume shapes. */
  _workList(resume) {
    const list = resume?.work_experience || resume?.workExperience;
    return Array.isArray(list) ? list.filter(Boolean) : [];
  }

  /**
   * Whole years from the earliest start date to today (or the latest end
   * date). Returns null when no start date can be read, so prompts leave the
   * number out instead of claiming "1 year".
   */
  _calculateYears(resume) {
    const parse = (v) => {
      if (!v) return null;
      const s = String(v).trim();
      // "2021-01" and "2021" are not reliably parsed by Date in every runtime.
      let m = s.match(/^(\d{4})(?:-(\d{1,2}))?/);
      if (m) return new Date(Number(m[1]), m[2] ? Number(m[2]) - 1 : 0, 1);
      const d = new Date(s);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const jobs = this._workList(resume);
    let first = null;
    let last = null;
    jobs.forEach((j) => {
      const start = parse(j.start_date || j.startDate);
      if (!start) return;
      const isCurrent = j.current || j.is_current || /present|current/i.test(String(j.end_date || j.endDate || ''));
      const end = isCurrent ? new Date() : parse(j.end_date || j.endDate) || start;
      if (!first || start < first) first = start;
      if (!last || end > last) last = end;
    });
    if (!first) return null;
    const years = Math.floor((last - first) / (365.25 * 24 * 60 * 60 * 1000));
    return years >= 1 ? years : null;
  }

  /** The resume facts the writing prompts are allowed to use. */
  _resumeFacts(resume) {
    const skillList = (Array.isArray(resume?.skills)
      ? resume.skills
      : Object.values(resume?.skills || {}).flat())
      .map((k) => (typeof k === 'string' ? k : k?.name || ''))
      .map((k) => String(k).trim())
      .filter(Boolean);
    const jobs = this._workList(resume);
    const experience = jobs
      .slice(0, 4)
      .map((j) => {
        const bullets = (Array.isArray(j.description) ? j.description : String(j.description || '').split('\n'))
          .map((b) => String(b || '').replace(/^[-•*\s]+/, '').trim())
          .filter(Boolean)
          .slice(0, 5);
        const head = [j.position, j.company].filter(Boolean).join(' at ');
        return [head && `- ${head}`, ...bullets.map((b) => `  • ${b}`)].filter(Boolean).join('\n');
      })
      .filter(Boolean)
      .join('\n')
      .slice(0, 3000);
    const pi = resume?.personal_info || resume?.personalInfo || {};
    return {
      position: jobs[0]?.position || pi.job_title || pi.jobTitle || '',
      summary: String(resume?.summary || '').trim().slice(0, 1200),
      experience,
      skills: skillList.join(', '),
      skillList,
    };
  }

  /** Trim to a character limit at a sentence end, so the result fits the field. */
  _fitLength(text, max) {
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.'));
    return end > max * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '').replace(/[,;:\s]+$/, '') + '.';
  }
}

module.exports = new OpenAIService();
