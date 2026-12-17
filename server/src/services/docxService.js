const {
  Document,
  Paragraph,
  TextRun,
  ExternalHyperlink,
  AlignmentType,
  TabStopType,
  Packer,
  BorderStyle,
  ShadingType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  TableLayoutType,
  VerticalAlign,
  CarriageReturn,
} = require('docx');
const {
  getTemplate, getPage, getLayout, getType, getSeparators,
} = require('../templateRegistry');
const { normalizeResume } = require('./resumeNormalizer');
const pdfService = require('./pdfService');

/** A link only when the value is a real web address, not a bare word like "LinkedIn". */
function webHref(value) {
  const raw = String(value || '').trim();
  const full = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(full);
    return u.hostname.includes('.') ? u.href : null;
  } catch {
    return null;
  }
}


// Word cannot embed the PDF's Noto faces, so each family maps to a font every
// copy of Word and Google Docs has, with the same serif/sans character.
const WORD_FONT = { sans: 'Calibri', serif: 'Cambria' };
const SIDEBAR_SECTIONS = ['skills', 'languages'];
const PAGE = getPage();
const SEP = getSeparators();

const tw = (pt) => Math.round(pt * 20); // points -> twentieths of a point
const hp = (pt) => Math.round(pt * 2); // points -> half-points (font size)
const hex = (c) => String(c || '').replace('#', '').toUpperCase();
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = {
  top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE,
};
const NO_CELL_BORDERS = {
  top: NONE, bottom: NONE, left: NONE, right: NONE,
};

/**
 * Word export.
 *
 * It used to render every template as the same centred, single-column
 * document: a sidebar or header-band template downloaded as Word looked
 * nothing like its preview or PDF. It now follows the template's archetype -
 * a shaded sidebar column, a coloured header band, left or centred header -
 * and its section-title and skills styles, with sizes and colours taken from
 * the same registry type scale the PDF uses. Layout is built from tables and
 * paragraph borders only, so it opens cleanly in Word, Google Docs and Pages
 * and stays readable by applicant tracking systems.
 */
class DocxService {
  async generate(rawResume, template) {
    const resume = normalizeResume(rawResume);
    const spec = getTemplate(template);
    const layout = getLayout(spec.archetype);
    const t = this._theme(spec);

    const m = layout.margins;
    // The header band and the sidebar run to the sheet edge in the PDF. Word
    // cannot bleed a table past the margin, so those two use a slim margin and
    // carry their own padding inside the coloured cells.
    const bleed = spec.archetype === 'sidebar' || spec.archetype === 'header-band';
    const margins = bleed
      ? { top: 24, bottom: 24, left: 24, right: 24 }
      : { top: m.top, bottom: m.bottom, left: m.left, right: m.right };
    const contentW = PAGE.width - margins.left - margins.right;

    let children;
    if (spec.archetype === 'sidebar') {
      // Move the same overflowing skills and languages out of the sidebar as
      // the PDF does, so both downloads match.
      const spill = pdfService.sidebarSpill(resume, template);
      children = this._sidebarLayout(resume, spec, t, layout, contentW, spill);
    } else if (spec.archetype === 'header-band') {
      children = this._bandLayout(resume, spec, t, contentW);
    } else {
      const align = spec.archetype === 'classic-centered' ? AlignmentType.CENTER : AlignmentType.LEFT;
      children = [
        ...this._header(resume.personal_info, t, { align, width: contentW }),
        ...spec.sectionOrder.flatMap((key) => this._section(key, resume, t, contentW)),
      ];
    }

    const p = resume.personal_info;
    const doc = new Document({
      creator: 'CV Optimizer',
      title: `${p.first_name} ${p.last_name} - Resume`.trim(),
      styles: {
        default: {
          document: { run: { font: t.bodyFont, size: hp(10), color: t.text } },
        },
      },
      sections: [{
        properties: {
          page: {
            size: { width: tw(PAGE.width), height: tw(PAGE.height) },
            margin: {
              top: tw(margins.top), bottom: tw(margins.bottom),
              left: tw(margins.left), right: tw(margins.right),
              header: 0, footer: 0,
            },
          },
        },
        children,
      }],
    });

    return Packer.toBuffer(doc);
  }

  // ---- Theme and type -----------------------------------------------------
  _theme(spec) {
    const palette = {
      accent: spec.accent || '#2563eb',
      accent2: spec.accent2 || spec.accent || '#2563eb',
      sidebarBg: spec.sidebarBg || spec.accent || '#1d4ed8',
      sidebarText: spec.sidebarText || '#ffffff',
      name: '#111827',
      text: '#374151',
      muted: '#6b7280',
    };
    return {
      palette,
      accent: hex(palette.accent),
      name: hex(palette.name),
      text: hex(palette.text),
      muted: hex(palette.muted),
      sidebarBg: hex(palette.sidebarBg),
      sidebarText: hex(palette.sidebarText),
      headingFont: WORD_FONT[spec.headingFamily] || WORD_FONT.sans,
      bodyFont: WORD_FONT[spec.fontFamily] || WORD_FONT.sans,
      sectionTitle: spec.sectionTitle || 'underline',
      skillsStyle: spec.skillsStyle || 'tags',
      sectionLabels: spec.sectionLabels || {},
      headerRule: spec.headerRule !== false,
      compact: spec.archetype === 'compact',
    };
  }

  /** TextRun options for a registry type role, with optional overrides. */
  _run(role, t, text, over = {}) {
    let r = role;
    if (t.compact && getTypeSafe(`${role}Compact`)) r = `${role}Compact`;
    const s = getType(r, t.palette);
    const font = s.family === 'heading' ? t.headingFont : t.bodyFont;
    // Word ignores a newline inside run text, so a summary typed on several
    // lines would come out as one block. Turn each newline into a line break,
    // as the PDF and the preview show it.
    const str = String(text ?? '');
    const content = str.includes('\n')
      ? { children: str.split('\n').flatMap((line, i) => (i ? [new CarriageReturn(), line] : [line])) }
      : { text: str };
    return new TextRun({
      ...content,
      font,
      // Calibri sets visibly smaller than the PDF's Noto Sans at the same
      // point size; this keeps the Word file reading at the same size.
      size: hp(s.size * (font === WORD_FONT.sans ? 1.08 : 1)),
      bold: s.weight === 'bold',
      italics: s.style === 'italic',
      color: hex(s.color),
      ...(s.letterSpacing ? { characterSpacing: tw(s.letterSpacing) } : {}),
      ...over,
    });
  }

  // ---- Header -------------------------------------------------------------
  _contactItems(p) {
    const items = [];
    if (p.email) items.push({ label: p.email, url: `mailto:${p.email}` });
    if (p.phone) items.push({ label: p.phone });
    if (p.location) items.push({ label: p.location });
    if (p.linkedin) {
      const url = webHref(p.linkedin);
      items.push({ label: p.linkedin, url });
    }
    if (p.website) {
      const url = webHref(p.website);
      items.push({ label: p.website, url });
    }
    return items;
  }

  _contactRuns(items, t, color, sep = '   |   ') {
    const runs = [];
    items.forEach((item, i) => {
      if (i) runs.push(this._run('contact', t, sep, { color }));
      const run = this._run('contact', t, item.label, { color });
      runs.push(item.url ? new ExternalHyperlink({ link: item.url, children: [run] }) : run);
    });
    return runs;
  }

  _header(p, t, { align, width }) {
    const name = `${p.first_name} ${p.last_name}`.trim() || 'Your Name';
    const out = [new Paragraph({
      alignment: align,
      spacing: { after: 20 },
      children: [this._run('name', t, name)],
    })];
    if (p.job_title) {
      out.push(new Paragraph({
        alignment: align,
        spacing: { after: 80 },
        children: [this._run('jobTitle', t, p.job_title)],
      }));
    }
    const items = this._contactItems(p);
    const rule = t.headerRule
      ? { bottom: { style: BorderStyle.SINGLE, size: 12, color: t.accent, space: 8 } }
      : undefined;
    out.push(new Paragraph({
      alignment: align,
      spacing: { after: 240 },
      border: rule,
      children: items.length ? this._contactRuns(items, t, t.muted) : [],
    }));
    void width;
    return out;
  }

  // ---- Archetype layouts --------------------------------------------------
  _bandLayout(resume, spec, t, contentW) {
    const p = resume.personal_info;
    const name = `${p.first_name} ${p.last_name}`.trim() || 'Your Name';
    const fill = t.accent;
    const items = this._contactItems(p);
    const bandChildren = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [this._run('name', t, name, { color: t.sidebarText })],
      }),
    ];
    if (p.job_title) {
      bandChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [this._run('jobTitle', t, p.job_title, { color: t.sidebarText })],
      }));
    }
    if (items.length) {
      bandChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        children: this._contactRuns(items, t, t.sidebarText),
      }));
    }

    const band = new Table({
      width: { size: tw(contentW), type: WidthType.DXA },
      columnWidths: [tw(contentW)],
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: [new TableRow({
        children: [new TableCell({
          width: { size: tw(contentW), type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill },
          borders: NO_CELL_BORDERS,
          margins: {
            top: tw(26), bottom: tw(20), left: tw(24), right: tw(24),
          },
          children: bandChildren,
        })],
      })],
    });

    // Body sits inside the band's side padding, like the PDF's margins.
    const pad = 24;
    const body = spec.sectionOrder.flatMap((key) => this._section(key, resume, t, contentW - pad * 2, pad));
    return [band, new Paragraph({ spacing: { after: 120 }, children: [] }), ...body];
  }

  _sidebarLayout(resume, spec, t, layout, contentW, spill = {}) {
    const p = resume.personal_info;
    const name = `${p.first_name} ${p.last_name}`.trim() || 'Your Name';
    // Same proportion of the sheet as the PDF's sidebar band.
    const sideW = Math.round(contentW * (layout.sidebarWidth / PAGE.width));
    const mainW = contentW - sideW;
    const sidePad = 14;
    const mainPad = 16;
    const color = t.sidebarText;

    const side = [
      new Paragraph({ spacing: { after: 40 }, children: [this._run('sidebarName', t, name)] }),
    ];
    if (p.job_title) {
      side.push(new Paragraph({ spacing: { after: 160 }, children: [this._run('sidebarJobTitle', t, p.job_title)] }));
    }
    this._contactItems(p).forEach((item) => {
      const run = this._run('sidebarContact', t, item.label);
      side.push(new Paragraph({
        spacing: { after: 60 },
        children: [item.url ? new ExternalHyperlink({ link: item.url, children: [run] }) : run],
      }));
    });

    const sideTitle = (text) => new Paragraph({
      spacing: { before: 220, after: 80 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color, space: 2 } },
      children: [this._run('sidebarSectionTitle', t, text.toUpperCase())],
    });
    // The PDF spills a tail of each list (once one item spills, the rest do).
    const keep = (list, key) => list.slice(0, list.length - (spill[key] || []).length);
    const sideSkills = keep(resume.skills, 'skills');
    const sideLangs = keep(resume.languages, 'languages');
    const sideKeys = spec.sectionOrder.filter((k) => SIDEBAR_SECTIONS.includes(k));
    sideKeys.forEach((key) => {
      if (key === 'skills' && sideSkills.length) {
        side.push(sideTitle(t.sectionLabels.skills || 'Skills'));
        sideSkills.forEach((s) => side.push(new Paragraph({
          spacing: { after: 40 }, children: [this._run('sidebarItem', t, s)],
        })));
      }
      if (key === 'languages' && sideLangs.length) {
        side.push(sideTitle(t.sectionLabels.languages || 'Languages'));
        sideLangs.forEach((l) => side.push(new Paragraph({
          spacing: { after: 40 },
          children: [this._run('sidebarItem', t, l.proficiency ? `${l.name} (${l.proficiency})` : l.name)],
        })));
      }
    });

    const innerMain = mainW - mainPad * 2;
    const main = spec.sectionOrder
      .filter((k) => !SIDEBAR_SECTIONS.includes(k))
      .flatMap((key) => this._section(key, resume, t, innerMain));
    // Sidebar items that do not fit continue in the main column, as in the PDF.
    sideKeys.forEach((key) => {
      const items = spill[key] || [];
      if (!items.length) return;
      const title = key === 'skills' ? 'Additional Skills' : 'Additional Languages';
      main.push(...this._section(key, { ...resume, [key]: items },
        { ...t, sectionLabels: { ...t.sectionLabels, [key]: title } }, innerMain));
    });
    if (!main.length) main.push(new Paragraph({ children: [] }));

    return [new Table({
      width: { size: tw(contentW), type: WidthType.DXA },
      columnWidths: [tw(sideW), tw(mainW)],
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: [new TableRow({
        children: [
          new TableCell({
            width: { size: tw(sideW), type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: t.sidebarBg },
            borders: NO_CELL_BORDERS,
            verticalAlign: VerticalAlign.TOP,
            margins: {
              top: tw(18), bottom: tw(18), left: tw(sidePad), right: tw(sidePad),
            },
            children: side,
          }),
          new TableCell({
            width: { size: tw(mainW), type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            verticalAlign: VerticalAlign.TOP,
            margins: {
              top: tw(12), bottom: tw(12), left: tw(mainPad), right: tw(mainPad / 2),
            },
            children: main,
          }),
        ],
      })],
    })];
  }

  // ---- Section titles -----------------------------------------------------
  _sectionTitle(text, t, indent = 0) {
    const style = t.sectionTitle;
    const smallcaps = style === 'smallcaps';
    const label = smallcaps ? text.replace(/\b\w/g, (c) => c.toUpperCase()) : text.toUpperCase();
    const base = {
      spacing: { before: 200, after: 100 },
      keepNext: true,
      indent: indent ? { left: tw(indent), right: tw(indent) } : undefined,
    };
    const thin = (color) => ({ bottom: { style: BorderStyle.SINGLE, size: 4, color, space: 3 } });

    switch (style) {
      case 'pill':
        return new Paragraph({
          ...base,
          children: [this._run('sectionTitlePill', t, `  ${label}  `, {
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: t.accent },
          })],
        });
      case 'bar':
        return new Paragraph({
          ...base,
          border: { left: { style: BorderStyle.SINGLE, size: 24, color: t.accent, space: 6 } },
          children: [this._run('sectionTitle', t, label)],
        });
      case 'bracket':
        return new Paragraph({
          ...base,
          border: thin('D1D5DB'),
          children: [
            this._run('sectionTitle', t, '# ', { color: t.accent }),
            this._run('sectionTitle', t, label),
          ],
        });
      case 'smallcaps':
        return new Paragraph({
          ...base,
          border: thin(t.accent),
          children: [this._run('sectionTitleSmallcaps', t, label, { smallCaps: true })],
        });
      case 'rule':
        return new Paragraph({ ...base, border: thin('D1D5DB'), children: [this._run('sectionTitle', t, label)] });
      case 'plain':
        return new Paragraph({ ...base, children: [this._run('sectionTitle', t, label)] });
      case 'underline':
      default:
        return new Paragraph({
          ...base,
          border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: t.accent, space: 3 } },
          children: [this._run('sectionTitle', t, label, { color: t.accent })],
        });
    }
  }

  // ---- Body sections ------------------------------------------------------
  /**
   * Paragraphs for one section, or [] when the resume has nothing for it.
   * Order (sectionOrder) and headings (sectionLabels) come from the template,
   * as in the PDF and the preview. `width` is the text width in points, used
   * for the right-aligned date tab; `indent` insets the block (header band).
   */
  _section(key, r, t, width, indent = 0) {
    const label = (fallback) => t.sectionLabels[key] || fallback;
    const ind = indent ? { left: tw(indent), right: tw(indent) } : undefined;
    const P = (opts) => new Paragraph({ ...opts, indent: opts.indent || ind });
    const dated = (titleRuns, date, before = 120) => P({
      spacing: { before, after: 20 },
      keepNext: true,
      tabStops: [{ type: TabStopType.RIGHT, position: tw(width) }],
      children: [...titleRuns, ...(date ? [new TextRun({ text: '\t' }), this._run('entryDate', t, date)] : [])],
    });
    const out = [];

    switch (key) {
      case 'summary':
        if (r.summary) {
          out.push(this._sectionTitle(label('Professional Summary'), t, indent));
          out.push(P({ spacing: { after: 80, line: 276 }, children: [this._run('summary', t, r.summary)] }));
        }
        break;

      case 'experience':
        if (r.work_experience.length) {
          out.push(this._sectionTitle(label('Experience'), t, indent));
          r.work_experience.forEach((exp, i) => {
            const title = exp.company ? `${exp.position}${SEP.entryTitle}${exp.company}` : exp.position;
            out.push(dated([this._run('entryTitle', t, title)],
              this._formatDateRange(exp.start_date, exp.end_date, exp.current), i ? 160 : 40));
            if (exp.location) {
              out.push(P({ spacing: { after: 40 }, keepNext: true, children: [this._run('entryLocation', t, exp.location)] }));
            }
            exp.description.forEach((b) => out.push(new Paragraph({
              bullet: { level: 0 },
              spacing: { after: 30 },
              indent: { left: tw(indent + 14), hanging: tw(10), right: indent ? tw(indent) : undefined },
              children: [this._run('bullet', t, b)],
            })));
          });
        }
        break;

      case 'education':
        if (r.education.length) {
          out.push(this._sectionTitle(label('Education'), t, indent));
          r.education.forEach((edu, i) => {
            const title = edu.field_of_study ? `${edu.degree} in ${edu.field_of_study}` : edu.degree;
            out.push(dated([this._run('entryTitle', t, title)],
              this._formatDateRange(edu.start_date, edu.end_date), i ? 120 : 40));
            const meta = [edu.institution, edu.gpa ? `GPA: ${edu.gpa}` : ''].filter(Boolean).join(SEP.educationMeta);
            if (meta) out.push(P({ spacing: { after: 40 }, children: [this._run('educationMeta', t, meta)] }));
          });
        }
        break;

      case 'skills':
        if (r.skills.length) {
          out.push(this._sectionTitle(label('Skills'), t, indent));
          out.push(this._skills(r.skills, t, P));
        }
        break;

      case 'projects':
        if (r.projects.length) {
          out.push(this._sectionTitle(label('Projects'), t, indent));
          r.projects.forEach((proj, i) => {
            out.push(P({
              spacing: { before: i ? 120 : 40, after: 20 },
              keepNext: true,
              children: [this._run('projectName', t, proj.name)],
            }));
            if (proj.url) {
              const url = webHref(proj.url);
              // Printed as typed: recruiters and ATS parsers read the text, not the link.
              const run = this._run('projectUrl', t, proj.url);
              out.push(P({
                spacing: { after: 20 },
                children: [url ? new ExternalHyperlink({ link: url, children: [run] }) : run],
              }));
            }
            if (proj.description) out.push(P({ spacing: { after: 20 }, children: [this._run('projectDescription', t, proj.description)] }));
            if (proj.technologies) out.push(P({ spacing: { after: 20 }, children: [this._run('projectTech', t, `Tech: ${proj.technologies}`)] }));
          });
        }
        break;

      case 'certifications':
        if (r.certifications.length) {
          out.push(this._sectionTitle(label('Certifications'), t, indent));
          r.certifications.forEach((c) => {
            out.push(dated([
              this._run('certName', t, c.name),
              ...(c.issuer ? [this._run('certIssuer', t, `${SEP.certIssuer}${c.issuer}`)] : []),
            ], this._formatDate(c.date), 60));
          });
        }
        break;

      case 'languages':
        if (r.languages.length) {
          out.push(this._sectionTitle(label('Languages'), t, indent));
          const text = r.languages
            .map((l) => (l.proficiency ? `${l.name} (${l.proficiency})` : l.name))
            .join(SEP.languages);
          out.push(P({ spacing: { after: 60 }, children: [this._run('languages', t, text)] }));
        }
        break;

      default:
        break;
    }
    return out;
  }

  _skills(skills, t, P) {
    if (t.skillsStyle === 'inline') {
      return P({ spacing: { after: 60, line: 276 }, children: [this._run('skillsInline', t, skills.join(SEP.inlineSkills))] });
    }
    // Tags and chips: each skill a shaded run, so it still reads as plain text
    // to an applicant tracking system. Chips ('bars') carry the accent tint.
    const fill = t.skillsStyle === 'bars' ? tint(t.accent, 0.14) : 'F3F4F6';
    const runs = [];
    skills.forEach((s, i) => {
      if (i) runs.push(this._run('skillTag', t, '  '));
      runs.push(this._run('skillTag', t, `\u00a0${s}\u00a0`, {
        shading: { type: ShadingType.CLEAR, color: 'auto', fill },
      }));
    });
    return P({ spacing: { after: 60, line: 340 }, children: runs });
  }

  _formatDate(d) {
    if (!d) return '';
    const [year, month] = String(d).split('-');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const name = months[parseInt(month, 10) - 1];
    return name ? `${name} ${year}` : `${year}`;
  }

  _formatDateRange(start, end, current) {
    const s = this._formatDate(start);
    const e = current ? 'Present' : this._formatDate(end);
    if (!s && !e) return '';
    if (!s) return e;
    if (!e) return s;
    return `${s} - ${e}`;
  }


  async generateCoverLetter({ coverLetterText, personalInfo, companyName, jobTitle }) {
    const p = personalInfo || {};
    const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
    const sections = [];

    // Sender name
    if (name) {
      sections.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({ text: name, bold: true, size: 28, font: 'Calibri' }),
          ],
        })
      );
    }

    // Contact info
    const contacts = [p.email, p.phone, p.location].filter(Boolean);
    if (contacts.length > 0) {
      sections.push(
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: contacts.join('  |  '), size: 18, color: '666666', font: 'Calibri' }),
          ],
        })
      );
    }

    // Date
    const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    sections.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({ text: date, size: 20, color: '555555', font: 'Calibri' }),
        ],
      })
    );

    // Company and job title
    if (companyName) {
      sections.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({ text: companyName, size: 20, font: 'Calibri' }),
          ],
        })
      );
    }
    if (jobTitle) {
      sections.push(
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: `Re: ${jobTitle}`, size: 20, font: 'Calibri' }),
          ],
        })
      );
    }

    // Body paragraphs
    const paragraphs = coverLetterText.split('\n').filter((t) => t.trim());
    paragraphs.forEach((para) => {
      sections.push(
        new Paragraph({
          spacing: { after: 160 },
          children: [
            new TextRun({ text: para.trim(), size: 21, font: 'Calibri' }),
          ],
        })
      );
    });

    const doc = new Document({
      sections: [{
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: sections,
      }],
    });

    return Packer.toBuffer(doc);
  }
}

function getTypeSafe(role) {
  try { return getType(role); } catch { return null; }
}

/** Mix a hex colour with white; `amount` is the share of the colour kept. */
function tint(hexColor, amount) {
  const n = parseInt(hexColor, 16);
  const mix = (c) => Math.round(255 - (255 - c) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
}

module.exports = new DocxService();
