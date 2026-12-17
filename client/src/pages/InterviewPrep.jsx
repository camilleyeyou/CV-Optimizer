import { useState } from 'react';
import { useResume } from '../context/ResumeContext';
import { generateInterviewQuestions, evaluateAnswer } from '../services/api';
import { MessageSquare, Sparkles, ChevronRight, ChevronLeft, Star, CheckCircle, AlertTriangle, ArrowLeft, Loader, ListChecks } from 'lucide-react';
import toast from 'react-hot-toast';
import './InterviewPrep.css';

const STEP = { SETUP: 0, PRACTICE: 1, REVIEW: 2 };

// Scores are out of 10. Same thresholds as before, now named for the shared
// .score-bar bands (low / mid / high) and the chip colours.
const band = (score) => (score >= 7 ? 'high' : score >= 5 ? 'mid' : 'low');

const InterviewPrep = () => {
  const { resumes } = useResume();
  const [step, setStep] = useState(STEP.SETUP);
  const [jobDescription, setJobDescription] = useState('');
  const [selectedResume, setSelectedResume] = useState('');
  const [questions, setQuestions] = useState([]);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState({});
  const [evaluations, setEvaluations] = useState({});
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  const handleGenerate = async () => {
    if (jobDescription.trim().length < 10) {
      toast.error('Paste a job description (at least 10 characters)');
      return;
    }

    const resume = resumes.find((r) => r.id === selectedResume);
    if (!resume) {
      toast.error('Select a resume first');
      return;
    }

    setLoading(true);
    try {
      const data = await generateInterviewQuestions(resume, jobDescription.trim());
      setQuestions(data.questions || []);
      setCurrentQ(0);
      setAnswers({});
      setEvaluations({});
      setStep(STEP.PRACTICE);
    } catch {
      toast.error('Failed to generate questions');
    } finally {
      setLoading(false);
    }
  };

  const handleEvaluate = async () => {
    const q = questions[currentQ];
    if (!q) return;
    const answer = answers[q.id];
    if (!answer?.trim()) {
      toast.error('Write an answer first');
      return;
    }

    setEvaluating(true);
    try {
      const result = await evaluateAnswer(q.question, answer.trim(), jobDescription);
      setEvaluations((prev) => ({ ...prev, [q.id]: result }));
    } catch {
      toast.error('Failed to evaluate answer');
    } finally {
      setEvaluating(false);
    }
  };

  const goNext = () => {
    if (currentQ < questions.length - 1) setCurrentQ(currentQ + 1);
    else setStep(STEP.REVIEW);
  };

  const goPrev = () => {
    if (currentQ > 0) setCurrentQ(currentQ - 1);
  };

  const answeredCount = Object.keys(answers).filter((k) => answers[k]?.trim()).length;
  const evaluatedCount = Object.keys(evaluations).length;
  const avgScore = evaluatedCount > 0
    ? Math.round(Object.values(evaluations).reduce((s, e) => s + (e.score || 0), 0) / evaluatedCount)
    : null;

  const current = questions[currentQ];
  const currentEval = current ? evaluations[current.id] : null;

  return (
    <div className="app-page iv">
      {/* Setup Step */}
      {step === STEP.SETUP && (
        <>
          <header className="page-head">
            <div>
              <h1>Interview prep</h1>
              <p>Questions from your own resume and the role you want, with written feedback on each answer.</p>
            </div>
          </header>

          <div className="tool-layout">
            <section className="tool-inputs iv-form" aria-label="Practice session details">
              <div className="form-group">
                <label className="form-label" htmlFor="iv-resume">Which resume?</label>
                <select
                  id="iv-resume"
                  className="form-select"
                  value={selectedResume}
                  onChange={(e) => setSelectedResume(e.target.value)}
                >
                  <option value="">Select a resume…</option>
                  {(resumes || []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title || `${r.personal_info?.first_name || 'Untitled'}'s Resume`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="iv-jd">Job description</label>
                <textarea
                  id="iv-jd"
                  className="form-textarea"
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the posting here"
                  rows={10}
                />
              </div>

              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={handleGenerate}
                disabled={loading || !selectedResume || jobDescription.trim().length < 10}
                data-loading={loading || undefined}
              >
                <Sparkles size={16} aria-hidden="true" />
                {loading ? 'Writing your questions…' : 'Start practising'}
              </button>
            </section>

            <section className="tool-result" aria-label="Your questions">
              {loading ? (
                <div className="iv-loading" role="status">
                  <Loader size={28} className="spin" aria-hidden="true" />
                  <p>Writing your questions…</p>
                  <span>Reading your resume against the role</span>
                </div>
              ) : (
                <div className="tool-empty">
                  <MessageSquare size={28} aria-hidden="true" />
                  <strong>Your questions appear here</strong>
                  <p>Choose a resume and paste the job. You will practise one question at a time and can ask for feedback on each answer.</p>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Practice Step — guard on the current item so a drifted index or a
          short/malformed questions array can't crash the page. */}
      {step === STEP.PRACTICE && current && (
        <>
          <header className="page-head">
            <div>
              <h1>Interview prep</h1>
              <p>Practise one question at a time, with feedback on your answer.</p>
            </div>
            <div className="page-head-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep(STEP.SETUP)}>
                <ArrowLeft size={14} aria-hidden="true" /> Start over
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStep(STEP.REVIEW)}>
                <ListChecks size={14} aria-hidden="true" /> Review all
              </button>
            </div>
          </header>

          <div className="tool-layout">
            {/* Question list: where you are, and how each answer scored */}
            <nav className="tool-inputs iv-outline" aria-label="Questions">
              <div className="iv-outline-head">
                <h2>Questions</h2>
                <span className="iv-counter">Question {currentQ + 1} of {questions.length}</span>
              </div>
              <div
                className="iv-progress"
                role="progressbar"
                aria-valuenow={currentQ + 1}
                aria-valuemin={1}
                aria-valuemax={questions.length}
                aria-label={`Question ${currentQ + 1} of ${questions.length}`}
              >
                <span style={{ width: `${((currentQ + 1) / questions.length) * 100}%` }} />
              </div>
              <ol className="iv-outline-list">
                {questions.map((q, i) => {
                  const ev = evaluations[q.id];
                  const isCurrent = i === currentQ;
                  return (
                    <li key={q.id}>
                      <button
                        type="button"
                        className="iv-outline-item"
                        aria-current={isCurrent ? 'step' : undefined}
                        onClick={() => setCurrentQ(i)}
                      >
                        <span
                          className="iv-chip"
                          data-band={ev ? band(ev.score) : undefined}
                          data-state={!ev && isCurrent ? 'now' : undefined}
                        >
                          {ev ? ev.score : isCurrent ? 'Now' : i + 1}
                          {ev && <span className="sr-only"> out of 10</span>}
                        </span>
                        <span className="iv-outline-text">{q.question}</span>
                        {!ev && answers[q.id]?.trim() && (
                          <CheckCircle size={14} className="iv-outline-done" role="img" aria-label="Answered" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            <section className="tool-result" aria-label="Current question">
              <div className="iv-card iv-question-card">
                <span className="iv-type" data-type={current.type}>
                  {current.type}
                </span>
                <h2 className="iv-question">{current.question}</h2>
                {current.tip && <p className="iv-tip">{current.tip}</p>}
              </div>

              <div className="iv-card">
                <div className="form-group">
                  <label className="form-label" htmlFor="iv-answer">Your answer</label>
                  <textarea
                    id="iv-answer"
                    className="form-textarea"
                    value={answers[current.id] || ''}
                    onChange={(e) => setAnswers({ ...answers, [current.id]: e.target.value })}
                    placeholder="Answer as you would out loud."
                    rows={7}
                  />
                </div>

                <div className="iv-answer-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleEvaluate}
                    disabled={evaluating || !answers[current.id]?.trim()}
                    data-loading={evaluating || undefined}
                  >
                    <Star size={14} aria-hidden="true" />
                    {evaluating ? 'Reading it…' : 'Get feedback'}
                  </button>
                </div>
              </div>

              {/* Evaluation Result */}
              {currentEval && (
                <div className="iv-card iv-eval">
                  <div className="iv-eval-head">
                    <h3 className="iv-eval-title">Feedback</h3>
                    <span className="iv-chip iv-eval-chip" data-band={band(currentEval.score)}>
                      {currentEval.score} / 10
                    </span>
                  </div>
                  <div
                    className="score-bar"
                    data-band={band(currentEval.score)}
                    aria-hidden="true"
                  >
                    <i style={{ width: `${Math.max(0, Math.min(10, currentEval.score || 0)) * 10}%` }} />
                  </div>

                  {currentEval.strengths?.length > 0 && (
                    <div className="iv-eval-part" data-kind="good">
                      <h4><CheckCircle size={14} aria-hidden="true" /> What worked</h4>
                      <ul>
                        {currentEval.strengths.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                  )}

                  {currentEval.improvements?.length > 0 && (
                    <div className="iv-eval-part" data-kind="fix">
                      <h4><AlertTriangle size={14} aria-hidden="true" /> What to sharpen</h4>
                      <ul>
                        {currentEval.improvements.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                  )}

                  {currentEval.sample_answer && (
                    <div className="iv-eval-part" data-kind="sample">
                      <h4>A stronger version</h4>
                      <p>{currentEval.sample_answer}</p>
                    </div>
                  )}
                </div>
              )}

              <div className="iv-nav">
                <button type="button" className="btn btn-secondary" onClick={goPrev} disabled={currentQ === 0}>
                  <ChevronLeft size={14} aria-hidden="true" /> Previous
                </button>
                <button type="button" className="btn btn-primary" onClick={goNext}>
                  {currentQ === questions.length - 1
                    ? 'Finish and review'
                    : <>Next question <ChevronRight size={14} aria-hidden="true" /></>}
                </button>
              </div>
            </section>
          </div>
        </>
      )}

      {/* Review Step */}
      {step === STEP.REVIEW && (
        <div className="iv-review">
          <header className="page-head">
            <div>
              <h1>How that went</h1>
              <p>Every question from this session, with your answer and its score.</p>
            </div>
          </header>

          <dl className="iv-stats">
            <div className="iv-stat">
              <dt>Answered</dt>
              <dd>{answeredCount}/{questions.length}</dd>
            </div>
            <div className="iv-stat">
              <dt>Reviewed</dt>
              <dd>{evaluatedCount}/{questions.length}</dd>
            </div>
            {avgScore !== null && (
              <div className="iv-stat">
                <dt>Average</dt>
                <dd>{avgScore}/10</dd>
              </div>
            )}
          </dl>

          <div className="iv-review-list">
            {questions.map((q, i) => (
              <article key={q.id} className="iv-review-item">
                <div className="iv-review-q">
                  <span className="iv-review-num">{i + 1}</span>
                  <div className="iv-review-copy">
                    <span className="iv-type" data-type={q.type} data-small="">{q.type}</span>
                    <p className="iv-review-question">{q.question}</p>
                  </div>
                  {evaluations[q.id] && (
                    <span className="iv-chip" data-band={band(evaluations[q.id].score)}>
                      {evaluations[q.id].score}/10
                    </span>
                  )}
                </div>
                {answers[q.id]
                  ? <p className="iv-review-answer">{answers[q.id]}</p>
                  : <p className="iv-review-skipped">Not answered</p>}
              </article>
            ))}
          </div>

          <div className="iv-nav">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { setStep(STEP.PRACTICE); setCurrentQ(0); }}
            >
              <ArrowLeft size={14} aria-hidden="true" /> Back to the questions
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setStep(STEP.SETUP)}>
              <Sparkles size={14} aria-hidden="true" /> New session
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default InterviewPrep;
