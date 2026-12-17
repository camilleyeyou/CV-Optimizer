import { useState } from 'react';
import { FileText, Briefcase, Sparkles, Loader, Copy, Check, Download, RotateCcw, FileDown, PenLine, Eye } from 'lucide-react';
import toast from 'react-hot-toast';
import { useResume } from '../context/ResumeContext';
import { generateCoverLetter, generateCoverLetterPDF, generateCoverLetterDOCX } from '../services/api';
import './CoverLetter.css';

const CoverLetter = () => {
  const { resumes, resumeData } = useResume();
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);

  const getResumeForGeneration = () => {
    if (selectedResumeId) {
      return resumes.find((r) => r.id === selectedResumeId) || resumeData;
    }
    return resumeData;
  };

  const handleGenerate = async () => {
    if (!jobDescription.trim()) {
      toast.error('Please paste a job description');
      return;
    }

    const resume = getResumeForGeneration();
    const hasContent = resume?.personal_info?.first_name || resume?.summary || resume?.work_experience?.length;
    if (!hasContent) {
      toast.error('Please select a resume with content');
      return;
    }

    setLoading(true);
    setCoverLetter('');
    setEditing(false);

    try {
      const result = await generateCoverLetter(resume, jobDescription.trim());
      setCoverLetter(result.coverLetter);
      toast.success('Cover letter generated!');
    } catch (err) {
      const message = err.response?.data?.error || 'Failed to generate cover letter';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(coverLetter);
      setCopied(true);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([coverLetter], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Cover_Letter.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPDF = async () => {
    try {
      const resume = getResumeForGeneration();
      const blob = await generateCoverLetterPDF(
        coverLetter,
        resume?.personal_info,
        '',
        '',
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Cover_Letter.pdf';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('PDF downloaded');
    } catch {
      toast.error('Failed to generate PDF');
    }
  };

  const handleDownloadDOCX = async () => {
    try {
      const resume = getResumeForGeneration();
      const blob = await generateCoverLetterDOCX(
        coverLetter,
        resume?.personal_info,
        '',
        '',
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Cover_Letter.docx';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('DOCX downloaded');
    } catch {
      toast.error('Failed to generate DOCX');
    }
  };

  const handleReset = () => {
    setCoverLetter('');
    setJobDescription('');
    setSelectedResumeId('');
    setEditing(false);
  };

  return (
    <div className="app-page cl-page">
      <header className="page-head">
        <div>
          <h1>Cover letters</h1>
          <p>Generate a tailored cover letter from your resume and a job description.</p>
        </div>
      </header>

      <div className="tool-layout">
        {/* Inputs */}
        <section className="tool-inputs cl-inputs" aria-label="Cover letter details">
          <div className="form-group">
            <label className="form-label" htmlFor="cl-resume">
              <FileText size={14} aria-hidden="true" /> Select a resume
            </label>
            <select
              id="cl-resume"
              className="form-select"
              value={selectedResumeId}
              onChange={(e) => setSelectedResumeId(e.target.value)}
            >
              <option value="">
                {resumeData?.id ? `Current: ${resumeData.title || 'Untitled Resume'}` : '-- Select a resume --'}
              </option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title || `${r.personal_info?.first_name || ''} ${r.personal_info?.last_name || ''}`.trim() || 'Untitled'}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="cl-job-desc">
              <Briefcase size={14} aria-hidden="true" /> Job description
            </label>
            <textarea
              id="cl-job-desc"
              className="form-textarea"
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the full job description here..."
              rows={10}
            />
            <span className="form-hint">{jobDescription.length}/10,000 characters</span>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-lg btn-block"
            onClick={handleGenerate}
            disabled={loading || !jobDescription.trim()}
          >
            {loading ? (
              <><Loader size={16} className="spin" aria-hidden="true" /> Generating...</>
            ) : (
              <><Sparkles size={16} aria-hidden="true" /> Generate Cover Letter</>
            )}
          </button>
        </section>

        {/* Result */}
        <section className="tool-result" aria-label="Your cover letter">
          {!coverLetter && !loading && (
            <div className="tool-empty">
              <FileText size={28} aria-hidden="true" />
              <strong>No letter yet</strong>
              <p>Pick a resume and paste the job description. Your letter appears here, ready to edit and download.</p>
            </div>
          )}

          {loading && (
            <div className="cl-loading" role="status" aria-busy="true">
              <Loader size={28} className="spin" aria-hidden="true" />
              <p>Writing your cover letter...</p>
              <span>Matching your experience to the job requirements</span>
            </div>
          )}

          {coverLetter && !loading && (
            <>
              <div className="cl-toolbar">
                <h2 className="cl-toolbar-title">Your cover letter</h2>
                <div className="cl-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditing((v) => !v)}
                    aria-pressed={editing}
                  >
                    {editing
                      ? <><Eye size={14} aria-hidden="true" /> Preview</>
                      : <><PenLine size={14} aria-hidden="true" /> Edit</>}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopy}>
                    {copied ? <><Check size={14} aria-hidden="true" /> Copied</> : <><Copy size={14} aria-hidden="true" /> Copy</>}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadPDF}>
                    <FileDown size={14} aria-hidden="true" /> PDF
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadDOCX}>
                    <FileDown size={14} aria-hidden="true" /> DOCX
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadTxt}>
                    <Download size={14} aria-hidden="true" /> TXT
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handleReset}>
                    <RotateCcw size={14} aria-hidden="true" /> Start Over
                  </button>
                </div>
              </div>

              <div className="paper cl-paper">
                {editing ? (
                  <>
                    <label className="sr-only" htmlFor="cl-editor">Edit your cover letter</label>
                    <textarea
                      id="cl-editor"
                      className="cl-editor"
                      value={coverLetter}
                      onChange={(e) => setCoverLetter(e.target.value)}
                      rows={18}
                    />
                  </>
                ) : (
                  <div className="cl-letter">
                    {coverLetter.split('\n').map((paragraph, i) => (
                      <p key={i}>{paragraph}</p>
                    ))}
                  </div>
                )}
              </div>
              <span className="form-hint cl-edit-hint">
                {editing
                  ? 'Your changes are used when you copy or download. Choose Preview to see the finished letter.'
                  : 'Choose Edit to change the wording before you copy or download it.'}
              </span>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default CoverLetter;
