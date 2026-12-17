import { useState, useCallback } from 'react';
import { BarChart3, Loader, AlertTriangle, CheckCircle, ChevronDown, ChevronUp, Wand2 } from 'lucide-react';
import { quickATSScore } from '../../services/api';
import { useResume } from '../../context/ResumeContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../config/supabase';
import toast from 'react-hot-toast';

/**
 * `onTailor(jobDescription)` opens the tailor dialog with the job just scored,
 * so the score ends in a way to act on it rather than a list to fix by hand.
 */
const ATSScoreWidget = ({ onTailor }) => {
  const { resumeData } = useResume();
  const { user } = useAuth();
  const [jobTitle, setJobTitle] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(true);

  const handleScore = useCallback(async () => {
    const title = jobTitle.trim() || resumeData?.personal_info?.job_title;
    if (!title) {
      toast.error('Enter a job title to score against');
      return;
    }

    setLoading(true);
    try {
      const data = await quickATSScore(resumeData, title, jobDescription.trim());
      setResult(data);
      setExpanded(true);

      // Save score to analytics
      if (user && resumeData?.id && data.score != null) {
        supabase.from('resume_scores').insert({
          user_id: user.id,
          resume_id: resumeData.id,
          job_title: title,
          score: data.score,
          missing_keywords: data.missing_keywords || [],
        }).then(() => {});
      }
    } catch {
      toast.error('Failed to score resume');
    } finally {
      setLoading(false);
    }
  }, [resumeData, jobTitle, jobDescription, user]);

  const score = result?.score ?? null;
  // The app's thresholds (80 / 60), named to match .score-bar[data-band] and
  // the --score-* tokens. Colour lives in Builder.css, not here.
  const band = score === null ? null : score >= 80 ? 'high' : score >= 60 ? 'mid' : 'low';
  const verdict = band === 'high'
    ? 'Strong match'
    : band === 'mid'
      ? 'Good, with gaps'
      : 'Needs work';
  const missing = result?.missing_keywords || [];

  return (
    <section className="ats-widget" data-band={band || undefined} aria-labelledby="ats-widget-title">
      <button
        type="button"
        className="ats-widget-header"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls="ats-widget-body"
      >
        <span className="ats-widget-title" id="ats-widget-title">
          <span className="ats-widget-icon"><BarChart3 size={15} aria-hidden="true" /></span>
          <span>ATS score for this job</span>
          {score !== null && (
            <span className="ats-widget-badge" data-band={band}>{score}</span>
          )}
        </span>
        {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>

      {expanded && (
        <div className="ats-widget-body" id="ats-widget-body">
          {result && !loading && (
            <div className="ats-widget-result">
              <div className="ats-widget-summary">
                <div className="ats-widget-score-ring" data-band={band}>
                  <svg width="72" height="72" viewBox="0 0 80 80" aria-hidden="true">
                    <circle className="ats-widget-ring-track" cx="40" cy="40" r="34" fill="none" strokeWidth="7" />
                    <circle
                      className="ats-widget-ring-value"
                      cx="40" cy="40" r="34" fill="none"
                      strokeWidth="7" strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 34}
                      strokeDashoffset={2 * Math.PI * 34 * (1 - score / 100)}
                      transform="rotate(-90 40 40)"
                    />
                  </svg>
                  <span className="ats-widget-score-num">{score}</span>
                </div>
                <div className="ats-widget-verdict">
                  <strong>{verdict}</strong>
                  <span>
                    {missing.length > 0
                      ? `${missing.length} keyword${missing.length === 1 ? '' : 's'} from the job ${missing.length === 1 ? 'is' : 'are'} missing.`
                      : 'No missing keywords found.'}
                  </span>
                </div>
              </div>

              {missing.length > 0 && (
                <div className="ats-widget-section">
                  <h4><AlertTriangle size={12} aria-hidden="true" /> Missing keywords</h4>
                  <div className="ats-widget-tags">
                    {missing.map((kw, i) => (
                      <span key={i} className="ats-widget-tag missing">{kw}</span>
                    ))}
                  </div>
                </div>
              )}

              {result.tips?.length > 0 && (
                <div className="ats-widget-section">
                  <h4><CheckCircle size={12} aria-hidden="true" /> Quick fixes</h4>
                  <ul className="ats-widget-tips">
                    {result.tips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {onTailor && (
                <div className="ats-widget-tailor">
                  <button
                    type="button"
                    className="btn btn-primary ats-widget-btn ats-widget-tailor-btn"
                    onClick={() => onTailor(jobDescription.trim())}
                  >
                    <Wand2 size={14} aria-hidden="true" /> Tailor my CV to this job
                  </button>
                  <p className="ats-widget-tailor-hint">
                    {jobDescription.trim().length >= 10
                      ? 'Rewrites your summary, skills and bullets for this job. You approve each change.'
                      : 'You can paste the job description in the next step.'}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="ats-widget-fields">
            <div className="ats-widget-field">
              <label className="sr-only" htmlFor="ats-widget-job-title">Target job title</label>
              <input
                id="ats-widget-job-title"
                className="form-input form-input-sm"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={resumeData?.personal_info?.job_title || 'Target job title'}
              />
            </div>
            <div className="ats-widget-field">
              <label className="sr-only" htmlFor="ats-widget-job-desc">Job description (optional)</label>
              <textarea
                id="ats-widget-job-desc"
                className="form-textarea form-textarea-sm"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste job description (optional)"
                rows={3}
              />
            </div>
            <button
              type="button"
              className={`btn ${result ? 'btn-secondary' : 'btn-primary'} btn-sm ats-widget-btn`}
              onClick={handleScore}
              disabled={loading}
            >
              {loading
                ? <><Loader size={12} className="spin" aria-hidden="true" /> Scoring...</>
                : <><BarChart3 size={12} aria-hidden="true" /> {result ? 'Score again' : 'Check score'}</>}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default ATSScoreWidget;
