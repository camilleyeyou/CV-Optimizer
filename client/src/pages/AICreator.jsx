import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useResume } from '../context/ResumeContext';
import { Sparkles, FileText, ArrowRight, ArrowLeft, Loader, Check, MessageSquare, Briefcase } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import './AICreator.css';

const STEPS = ['job', 'questions', 'generating', 'done'];
const STEP_LABELS = ['Paste Job', 'Answer Questions', 'Generate'];

const AICreator = () => {
  const navigate = useNavigate();
  const { createResume, updateField } = useResume();
  const [step, setStep] = useState('job');
  const [jobDescription, setJobDescription] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(false);
  const [generatedResume, setGeneratedResume] = useState(null);

  const handleAnalyzeJob = async () => {
    if (!jobDescription.trim()) {
      toast.error('Please paste a job description');
      return;
    }
    setLoading(true);
    try {
      const response = await api.post('/api/ai/generate-questions', {
        jobDescription: jobDescription.trim(),
      });
      const data = response.data;
      setJobTitle(data.job_title || '');
      setCompany(data.company || '');
      setQuestions(data.questions || []);
      setStep('questions');
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to analyze job description. Please try again.';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleAnswer = (questionId, value) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const answeredCount = questions.filter((q) => answers[q.id]?.trim()).length;
  const allAnswered = answeredCount >= Math.min(questions.length, 3); // At least 3 required

  const handleGenerateResume = async () => {
    if (!allAnswered) {
      toast.error('Please answer at least 3 questions');
      return;
    }
    setStep('generating');
    setLoading(true);
    try {
      // Build answers map with question text as keys
      const answersMap = {};
      questions.forEach((q) => {
        if (answers[q.id]?.trim()) {
          answersMap[q.question] = answers[q.id].trim();
        }
      });

      const response = await api.post('/api/ai/generate-resume', {
        jobDescription: jobDescription.trim(),
        answers: answersMap,
        jobTitle,
      });

      setGeneratedResume(response.data.resume);
      setStep('done');
      toast.success('Resume generated successfully!');
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to generate resume. Please try again.';
      toast.error(msg);
      setStep('questions');
    } finally {
      setLoading(false);
    }
  };

  const handleUseResume = async () => {
    if (!generatedResume) return;
    setLoading(true);
    try {
      const resume = await createResume('modern');
      // Update each field from the generated resume
      if (generatedResume.personal_info) updateField('personal_info', generatedResume.personal_info);
      if (generatedResume.summary) updateField('summary', generatedResume.summary);
      if (generatedResume.work_experience) updateField('work_experience', generatedResume.work_experience);
      if (generatedResume.education) updateField('education', generatedResume.education);
      if (generatedResume.skills) updateField('skills', generatedResume.skills);
      if (generatedResume.projects) updateField('projects', generatedResume.projects);
      if (generatedResume.certifications) updateField('certifications', generatedResume.certifications);
      if (generatedResume.languages) updateField('languages', generatedResume.languages);

      navigate(`/builder/${resume?.id || ''}`);
    } catch (err) {
      toast.error('Failed to create resume');
    } finally {
      setLoading(false);
    }
  };

  const stepIndex = STEPS.indexOf(step);

  return (
    <div className="app-page ai-creator-page">
      <header className="page-head">
        <div>
          <h1>AI Resume Creator</h1>
          <p>Paste a job description and let AI build a resume for that role.</p>
        </div>
      </header>

      <div className="tool-layout">
        {/* Left: where you are, and the job you are building for */}
        <aside className="tool-inputs ai-inputs" aria-label="Job and progress">
          <ol className="ai-progress" aria-label="Progress">
            {STEP_LABELS.map((label, i) => {
              const state = i < stepIndex ? 'done' : i === stepIndex ? 'current' : 'todo';
              return (
                <li
                  key={label}
                  className="ai-progress-step"
                  data-state={state}
                  aria-current={state === 'current' ? 'step' : undefined}
                >
                  <span className="progress-dot" aria-hidden="true">
                    {state === 'done' ? <Check size={12} /> : i + 1}
                  </span>
                  <span>{label}</span>
                  {state === 'done' && <span className="sr-only"> (done)</span>}
                </li>
              );
            })}
          </ol>

          {step === 'job' ? (
            <div className="ai-job-input">
              <div className="form-group">
                <label className="form-label" htmlFor="ai-job-desc">
                  <FileText size={14} aria-hidden="true" /> Paste the job description
                </label>
                <textarea
                  id="ai-job-desc"
                  className="form-textarea ai-textarea"
                  rows={12}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the full job description here — any role, any industry.

Example:
We're hiring a Customer Success Manager to onboard new clients, build lasting relationships, and drive product adoption. You'll partner with sales and support, run training sessions, and help customers reach their goals..."
                />
                <span className="form-hint">Copy the full job posting — the more detail, the better the resume.</span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={handleAnalyzeJob}
                disabled={loading || !jobDescription.trim()}
              >
                {loading ? (
                  <><Loader size={16} className="spin" aria-hidden="true" /> Analyzing job...</>
                ) : (
                  <><Sparkles size={16} aria-hidden="true" /> Analyze &amp; Continue <ArrowRight size={16} aria-hidden="true" /></>
                )}
              </button>
            </div>
          ) : (
            <div className="ai-job-summary">
              <span className="ai-job-summary-label">
                <Briefcase size={14} aria-hidden="true" /> Creating a resume for
              </span>
              <p className="ai-job-summary-title">
                {jobTitle || 'This role'}
                {company && <span> at {company}</span>}
              </p>
              <p className="ai-job-summary-jd">{jobDescription}</p>
              {step === 'questions' && (
                <button type="button" className="btn btn-ghost btn-sm ai-job-change" onClick={() => setStep('job')}>
                  <ArrowLeft size={14} aria-hidden="true" /> Change job description
                </button>
              )}
            </div>
          )}
        </aside>

        <section className="tool-result" aria-label="Resume creator">
          {/* Step 1: nothing yet, or analysing */}
          {step === 'job' && !loading && (
            <div className="tool-empty">
              <MessageSquare size={28} aria-hidden="true" />
              <strong>Questions about you appear here</strong>
              <p>Once the job is analysed, you answer a few short questions and the AI writes a resume tailored to the role.</p>
            </div>
          )}

          {step === 'job' && loading && (
            <div className="ai-generating" role="status">
              <Loader size={28} className="spin" aria-hidden="true" />
              <h2>Reading the job description...</h2>
              <p>Working out what this role needs from you</p>
            </div>
          )}

          {/* Step 2: Questions */}
          {step === 'questions' && (
            <div className="ai-step-card">
              <h2><MessageSquare size={18} aria-hidden="true" /> Tell us about yourself</h2>
              <p className="ai-step-desc">Answer these questions so we can build a resume tailored to this role. Answer at least 3.</p>

              <div className="ai-questions">
                {questions.map((q, i) => {
                  const fieldId = `ai-q-${q.id}`;
                  const answered = !!answers[q.id]?.trim();
                  return (
                    <div key={q.id} className="ai-question" data-answered={answered || undefined}>
                      <label className="ai-question-label" htmlFor={fieldId}>
                        <span className="question-number" aria-hidden="true">
                          {answered ? <Check size={12} /> : i + 1}
                        </span>
                        {q.question}
                      </label>
                      {q.type === 'textarea' ? (
                        <textarea
                          id={fieldId}
                          className="form-textarea"
                          rows={3}
                          value={answers[q.id] || ''}
                          onChange={(e) => handleAnswer(q.id, e.target.value)}
                          placeholder={q.placeholder}
                        />
                      ) : (
                        <input
                          id={fieldId}
                          className="form-input"
                          type="text"
                          value={answers[q.id] || ''}
                          onChange={(e) => handleAnswer(q.id, e.target.value)}
                          placeholder={q.placeholder}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="ai-step-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setStep('job')}>
                  <ArrowLeft size={16} aria-hidden="true" /> Back
                </button>
                <div className="ai-step-right">
                  <span className="answer-count" aria-live="polite">{answeredCount}/{questions.length} answered</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={handleGenerateResume}
                    disabled={!allAnswered}
                  >
                    <Sparkles size={16} aria-hidden="true" /> Generate My Resume <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Step 3: Generating */}
          {step === 'generating' && (
            <div className="ai-generating" role="status">
              <Loader size={28} className="spin" aria-hidden="true" />
              <h2>Building your resume...</h2>
              <p>AI is crafting a tailored resume for <strong>{jobTitle}</strong></p>
              <ul className="generating-steps">
                <li className="gen-step active">Analyzing job requirements...</li>
                <li className="gen-step">Matching your experience...</li>
                <li className="gen-step">Writing achievement bullets...</li>
                <li className="gen-step">Optimizing for ATS...</li>
              </ul>
            </div>
          )}

          {/* Step 4: Done */}
          {step === 'done' && generatedResume && (
            <div className="ai-step-card ai-done-card">
              <div className="ai-done-header">
                <span className="ai-done-check" aria-hidden="true"><Check size={18} /></span>
                <div>
                  <h2>Your resume is ready!</h2>
                  <p className="ai-step-desc">AI has created a tailored resume for <strong>{jobTitle}</strong>. Review and customize it in the builder.</p>
                </div>
              </div>

              {/* Preview summary */}
              <div className="ai-resume-preview">
                <h3>{generatedResume.personal_info?.first_name} {generatedResume.personal_info?.last_name}</h3>
                <p className="preview-title">{generatedResume.personal_info?.job_title}</p>
                {generatedResume.summary && (
                  <p className="preview-summary">{generatedResume.summary}</p>
                )}
                <div className="preview-stats">
                  {generatedResume.work_experience?.length > 0 && (
                    <span>{generatedResume.work_experience.length} experience{generatedResume.work_experience.length > 1 ? 's' : ''}</span>
                  )}
                  {generatedResume.skills?.length > 0 && (
                    <span>{generatedResume.skills.length} skills</span>
                  )}
                  {generatedResume.education?.length > 0 && (
                    <span>{generatedResume.education.length} education</span>
                  )}
                </div>
              </div>

              <div className="ai-step-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setStep('questions')}>
                  <ArrowLeft size={16} aria-hidden="true" /> Regenerate
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={handleUseResume}
                  disabled={loading}
                >
                  {loading ? (
                    <><Loader size={16} className="spin" aria-hidden="true" /> Opening builder...</>
                  ) : (
                    <><ArrowRight size={16} aria-hidden="true" /> Edit in Builder</>
                  )}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default AICreator;
