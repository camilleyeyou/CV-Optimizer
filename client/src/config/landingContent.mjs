/**
 * Homepage copy, shared by LandingPage.jsx and scripts/prerender.mjs.
 *
 * The prerenderer writes the HTML that crawlers read without running
 * JavaScript. Google renders JS later and on its own schedule, and the AI
 * crawlers (GPTBot, ClaudeBot, PerplexityBot) do not run it at all, so before
 * this module existed they saw the hero paragraph and nothing else: none of the
 * tools, the steps or the answers below. One copy, two renderers, no drift.
 *
 * Keep this module free of JSX, Vite defines and imports so plain Node can load
 * it. Same rule as the rest of the SEO surface: everything here must be true of
 * the product as it ships. No usage numbers, no ratings, no outcomes we cannot
 * back up.
 */

/** What people actually type, ahead of the brand, which several other
 *  products share. Under 60 characters so Google shows it whole. */
export const HOME_TITLE = 'Free AI Resume Builder & ATS Resume Checker | CV Optimizer';

export const homeDescription = (templateCount) =>
  `Free AI resume builder and ATS checker. Score your resume against applicant tracking systems, fix what they flag, and export PDF or DOCX. ${templateCount} templates.`;

/** Order matters: LandingPage.jsx pairs each entry with an icon by position. */
export const TOOLS = [
  { title: 'AI resume builder', desc: 'Generate a first draft from a job description, then edit it line by line.' },
  { title: 'ATS score checker', desc: 'Score a resume against applicant tracking systems and see the keywords it is missing.' },
  { title: 'Job tailoring', desc: 'Rewrite an existing resume against a specific posting without starting over.' },
  { title: 'Summary and bullet writer', desc: 'Turn plain notes into achievement bullets that lead with the result.' },
  { title: 'Skill suggestions', desc: 'Surface the skills a role expects that your resume does not yet mention.' },
  { title: 'Cover letters', desc: 'Draft a letter that matches your resume to the posting, then export it.' },
  { title: 'Interview prep', desc: 'Practice role-specific questions and get your answers assessed.' },
  { title: 'Follow-up emails', desc: 'Write thank-you, check-in and negotiation emails in your own register.' },
  { title: 'Resume translation', desc: 'Translate a finished resume while keeping its layout intact.' },
  { title: 'Job tracker', desc: 'Move applications through stages on a board so nothing goes quiet.' },
  { title: 'Score history', desc: 'Watch your ATS scores move over time and see which keywords keep recurring.' },
];

export const STEPS = [
  {
    n: '01',
    title: 'Start from anywhere',
    desc: 'Import an existing resume, paste a job description and let AI draft one, or begin from a blank template.',
  },
  {
    n: '02',
    title: 'Fix what the filter flags',
    desc: 'Score against applicant tracking systems, add the keywords you are missing, and tighten weak bullets.',
  },
  {
    n: '03',
    title: 'Export and apply',
    desc: 'Download a clean PDF or DOCX, generate a matching cover letter, and track every application in one place.',
  },
];

/**
 * The questions people search before they pick a resume tool, answered from
 * what the product does today. Each fact is enforced elsewhere: the free plan
 * in config/pricing.js and credits.js, the no-account check in
 * /free-ats-resume-checker, translation in TranslateModal.jsx (Pro only).
 * Rendered visibly on the homepage AND as FAQPage structured data — Google
 * only honours FAQ markup for questions a visitor can actually read.
 */
export const homeFaqs = ({ freeTemplateCount, templateCount }) => [
  {
    q: 'Is CV Optimizer free?',
    a: `Yes. The free plan includes 5 AI credits every month, ${freeTemplateCount} templates, the ATS score checker, a job tracker and unlimited PDF and DOCX export. No card is needed to sign up. Pro adds unlimited AI, all ${templateCount} templates, cover letter export, shareable links and resume translation.`,
  },
  {
    q: 'What is an ATS resume checker?',
    a: 'Most employers run applications through an applicant tracking system (ATS) before a person reads them. An ATS resume checker reads your resume the way that software does and scores how well it matches the role, so you can see which keywords and sections are missing before you apply.',
  },
  {
    q: 'Can I check my resume without creating an account?',
    a: 'Yes. Paste your resume and the role you want into the checker on this page or on the free ATS resume checker page. You get a score out of 100 and the missing keywords, and nothing you paste is saved to an account.',
  },
  {
    q: 'Are the resume templates ATS-friendly?',
    a: 'Yes. Every template draws your resume as real, selectable text rather than an image, uses conventional section headings such as Experience, Education and Skills, and exports to both PDF and DOCX.',
  },
  {
    q: 'Can I download my resume as a Word document?',
    a: 'Yes. Every plan, including the free one, exports to both PDF and DOCX, the format Microsoft Word and Google Docs open.',
  },
  {
    q: 'Can CV Optimizer translate my resume into French or another language?',
    a: 'Yes, on Pro. Resume translation covers more than 20 languages, including French, Spanish, Portuguese, German and Arabic, and keeps your layout intact.',
  },
];
