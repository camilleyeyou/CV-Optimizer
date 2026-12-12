// Search-result snippets (meta descriptions) for the legal pages, shared by the
// React pages and the prerender so the two can't drift. Each one summarises
// what the page actually says; keep them in step with pages/legal/*.jsx.
export const LEGAL_DESCRIPTIONS = {
  privacy: 'What CV Optimizer collects when you build a resume, which providers process it '
    + '(Supabase, Stripe, OpenAI, Vercel), and how to export or delete your data.',
  terms: 'The terms for using CV Optimizer: accounts, acceptable use, your resume content, '
    + 'AI-generated content, subscriptions and billing, and termination.',
  refund: 'How to cancel a CV Optimizer subscription: your plan stays active to the end of the '
    + 'period, you are not charged again, and your resumes stay on the Free plan.',
};
