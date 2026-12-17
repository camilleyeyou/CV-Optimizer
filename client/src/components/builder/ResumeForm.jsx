import { useState } from 'react';
import { useResume } from '../../context/ResumeContext';
import {
  User, Briefcase, GraduationCap, Wrench, FolderOpen, Award, Globe,
  ChevronDown, ChevronRight, Plus, Trash2, Sparkles,
} from 'lucide-react';
import { generateSummary, enhanceExperience, suggestSkills } from '../../services/api';
import toast from 'react-hot-toast';
import './ResumeForm.css';

const SECTIONS = [
  { id: 'personal', label: 'Personal Info', icon: User },
  { id: 'summary', label: 'Summary', icon: Sparkles },
  { id: 'experience', label: 'Experience', icon: Briefcase },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'skills', label: 'Skills', icon: Wrench },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
  { id: 'certifications', label: 'Certifications', icon: Award },
  { id: 'languages', label: 'Languages', icon: Globe },
];

const ResumeForm = () => {
  const { resumeData, updateField } = useResume();
  const [openSections, setOpenSections] = useState(['personal', 'summary']);
  const [aiLoading, setAiLoading] = useState({});
  // What an AI button replaced, so one tap puts it back. An entry is dropped
  // as soon as the user edits that field by hand.
  const [undo, setUndo] = useState({});
  const clearUndo = (key) => setUndo((u) => {
    if (!(key in u)) return u;
    const { [key]: _drop, ...rest } = u;
    return rest;
  });

  const toggleSection = (id) => {
    setOpenSections((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const isOpen = (id) => openSections.includes(id);

  // Personal Info
  const updatePersonal = (key, value) => {
    updateField('personal_info', { ...resumeData.personal_info, [key]: value });
  };

  // Summary
  const updateSummary = (value) => {
    clearUndo('summary');
    updateField('summary', value);
  };

  // Work Experience
  const addExperience = () => {
    const exp = [...(resumeData.work_experience || [])];
    exp.push({
      id: Date.now().toString(),
      company: '',
      position: '',
      location: '',
      start_date: '',
      end_date: '',
      current: false,
      description: [''],
    });
    updateField('work_experience', exp);
    if (!isOpen('experience')) toggleSection('experience');
  };

  const updateExperience = (index, key, value) => {
    if (key === 'description') clearUndo(`exp_${index}`);
    const exp = [...resumeData.work_experience];
    exp[index] = { ...exp[index], [key]: value };
    updateField('work_experience', exp);
  };

  const removeExperience = (index) => {
    // Indexes shift after a removal, so no job's undo can still be trusted.
    setUndo((u) => ('summary' in u ? { summary: u.summary } : {}));
    updateField('work_experience', resumeData.work_experience.filter((_, i) => i !== index));
  };

  const addBullet = (expIndex) => {
    clearUndo(`exp_${expIndex}`);
    const exp = [...resumeData.work_experience];
    exp[expIndex] = { ...exp[expIndex], description: [...(exp[expIndex].description || []), ''] };
    updateField('work_experience', exp);
  };

  const updateBullet = (expIndex, bulletIndex, value) => {
    clearUndo(`exp_${expIndex}`);
    const exp = [...resumeData.work_experience];
    const desc = [...exp[expIndex].description];
    desc[bulletIndex] = value;
    exp[expIndex] = { ...exp[expIndex], description: desc };
    updateField('work_experience', exp);
  };

  const removeBullet = (expIndex, bulletIndex) => {
    clearUndo(`exp_${expIndex}`);
    const exp = [...resumeData.work_experience];
    exp[expIndex] = {
      ...exp[expIndex],
      description: exp[expIndex].description.filter((_, i) => i !== bulletIndex),
    };
    updateField('work_experience', exp);
  };

  // Education
  const addEducation = () => {
    const edu = [...(resumeData.education || [])];
    edu.push({
      id: Date.now().toString(),
      institution: '',
      degree: '',
      field_of_study: '',
      location: '',
      start_date: '',
      end_date: '',
      gpa: '',
    });
    updateField('education', edu);
    if (!isOpen('education')) toggleSection('education');
  };

  const updateEducation = (index, key, value) => {
    const edu = [...resumeData.education];
    edu[index] = { ...edu[index], [key]: value };
    updateField('education', edu);
  };

  const removeEducation = (index) => {
    updateField('education', resumeData.education.filter((_, i) => i !== index));
  };

  // Skills
  const addSkill = () => {
    updateField('skills', [...(resumeData.skills || []), '']);
    if (!isOpen('skills')) toggleSection('skills');
  };

  const updateSkill = (index, value) => {
    const skills = [...resumeData.skills];
    skills[index] = value;
    updateField('skills', skills);
  };

  const removeSkill = (index) => {
    updateField('skills', resumeData.skills.filter((_, i) => i !== index));
  };

  // Projects
  const addProject = () => {
    const projects = [...(resumeData.projects || [])];
    projects.push({
      id: Date.now().toString(),
      name: '',
      description: '',
      technologies: '',
      url: '',
    });
    updateField('projects', projects);
    if (!isOpen('projects')) toggleSection('projects');
  };

  const updateProject = (index, key, value) => {
    const projects = [...resumeData.projects];
    projects[index] = { ...projects[index], [key]: value };
    updateField('projects', projects);
  };

  const removeProject = (index) => {
    updateField('projects', resumeData.projects.filter((_, i) => i !== index));
  };

  // Certifications
  const addCertification = () => {
    const certs = [...(resumeData.certifications || [])];
    certs.push({
      id: Date.now().toString(),
      name: '',
      issuer: '',
      date: '',
      url: '',
    });
    updateField('certifications', certs);
    if (!isOpen('certifications')) toggleSection('certifications');
  };

  const updateCertification = (index, key, value) => {
    const certs = [...resumeData.certifications];
    certs[index] = { ...certs[index], [key]: value };
    updateField('certifications', certs);
  };

  const removeCertification = (index) => {
    updateField('certifications', resumeData.certifications.filter((_, i) => i !== index));
  };

  // Languages
  const addLanguage = () => {
    const langs = [...(resumeData.languages || [])];
    langs.push({ name: '', proficiency: 'Professional' });
    updateField('languages', langs);
    if (!isOpen('languages')) toggleSection('languages');
  };

  const updateLanguage = (index, key, value) => {
    const langs = [...resumeData.languages];
    langs[index] = { ...langs[index], [key]: value };
    updateField('languages', langs);
  };

  const removeLanguage = (index) => {
    updateField('languages', resumeData.languages.filter((_, i) => i !== index));
  };

  // AI Assist Functions
  const handleAISummary = async () => {
    setAiLoading((prev) => ({ ...prev, summary: true }));
    try {
      const previous = resumeData.summary || '';
      const result = await generateSummary(resumeData, resumeData.personal_info?.job_title);
      updateField('summary', result.summary);
      setUndo((u) => ({ ...u, summary: previous }));
      toast.success('Summary written. Check it reads true for you.');
    } catch (err) {
      toast.error('Failed to generate summary');
    } finally {
      setAiLoading((prev) => ({ ...prev, summary: false }));
    }
  };

  const handleAIEnhance = async (index) => {
    const exp = resumeData.work_experience[index];
    if (!exp.position && !exp.company) {
      toast.error('Add position and company first');
      return;
    }
    setAiLoading((prev) => ({ ...prev, [`exp_${index}`]: true }));
    try {
      const previous = exp.description || [];
      const result = await enhanceExperience(exp);
      const updated = [...resumeData.work_experience];
      updated[index] = { ...updated[index], description: result.enhancedDescription };
      updateField('work_experience', updated);
      setUndo((u) => ({ ...u, [`exp_${index}`]: previous }));
      toast.success('Bullets rewritten. Check each one is true.');
    } catch (err) {
      toast.error('Failed to enhance experience');
    } finally {
      setAiLoading((prev) => ({ ...prev, [`exp_${index}`]: false }));
    }
  };

  const handleAISkills = async () => {
    const jobTitle = resumeData.personal_info?.job_title;
    if (!jobTitle) {
      toast.error('Add a job title in Personal Info first');
      return;
    }
    setAiLoading((prev) => ({ ...prev, skills: true }));
    try {
      const result = await suggestSkills(resumeData, `Looking for a ${jobTitle}`);
      const newSkills = [
        ...(result.suggestions?.technical || []),
        ...(result.suggestions?.soft || []),
      ];
      const existing = resumeData.skills || [];
      const unique = newSkills.filter(
        (s) => !existing.some((e) => e.toLowerCase() === s.toLowerCase())
      );
      if (unique.length > 0) {
        updateField('skills', [...existing, ...unique]);
        toast.success(`Added ${unique.length} skills!`);
      } else {
        toast.success('No new skills to suggest');
      }
    } catch (err) {
      toast.error('Failed to suggest skills');
    } finally {
      setAiLoading((prev) => ({ ...prev, skills: false }));
    }
  };

  return (
    <div className="resume-form">
      {SECTIONS.map(({ id, label, icon: Icon }) => (
        <div key={id} className={`form-section ${isOpen(id) ? 'is-open' : ''}`}>
          <button
            type="button"
            className="section-header"
            onClick={() => toggleSection(id)}
            aria-expanded={isOpen(id)}
            aria-controls={`section-${id}`}
          >
            <div className="section-header-left">
              <span className="section-icon"><Icon size={16} aria-hidden="true" /></span>
              <span className="section-label">{label}</span>
              {id === 'experience' && resumeData.work_experience?.length > 0 && (
                <span className="section-count">{resumeData.work_experience.length}</span>
              )}
              {id === 'education' && resumeData.education?.length > 0 && (
                <span className="section-count">{resumeData.education.length}</span>
              )}
              {id === 'skills' && resumeData.skills?.length > 0 && (
                <span className="section-count">{resumeData.skills.length}</span>
              )}
            </div>
            <span className="section-chevron">
              {isOpen(id) ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            </span>
          </button>

          {isOpen(id) && (
            <div className="section-content" id={`section-${id}`}>
              {/* Personal Info */}
              {id === 'personal' && (
                <div className="section-fields">
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label" htmlFor="pi-first-name">First Name</label>
                      <input id="pi-first-name" className="form-input" value={resumeData.personal_info?.first_name || ''} onChange={(e) => updatePersonal('first_name', e.target.value)} placeholder="John" />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="pi-last-name">Last Name</label>
                      <input id="pi-last-name" className="form-input" value={resumeData.personal_info?.last_name || ''} onChange={(e) => updatePersonal('last_name', e.target.value)} placeholder="Doe" />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="pi-job-title">Job Title</label>
                    <input id="pi-job-title" className="form-input" value={resumeData.personal_info?.job_title || ''} onChange={(e) => updatePersonal('job_title', e.target.value)} placeholder="Marketing Manager" />
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label" htmlFor="pi-email">Email</label>
                      <input id="pi-email" className="form-input" type="email" value={resumeData.personal_info?.email || ''} onChange={(e) => updatePersonal('email', e.target.value)} placeholder="john@example.com" />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="pi-phone">Phone</label>
                      <input id="pi-phone" className="form-input" value={resumeData.personal_info?.phone || ''} onChange={(e) => updatePersonal('phone', e.target.value)} placeholder="+1 (555) 000-0000" />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="pi-location">Location</label>
                    <input id="pi-location" className="form-input" value={resumeData.personal_info?.location || ''} onChange={(e) => updatePersonal('location', e.target.value)} placeholder="New York, NY" />
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label" htmlFor="pi-linkedin">LinkedIn</label>
                      <input id="pi-linkedin" className="form-input" value={resumeData.personal_info?.linkedin || ''} onChange={(e) => updatePersonal('linkedin', e.target.value)} placeholder="linkedin.com/in/johndoe" />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="pi-website">Website</label>
                      <input id="pi-website" className="form-input" value={resumeData.personal_info?.website || ''} onChange={(e) => updatePersonal('website', e.target.value)} placeholder="johndoe.com" />
                    </div>
                  </div>
                </div>
              )}

              {/* Summary */}
              {id === 'summary' && (
                <div className="section-fields">
                  <div className="form-group">
                    <div className="form-label-row">
                      <label className="form-label" htmlFor="sum-professional-summary">Professional Summary</label>
                      <button
                        className="btn btn-ai btn-sm"
                        onClick={handleAISummary}
                        data-loading={aiLoading.summary || undefined}
                        disabled={aiLoading.summary}
                      >
                        {aiLoading.summary ? <>Generating...</> : <><Sparkles size={12} /> AI Write</>}
                      </button>
                      {'summary' in undo && (
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            updateField('summary', undo.summary);
                            clearUndo('summary');
                          }}
                        >
                          Undo
                        </button>
                      )}
                    </div>
                    <textarea id="sum-professional-summary" aria-describedby="sum-count" className="form-textarea" rows={4} value={resumeData.summary || ''} onChange={(e) => updateSummary(e.target.value)} placeholder="Results-driven professional with 5+ years of experience delivering measurable results and leading teams..." />
                    <span className="form-hint" id="sum-count">{(resumeData.summary || '').length}/500 characters</span>
                  </div>
                </div>
              )}

              {/* Experience */}
              {id === 'experience' && (
                <div className="section-fields">
                  {(resumeData.work_experience || []).map((exp, i) => (
                    <div key={exp.id || i} className="repeater-item">
                      <div className="repeater-header">
                        <span className="repeater-title">{exp.position || exp.company || `Position ${i + 1}`}</span>
                        <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${exp.position || exp.company || `position ${i + 1}`}`} onClick={() => removeExperience(i)}><Trash2 size={14} aria-hidden="true" /></button>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`exp-${i}-position`}>Position</label>
                          <input id={`exp-${i}-position`} className="form-input" value={exp.position || ''} onChange={(e) => updateExperience(i, 'position', e.target.value)} placeholder="Marketing Manager" />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`exp-${i}-company`}>Company</label>
                          <input id={`exp-${i}-company`} className="form-input" value={exp.company || ''} onChange={(e) => updateExperience(i, 'company', e.target.value)} placeholder="Acme Inc." />
                        </div>
                      </div>
                      <div className="form-group">
                        <label className="form-label" htmlFor={`exp-${i}-location`}>Location</label>
                        <input id={`exp-${i}-location`} className="form-input" value={exp.location || ''} onChange={(e) => updateExperience(i, 'location', e.target.value)} placeholder="San Francisco, CA" />
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`exp-${i}-start-date`}>Start Date</label>
                          <input id={`exp-${i}-start-date`} className="form-input" type="month" value={exp.start_date || ''} onChange={(e) => updateExperience(i, 'start_date', e.target.value)} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`exp-${i}-end-date`}>End Date</label>
                          <input id={`exp-${i}-end-date`} className="form-input" type="month" value={exp.end_date || ''} onChange={(e) => updateExperience(i, 'end_date', e.target.value)} disabled={exp.current} />
                          <label className="checkbox-label">
                            <input type="checkbox" checked={exp.current || false} onChange={(e) => updateExperience(i, 'current', e.target.checked)} />
                            Currently working here
                          </label>
                        </div>
                      </div>
                      <div className="form-group">
                        <div className="form-label-row">
                          {/* A <span>, not a <label>: this names a list of
                              bullets rather than any one control. The group
                              below borrows it, and each bullet is named too. */}
                          <span className="form-label" id={`exp-${i}-bullets-label`}>Key Achievements</span>
                          <button
                            className="btn btn-ai btn-sm"
                            onClick={() => handleAIEnhance(i)}
                            data-loading={aiLoading[`exp_${i}`] || undefined}
                            disabled={aiLoading[`exp_${i}`]}
                          >
                            {aiLoading[`exp_${i}`] ? <>Enhancing...</> : <><Sparkles size={12} /> AI Enhance</>}
                          </button>
                          {`exp_${i}` in undo && (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                const exps = [...resumeData.work_experience];
                                exps[i] = { ...exps[i], description: undo[`exp_${i}`] };
                                updateField('work_experience', exps);
                                clearUndo(`exp_${i}`);
                              }}
                            >
                              Undo
                            </button>
                          )}
                        </div>
                        <div role="group" aria-labelledby={`exp-${i}-bullets-label`}>
                          {(exp.description || []).map((bullet, bi) => (
                            <div key={bi} className="bullet-row">
                              <span className="bullet-dot" />
                              <input className="form-input" aria-label={`Achievement ${bi + 1}`} value={bullet} onChange={(e) => updateBullet(i, bi, e.target.value)} placeholder="Led a team of 5 to deliver a 20% increase in..." />
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove achievement ${bi + 1}`} onClick={() => removeBullet(i, bi)}><Trash2 size={12} aria-hidden="true" /></button>
                            </div>
                          ))}
                        </div>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => addBullet(i)}><Plus size={14} aria-hidden="true" /> Add bullet</button>
                      </div>
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addExperience}><Plus size={14} aria-hidden="true" /> Add Experience</button>
                </div>
              )}

              {/* Education */}
              {id === 'education' && (
                <div className="section-fields">
                  {(resumeData.education || []).map((edu, i) => (
                    <div key={edu.id || i} className="repeater-item">
                      <div className="repeater-header">
                        <span className="repeater-title">{edu.institution || `Education ${i + 1}`}</span>
                        <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${edu.institution || `education ${i + 1}`}`} onClick={() => removeEducation(i)}><Trash2 size={14} aria-hidden="true" /></button>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`edu-${i}-institution`}>Institution</label>
                          <input id={`edu-${i}-institution`} className="form-input" value={edu.institution || ''} onChange={(e) => updateEducation(i, 'institution', e.target.value)} placeholder="University of Michigan" />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`edu-${i}-degree`}>Degree</label>
                          <input id={`edu-${i}-degree`} className="form-input" value={edu.degree || ''} onChange={(e) => updateEducation(i, 'degree', e.target.value)} placeholder="B.A. Business Administration" />
                        </div>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`edu-${i}-field-of-study`}>Field of Study</label>
                          <input id={`edu-${i}-field-of-study`} className="form-input" value={edu.field_of_study || ''} onChange={(e) => updateEducation(i, 'field_of_study', e.target.value)} placeholder="Business Administration" />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`edu-${i}-gpa`}>GPA</label>
                          <input id={`edu-${i}-gpa`} className="form-input" value={edu.gpa || ''} onChange={(e) => updateEducation(i, 'gpa', e.target.value)} placeholder="3.8" />
                        </div>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`edu-${i}-start-date`}>Start Date</label>
                          <input id={`edu-${i}-start-date`} className="form-input" type="month" value={edu.start_date || ''} onChange={(e) => updateEducation(i, 'start_date', e.target.value)} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`edu-${i}-end-date`}>End Date</label>
                          <input id={`edu-${i}-end-date`} className="form-input" type="month" value={edu.end_date || ''} onChange={(e) => updateEducation(i, 'end_date', e.target.value)} />
                        </div>
                      </div>
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addEducation}><Plus size={14} aria-hidden="true" /> Add Education</button>
                </div>
              )}

              {/* Skills */}
              {id === 'skills' && (
                <div className="section-fields">
                  <div className="skills-grid">
                    {(resumeData.skills || []).map((skill, i) => (
                      <div key={i} className="skill-tag-input">
                        <input className="form-input" aria-label={`Skill ${i + 1}`} value={skill} onChange={(e) => updateSkill(i, e.target.value)} placeholder="Communication, Leadership, etc." />
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove skill ${i + 1}`} onClick={() => removeSkill(i)}><Trash2 size={12} aria-hidden="true" /></button>
                      </div>
                    ))}
                  </div>
                  <div className="skills-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={addSkill}><Plus size={14} aria-hidden="true" /> Add Skill</button>
                    <button
                      className="btn btn-ai btn-sm"
                      onClick={handleAISkills}
                      data-loading={aiLoading.skills || undefined}
                      disabled={aiLoading.skills}
                    >
                      {aiLoading.skills ? <>Suggesting...</> : <><Sparkles size={12} /> AI Suggest Skills</>}
                    </button>
                  </div>
                </div>
              )}

              {/* Projects */}
              {id === 'projects' && (
                <div className="section-fields">
                  {(resumeData.projects || []).map((proj, i) => (
                    <div key={proj.id || i} className="repeater-item">
                      <div className="repeater-header">
                        <span className="repeater-title">{proj.name || `Project ${i + 1}`}</span>
                        <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${proj.name || `project ${i + 1}`}`} onClick={() => removeProject(i)}><Trash2 size={14} aria-hidden="true" /></button>
                      </div>
                      <div className="form-group">
                        <label className="form-label" htmlFor={`proj-${i}-project-name`}>Project Name</label>
                        <input id={`proj-${i}-project-name`} className="form-input" value={proj.name || ''} onChange={(e) => updateProject(i, 'name', e.target.value)} placeholder="My Project" />
                      </div>
                      <div className="form-group">
                        <label className="form-label" htmlFor={`proj-${i}-description`}>Description</label>
                        <textarea id={`proj-${i}-description`} className="form-textarea" rows={2} value={proj.description || ''} onChange={(e) => updateProject(i, 'description', e.target.value)} placeholder="Led an initiative that delivered..." />
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`proj-${i}-technologies`}>Technologies</label>
                          <input id={`proj-${i}-technologies`} className="form-input" value={proj.technologies || ''} onChange={(e) => updateProject(i, 'technologies', e.target.value)} placeholder="Tools, methods, or skills used" />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`proj-${i}-url`}>URL</label>
                          <input id={`proj-${i}-url`} className="form-input" value={proj.url || ''} onChange={(e) => updateProject(i, 'url', e.target.value)} placeholder="github.com/..." />
                        </div>
                      </div>
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addProject}><Plus size={14} aria-hidden="true" /> Add Project</button>
                </div>
              )}

              {/* Certifications */}
              {id === 'certifications' && (
                <div className="section-fields">
                  {(resumeData.certifications || []).map((cert, i) => (
                    <div key={cert.id || i} className="repeater-item">
                      <div className="repeater-header">
                        <span className="repeater-title">{cert.name || `Certification ${i + 1}`}</span>
                        <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${cert.name || `certification ${i + 1}`}`} onClick={() => removeCertification(i)}><Trash2 size={14} aria-hidden="true" /></button>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`cert-${i}-name`}>Name</label>
                          <input id={`cert-${i}-name`} className="form-input" value={cert.name || ''} onChange={(e) => updateCertification(i, 'name', e.target.value)} placeholder="Project Management Professional (PMP)" />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`cert-${i}-issuer`}>Issuer</label>
                          <input id={`cert-${i}-issuer`} className="form-input" value={cert.issuer || ''} onChange={(e) => updateCertification(i, 'issuer', e.target.value)} placeholder="Issuing organization" />
                        </div>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`cert-${i}-date`}>Date</label>
                          <input id={`cert-${i}-date`} className="form-input" type="month" value={cert.date || ''} onChange={(e) => updateCertification(i, 'date', e.target.value)} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`cert-${i}-url`}>URL</label>
                          <input id={`cert-${i}-url`} className="form-input" value={cert.url || ''} onChange={(e) => updateCertification(i, 'url', e.target.value)} placeholder="credential URL" />
                        </div>
                      </div>
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addCertification}><Plus size={14} aria-hidden="true" /> Add Certification</button>
                </div>
              )}

              {/* Languages */}
              {id === 'languages' && (
                <div className="section-fields">
                  {(resumeData.languages || []).map((lang, i) => (
                    <div key={i} className="repeater-item-inline">
                      <input className="form-input" aria-label={`Language ${i + 1}`} value={lang.name || ''} onChange={(e) => updateLanguage(i, 'name', e.target.value)} placeholder="English" />
                      <select className="form-select" aria-label={`Language ${i + 1} level`} value={lang.proficiency || 'Professional'} onChange={(e) => updateLanguage(i, 'proficiency', e.target.value)}>
                        <option value="Native">Native</option>
                        <option value="Fluent">Fluent</option>
                        <option value="Professional">Professional</option>
                        <option value="Intermediate">Intermediate</option>
                        <option value="Basic">Basic</option>
                      </select>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove language ${i + 1}`} onClick={() => removeLanguage(i)}><Trash2 size={12} aria-hidden="true" /></button>
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addLanguage}><Plus size={14} aria-hidden="true" /> Add Language</button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export default ResumeForm;
