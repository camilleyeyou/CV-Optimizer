import { useState, useCallback, useEffect, useRef } from 'react';
import { Wand2, Loader, X, Check, RotateCcw, ChevronDown, ChevronUp, Sparkles, Plus } from 'lucide-react';
import { tailorResume } from '../../services/api';
import { useResume } from '../../context/ResumeContext';
import toast from 'react-hot-toast';
import './TailorModal.css';

/**
 * `initialJobDescription` lets the ATS score hand over the job it just scored
 * against: the dialog opens with that description filled in and starts
 * tailoring straight away, so the user goes from "here is what's missing" to
 * "here are the changes" in one click.
 */
const TailorModal = ({ open, onClose, initialJobDescription = '' }) => {
  const { resumeData, updateResume } = useResume();
  const [jobDescription, setJobDescription] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [accepted, setAccepted] = useState({});
  const [expandedChange, setExpandedChange] = useState(null);
  // Missing keywords the user says are true for them, added to skills on apply.
  const [extraKeywords, setExtraKeywords] = useState({});

  const runTailor = useCallback(async (jd) => {
    const text = (jd || '').trim();
    if (text.length < 10) {
      toast.error('Paste a job description (at least 10 characters)');
      return;
    }

    setLoading(true);
    setResult(null);
    setAccepted({});
    setExtraKeywords({});
    try {
      const data = await tailorResume(resumeData, text);
      setResult(data);
      // Auto-accept all changes by default
      const initial = {};
      (data.changes || []).forEach((c) => { initial[c.id] = true; });
      setAccepted(initial);
    } catch {
      toast.error('Failed to tailor resume. Try again.');
    } finally {
      setLoading(false);
    }
  }, [resumeData]);

  const handleTailor = useCallback(() => runTailor(jobDescription), [runTailor, jobDescription]);

  // When the dialog opens with a job description handed over, fill it in and
  // tailor right away. Opened from the toolbar it keeps whatever was there.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      const jd = (initialJobDescription || '').trim();
      if (jd) {
        setJobDescription(jd);
        if (jd.length >= 10) runTailor(jd);
      }
    }
    wasOpen.current = open;
  }, [open, initialJobDescription, runTailor]);

  const toggleChange = (id) => {
    setAccepted((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const acceptAll = () => {
    const all = {};
    (result?.changes || []).forEach((c) => { all[c.id] = true; });
    setAccepted(all);
  };

  const rejectAll = () => {
    setAccepted({});
  };

  // Keywords come back lowercase; use the job post's own spelling
  // ("PostgreSQL", not "postgresql") wherever it appears there.
  const displayCase = (keyword) => {
    const k = String(keyword || '');
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = jobDescription.match(new RegExp(`(?<![\\w])${escaped}(?![\\w])`, 'i'));
    if (m) return m[0];
    return k === k.toLowerCase() ? k.charAt(0).toUpperCase() + k.slice(1) : k;
  };

  const toggleExtra = (keyword) => {
    setExtraKeywords((prev) => ({ ...prev, [keyword]: !prev[keyword] }));
  };

  const applyChanges = () => {
    if (!result) return;

    const acceptedIds = new Set(Object.keys(accepted).filter((k) => accepted[k]));
    const changes = (result.changes || []).filter((c) => acceptedIds.has(c.id));
    const extras = Object.keys(extraKeywords).filter((k) => extraKeywords[k]).map(displayCase);

    if (changes.length === 0 && extras.length === 0) {
      toast.error('Select at least one change to apply');
      return;
    }

    const updates = {};
    let hasSummary = false;
    let hasSkills = false;
    const expIndexes = new Set();

    changes.forEach((c) => {
      if (c.section === 'summary') hasSummary = true;
      if (c.section === 'skills') hasSkills = true;
      // Each experience change names its own job, so switching one job's
      // change off really leaves that job as it was.
      if (c.section === 'experience' && Number.isInteger(c.index)) expIndexes.add(c.index);
    });

    if (hasSummary && result.tailored_summary) {
      updates.summary = result.tailored_summary;
    }

    if ((hasSkills && result.tailored_skills) || extras.length) {
      const base = hasSkills && result.tailored_skills ? result.tailored_skills : (resumeData.skills || []);
      const have = new Set(base.map((s) => String(s).toLowerCase()));
      updates.skills = [...base, ...extras.filter((k) => !have.has(k.toLowerCase()))];
    }

    if (expIndexes.size > 0 && result.tailored_experience) {
      const currentExp = [...(resumeData.work_experience || [])];
      result.tailored_experience.forEach((te) => {
        if (expIndexes.has(te.index) && currentExp[te.index]) {
          currentExp[te.index] = {
            ...currentExp[te.index],
            description: Array.isArray(te.description) ? te.description : currentExp[te.index].description,
          };
        }
      });
      updates.work_experience = currentExp;
    }

    if (Object.keys(updates).length > 0) {
      updateResume(updates);
      const n = changes.length + extras.length;
      const allTaken = changes.length === (result.changes || []).length && extras.length === 0;
      toast.success(
        allTaken && typeof result.score_before === 'number'
          ? `Applied ${n} change${n > 1 ? 's' : ''}. Your ATS score is now ${result.score}.`
          : `Applied ${n} change${n > 1 ? 's' : ''}. Check your score again to see the new number.`
      );
      onClose();
    }
  };

  const acceptedCount = Object.values(accepted).filter(Boolean).length;
  const extraCount = Object.values(extraKeywords).filter(Boolean).length;
  const applyCount = acceptedCount + extraCount;
  const totalChanges = result?.changes?.length || 0;
  const hasBefore = typeof result?.score_before === 'number';
  // Ticking a keyword the user confirms adds roughly points_per_keyword; show
  // that straight away so the number moves with their picks.
  const pickBonus = extraCount > 0 && result?.points_per_keyword > 0
    ? Math.round(extraCount * result.points_per_keyword)
    : 0;
  const shownScore = result ? Math.min(100, result.score + pickBonus) : 0;
  const gain = hasBefore ? shownScore - result.score_before : 0;
  const stillMissing = result?.still_missing || [];
  const scoreBand = (v) => (v >= 80 ? 'high' : v >= 60 ? 'mid' : 'low');

  if (!open) return null;

  return (
    <div className="tailor-overlay" onClick={onClose}>
      <div className="tailor-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tailor-header">
          <div className="tailor-header-title">
            <Wand2 size={18} />
            <span>Tailor to Job</span>
          </div>
          <button className="tailor-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {!result && !loading && (
          <div className="tailor-input-section">
            <p className="tailor-desc">
              Paste a job description and AI will tailor your resume to match. You can review and accept or reject each change.
            </p>
            <textarea
              className="tailor-textarea"
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the full job description here..."
              rows={8}
            />
            <button
              className="btn btn-primary tailor-submit-btn"
              onClick={handleTailor}
              disabled={loading || jobDescription.trim().length < 10}
            >
              <Sparkles size={16} /> Tailor My Resume
            </button>
          </div>
        )}

        {loading && (
          <div className="tailor-loading">
            <Loader size={32} className="spin" />
            <p>Reading the job, matching your resume to it and checking the real score. This can take up to a minute.</p>
          </div>
        )}

        {result && !loading && (
          <div className="tailor-results">
            <div className="tailor-score-bar" data-band={scoreBand(shownScore)}>
              <div className="tailor-score-info">
                <span className="tailor-score-label">
                  {pickBonus > 0
                    ? 'ATS score with your picks (about)'
                    : hasBefore ? 'ATS score with all changes' : 'ATS Match Score'}
                </span>
                <span className="tailor-score-value">
                  {hasBefore && (
                    <span className="tailor-score-before">{result.score_before} → </span>
                  )}
                  {shownScore}/100
                  {hasBefore && gain > 0 && <span className="tailor-score-gain">+{gain}</span>}
                </span>
              </div>
              <div
                className="tailor-score-track"
                role="img"
                aria-label={hasBefore ? `Score goes from ${result.score_before} to ${shownScore} out of 100` : `Score ${shownScore} out of 100`}
              >
                {hasBefore && (
                  <div className="tailor-score-fill tailor-score-fill-before" style={{ width: `${result.score_before}%` }} />
                )}
                <div className="tailor-score-fill" style={{ width: `${shownScore}%` }} />
              </div>
              {hasBefore && (
                <p className="tailor-score-note">
                  Checked with the same rules as your ATS score, not an AI guess.
                </p>
              )}
            </div>

            <div className="tailor-changes-header">
              <span className="tailor-changes-count">{acceptedCount}/{totalChanges} changes selected</span>
              <div className="tailor-changes-actions">
                <button className="btn btn-ghost btn-xs" onClick={acceptAll}>Accept All</button>
                <button className="btn btn-ghost btn-xs" onClick={rejectAll}>Reject All</button>
              </div>
            </div>

            <div className="tailor-changes-list">
              {(result.changes || []).map((change) => (
                <div key={change.id} className={`tailor-change ${accepted[change.id] ? 'accepted' : 'rejected'}`}>
                  <div className="tailor-change-top" onClick={() => setExpandedChange(expandedChange === change.id ? null : change.id)}>
                    <button
                      type="button"
                      role="switch"
                      className="switch tailor-change-switch"
                      aria-checked={!!accepted[change.id]}
                      aria-label={`Apply this change: ${change.label}`}
                      onClick={(e) => { e.stopPropagation(); toggleChange(change.id); }}
                    />
                    <div className="tailor-change-info">
                      <span className="tailor-change-section">{change.section}</span>
                      <span className="tailor-change-label">{change.label}</span>
                    </div>
                    {change.points > 0 && (
                      <span className="tailor-change-points" title="Points this change adds to your score">+{change.points}</span>
                    )}
                    {expandedChange === change.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </div>

                  {expandedChange === change.id && (
                    <div className="tailor-change-diff">
                      <div className="tailor-diff-before">
                        <span className="tailor-diff-tag">Before</span>
                        <div className="tailor-diff-content">{change.before || '(empty)'}</div>
                      </div>
                      <div className="tailor-diff-after">
                        <span className="tailor-diff-tag">After</span>
                        <div className="tailor-diff-content">{change.after || '(empty)'}</div>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {totalChanges === 0 && (
                <p className="tailor-empty">Your resume already covers what this job asks for that it can show. Nothing to change.</p>
              )}

              {stillMissing.length > 0 && (
                <div className="tailor-missing">
                  <p className="tailor-missing-title">Not added: your resume doesn't show these yet</p>
                  <p className="tailor-missing-hint">
                    Tap one to add it to your skills only if it's true for you.
                    {result.points_per_keyword > 0 && ` Each adds about ${Math.round(result.points_per_keyword)} point${Math.round(result.points_per_keyword) === 1 ? '' : 's'}.`}
                  </p>
                  <div className="tailor-missing-list">
                    {stillMissing.map(({ keyword, reason }) => (
                      <button
                        key={keyword}
                        type="button"
                        className={`tailor-missing-chip ${extraKeywords[keyword] ? 'on' : ''}`}
                        aria-pressed={!!extraKeywords[keyword]}
                        title={reason || undefined}
                        onClick={() => toggleExtra(keyword)}
                      >
                        {extraKeywords[keyword] ? <Check size={12} aria-hidden="true" /> : <Plus size={12} aria-hidden="true" />}
                        {displayCase(keyword)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="tailor-footer">
              <button className="btn btn-ghost" onClick={() => { setResult(null); setAccepted({}); setExtraKeywords({}); }}>
                <RotateCcw size={14} /> Start Over
              </button>
              <button className="btn btn-primary" onClick={applyChanges} disabled={applyCount === 0}>
                <Check size={14} /> Apply {applyCount} Change{applyCount !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TailorModal;
