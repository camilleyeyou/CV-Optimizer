import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, FileText, Briefcase, BarChart3, AlertTriangle, CheckCircle, XCircle, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useResume } from '../context/ResumeContext';
import './ATSChecker.css';

/**
 * Band a score falls into. Drives colour everywhere, from one place.
 * Thresholds are the app's own (80 / 60); the names match the shared
 * .score-bar[data-band] primitive and the --score-* tokens.
 */
const bandOf = (score) => (score >= 80 ? 'high' : score >= 60 ? 'mid' : 'low');

const verdictOf = (score) => (score >= 80
  ? 'Strong match for this role'
  : score >= 60
    ? 'Workable, with gaps worth closing'
    : 'This will struggle to get through');

/**
 * The overall score, as a ring. Colour comes from the token layer via
 * data-band, never from literals.
 */
const ScoreRing = ({ score }) => {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="ats-ring" data-band={bandOf(score)}>
      <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
        <circle className="ats-ring-track" cx="70" cy="70" r={radius} fill="none" strokeWidth="10" />
        <circle
          className="ats-ring-value"
          cx="70" cy="70" r={radius} fill="none"
          strokeWidth="10" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={offset}
          transform="rotate(-90 70 70)"
        />
      </svg>
      <p className="ats-ring-label">
        <span className="ats-ring-number">{score}</span>
        <span className="ats-ring-max">out of 100</span>
      </p>
    </div>
  );
};

const SectionScore = ({ name, data, id }) => {
  const [expanded, setExpanded] = useState(false);
  const score = data?.score ?? 0;
  const weightPct = data?.weight != null ? Math.round(data.weight * 100) : null;
  const hasFeedback = !!data?.feedback;
  const band = bandOf(score);

  return (
    <div className="ats-band" data-band={band} data-open={expanded || undefined}>
      <button
        type="button"
        className="ats-band-head"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        aria-controls={`${id}-feedback`}
        disabled={!hasFeedback}
      >
        <span className="ats-band-top">
          <span className="ats-band-name">
            {name}
            {weightPct != null && <span className="ats-band-weight">{weightPct}% of score</span>}
          </span>
          <span className="ats-band-value">
            {score}<span className="ats-band-max"> / 100</span>
          </span>
          {hasFeedback && (
            <span className="ats-band-chevron">
              {expanded
                ? <ChevronUp size={15} aria-hidden="true" />
                : <ChevronDown size={15} aria-hidden="true" />}
            </span>
          )}
        </span>

        <span
          className="score-bar ats-band-meter"
          data-band={band}
          role="progressbar"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${name} score`}
        >
          <i style={{ width: `${score}%` }} />
        </span>
      </button>

      {expanded && hasFeedback && (
        <p className="ats-band-feedback" id={`${id}-feedback`}>{data.feedback}</p>
      )}
    </div>
  );
};

const ATSChecker = () => {
  const [file, setFile] = useState(null);
  const [jobTitle, setJobTitle] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [results, setResults] = useState(null);
  const fileInputRef = useRef(null);
  const navigate = useNavigate();
  const { createResume, updateResume } = useResume();

  const handleFileDrop = (e) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile?.type === 'application/pdf') {
      setFile(droppedFile);
    } else {
      toast.error('Please upload a PDF file');
    }
  };

  const handleFileSelect = (e) => {
    const selected = e.target.files[0];
    if (selected) setFile(selected);
  };

  const handleAnalyze = async () => {
    if (!file) {
      toast.error('Please upload your resume');
      return;
    }
    if (!jobTitle.trim()) {
      toast.error('Please enter a job title');
      return;
    }

    setLoading(true);
    setResults(null);

    try {
      const formData = new FormData();
      formData.append('resume', file);
      formData.append('jobTitle', jobTitle.trim());
      if (jobDescription.trim()) {
        formData.append('jobDescription', jobDescription.trim());
      }

      const response = await api.post('/api/ats/analyze', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setResults(response.data);
      toast.success('Analysis complete');
    } catch (err) {
      const message = err.response?.data?.error || 'Analysis failed. Please try again.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setJobTitle('');
    setJobDescription('');
    setResults(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOptimize = async () => {
    if (!file || !results) return;

    setOptimizing(true);
    try {
      const formData = new FormData();
      formData.append('resume', file);
      formData.append('jobTitle', jobTitle.trim());
      if (jobDescription.trim()) {
        formData.append('jobDescription', jobDescription.trim());
      }
      formData.append('atsResults', JSON.stringify(results));

      const response = await api.post('/api/ats/optimize', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const optimizedData = response.data;

      // Create a new resume and populate it with optimized data
      const newResume = await createResume('modern');
      if (newResume) {
        updateResume({
          title: `${jobTitle.trim()} - Optimized`,
          personal_info: optimizedData.personal_info || {},
          summary: optimizedData.summary || '',
          work_experience: optimizedData.work_experience || [],
          education: optimizedData.education || [],
          skills: optimizedData.skills || [],
          projects: optimizedData.projects || [],
          certifications: optimizedData.certifications || [],
          languages: optimizedData.languages || [],
        });

        toast.success('Resume optimized! Redirecting to builder...');
        navigate('/builder');
      }
    } catch (err) {
      const message = err.response?.data?.error || 'Optimization failed. Please try again.';
      toast.error(message);
    } finally {
      setOptimizing(false);
    }
  };

  return (
    <div className="app-page ats">
      <header className="page-head">
        <div>
          <h1>ATS score checker</h1>
          <p>
            See how screening software reads your resume for one job, then tailor
            it to close the gaps in one step.
          </p>
        </div>
      </header>

      <div className="tool-layout">
        {/* Inputs */}
        <section className="tool-inputs" aria-labelledby="ats-inputs-title">
          <h2 className="ats-section-title" id="ats-inputs-title">What to check</h2>

          {/* File Upload */}
          <div
            className="ats-drop"
            data-has-file={!!file || undefined}
            role="button"
            tabIndex={0}
            aria-label={file ? `Selected file: ${file.name}. Click to change.` : 'Upload your resume PDF. Click or drag and drop.'}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click(); } }}
          >
            {/* The dropzone above is the labelled control; this is only the
                mechanism. Named anyway so it is never an anonymous field. */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              onChange={handleFileSelect}
              aria-label="Choose a resume PDF"
              hidden
            />
            {file ? (
              <div className="ats-drop-file">
                <span className="ats-drop-icon"><FileText size={18} aria-hidden="true" /></span>
                <span className="ats-drop-text">
                  <span className="ats-drop-name">{file.name}</span>
                  <span className="ats-drop-size">{(file.size / 1024).toFixed(0)} KB · click to replace</span>
                </span>
              </div>
            ) : (
              <div className="ats-drop-empty">
                <span className="ats-drop-icon"><Upload size={18} aria-hidden="true" /></span>
                <span className="ats-drop-title">Drop a resume here</span>
                <span className="ats-drop-hint">or click to browse — PDF, up to 5MB</span>
              </div>
            )}
          </div>

          {/* Job Details */}
          <div className="ats-fields">
            <div className="form-group">
              <label className="form-label" htmlFor="ats-job-title">
                <Briefcase size={14} aria-hidden="true" /> Job title you're applying for
              </label>
              <input
                id="ats-job-title"
                type="text"
                className="form-input"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g. Registered Nurse, Project Manager"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="ats-job-desc">
                <FileText size={14} aria-hidden="true" /> Job description
                <span className="form-label-optional">optional, recommended</span>
              </label>
              <textarea
                id="ats-job-desc"
                className="form-textarea"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the full job description here for a more accurate analysis..."
                rows={7}
              />
            </div>
          </div>

          <div className="ats-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={handleAnalyze}
              disabled={loading || !file || !jobTitle.trim()}
              data-loading={loading || undefined}
            >
              <BarChart3 size={16} aria-hidden="true" />
              {loading ? 'Analysing…' : 'Check my score'}
            </button>
            {results && (
              <button type="button" className="btn btn-ghost btn-lg" onClick={handleReset}>
                Start over
              </button>
            )}
          </div>
        </section>

        {/* Result */}
        <div className="tool-result" aria-live="polite">
          {!loading && !results && (
            <div className="tool-empty">
              <BarChart3 size={28} aria-hidden="true" />
              <strong>Your score will appear here</strong>
              <p>
                Upload a resume and add the job title. Paste the job description
                too for a sharper keyword match.
              </p>
            </div>
          )}

          {/* A skeleton of the result, not a spinner: it reserves the space the
              results will take, so nothing below jumps when they land. */}
          {loading && (
            <div className="ats-results" aria-busy="true">
              <div className="ats-score-card">
                <div className="ats-score-main">
                  <div className="skeleton ats-skel-ring" />
                  <div className="ats-skel-lines">
                    <div className="skeleton" style={{ height: 22, width: '58%' }} />
                    <div className="skeleton" style={{ height: 13, width: '100%', marginTop: 14 }} />
                    <div className="skeleton" style={{ height: 13, width: '82%', marginTop: 8 }} />
                  </div>
                </div>
              </div>
              <p className="ats-skel-note" role="status">
                Reading your resume the way an ATS would. This takes a few seconds.
              </p>
              <div className="ats-block">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton" style={{ height: 46, marginTop: i === 1 ? 0 : 10 }} />
                ))}
              </div>
            </div>
          )}

          {results && !loading && (
            <div className="ats-results">
              {/* Overall score, and the one obvious next step */}
              <section className="ats-score-card" aria-labelledby="ats-verdict">
                <div className="ats-score-main">
                  <ScoreRing score={results.overall_score} />
                  <div className="ats-score-copy">
                    <span className="ats-score-kicker">Overall ATS score</span>
                    <h2 className="ats-score-verdict" id="ats-verdict">
                      {verdictOf(results.overall_score)}
                    </h2>
                    <p>{results.summary}</p>
                  </div>
                </div>

                <div className="ats-cta">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg ats-cta-btn"
                    onClick={handleOptimize}
                    disabled={optimizing}
                    data-loading={optimizing || undefined}
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    {optimizing ? 'Tailoring…' : 'Tailor my CV to this job'}
                  </button>
                  <p className="ats-cta-desc">
                    Rewrites your summary, skills and bullets to match this job and
                    opens the result in the builder as a new resume. Your original
                    file is untouched.
                  </p>
                </div>
              </section>

              {/* Section Breakdown — the engine's true rubric categories */}
              {results.sections && (
                <section className="ats-block">
                  <h3 className="ats-block-title">Score breakdown</h3>
                  <div className="ats-bands">
                    <SectionScore id="ats-keywords" name="Keyword Match" data={results.sections.keywords} />
                    <SectionScore id="ats-formatting" name="Formatting & Parse-ability" data={results.sections.formatting} />
                    <SectionScore id="ats-content" name="Content Quality" data={results.sections.content} />
                    <SectionScore id="ats-completeness" name="Completeness" data={results.sections.completeness} />
                  </div>
                </section>
              )}

              {/* Keywords */}
              {results.keyword_match && (
                <section className="ats-block">
                  <h3 className="ats-block-title">Keywords</h3>
                  <div className="ats-kw-grid">
                    {results.keyword_match.missing?.length > 0 && (
                      <div className="ats-kw" data-kind="missing">
                        <h4><XCircle size={14} aria-hidden="true" /> Missing from your resume</h4>
                        <div className="ats-kw-tags">
                          {results.keyword_match.missing.map((kw) => (
                            <span key={kw} className="ats-tag" data-kind="missing">{kw}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    {results.keyword_match.found?.length > 0 && (
                      <div className="ats-kw" data-kind="found">
                        <h4><CheckCircle size={14} aria-hidden="true" /> Already there</h4>
                        <div className="ats-kw-tags">
                          {results.keyword_match.found.map((kw) => (
                            <span key={kw} className="ats-tag" data-kind="found">{kw}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Improvements */}
              {results.improvements?.length > 0 && (
                <section className="ats-block">
                  <h3 className="ats-block-title">What to change</h3>
                  <ul className="ats-fixes">
                    {results.improvements.map((item) => (
                      <li key={item.suggestion} className="ats-fix" data-priority={item.priority}>
                        <AlertTriangle size={14} aria-hidden="true" />
                        <div>
                          <span className="ats-priority">{item.priority} priority</span>
                          <p>{item.suggestion}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Strengths */}
              {results.strengths?.length > 0 && (
                <section className="ats-block">
                  <h3 className="ats-block-title">Working well</h3>
                  <ul className="ats-strengths">
                    {results.strengths.map((s) => (
                      <li key={s}><CheckCircle size={14} aria-hidden="true" /> {s}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ATSChecker;
