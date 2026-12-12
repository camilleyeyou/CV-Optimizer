const multer = require('multer');
const atsService = require('../services/atsService');
const logger = require('../logger');

// Log the real cause (these catches used to swallow it, leaving production
// 500s undiagnosable) and tell the user when the AI provider is the problem
// rather than their file.
function handleAtsError(res, error, action, fallback) {
  const status = error?.status;
  logger.error(
    { status, code: error?.code, type: error?.type, err: error?.message, action },
    'ATS request failed'
  );
  if (status === 429 || status === 401 || status === 403) {
    return res.status(503).json({
      error: 'The AI service is unavailable right now. Please try again shortly.',
    });
  }
  return res.status(500).json({ error: fallback });
}

// Configure multer for PDF uploads (in memory)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  },
}).single('resume');

const MAX_RESUME_TEXT_LENGTH = 50000; // ~50k chars is more than enough for any resume

const analyzeResume = async (req, res) => {
  upload(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: 'File too large. Max 5MB.' });
      }
      return res.status(400).json({ error: err.message });
    }

    try {
      const { jobTitle, jobDescription } = req.body;

      if (!req.file) {
        return res.status(400).json({ error: 'Please upload a PDF resume.' });
      }

      if (!jobTitle || typeof jobTitle !== 'string' || jobTitle.trim().length < 2) {
        return res.status(400).json({ error: 'Job title is required (at least 2 characters).' });
      }

      if (jobDescription && typeof jobDescription === 'string' && jobDescription.length > 10000) {
        return res.status(400).json({ error: 'Job description is too long (max 10000 characters).' });
      }

      // Extract text from PDF
      const resumeText = await atsService.extractTextFromPDF(req.file.buffer);

      if (!resumeText || resumeText.length < 50) {
        return res.status(400).json({
          error: 'Could not extract enough text from the PDF. Make sure it is not a scanned image.',
        });
      }

      // Truncate excessively long text to prevent API abuse
      const truncatedText = resumeText.slice(0, MAX_RESUME_TEXT_LENGTH);

      // Analyze with OpenAI
      const analysis = await atsService.analyzeATS(truncatedText, jobTitle.trim(), (jobDescription || '').trim());

      res.json(analysis);
    } catch (error) {
      handleAtsError(res, error, 'analyze', 'Failed to analyze resume. Please try again.');
    }
  });
};

const optimizeResume = async (req, res) => {
  upload(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: 'File too large. Max 5MB.' });
      }
      return res.status(400).json({ error: err.message });
    }

    try {
      const { jobTitle, jobDescription, atsResults } = req.body;

      if (!req.file) {
        return res.status(400).json({ error: 'Please upload a PDF resume.' });
      }

      if (!jobTitle || typeof jobTitle !== 'string' || jobTitle.trim().length < 2) {
        return res.status(400).json({ error: 'Job title is required (at least 2 characters).' });
      }

      if (jobDescription && typeof jobDescription === 'string' && jobDescription.length > 10000) {
        return res.status(400).json({ error: 'Job description is too long (max 10000 characters).' });
      }

      const resumeText = await atsService.extractTextFromPDF(req.file.buffer);

      if (!resumeText || resumeText.length < 50) {
        return res.status(400).json({
          error: 'Could not extract enough text from the PDF. Make sure it is not a scanned image.',
        });
      }

      const truncatedText = resumeText.slice(0, MAX_RESUME_TEXT_LENGTH);

      // Parse atsResults if it's a string (from FormData)
      let parsedAtsResults = null;
      if (atsResults) {
        try {
          parsedAtsResults = typeof atsResults === 'string' ? JSON.parse(atsResults) : atsResults;
        } catch {
          // Ignore invalid ATS results — optimization still works without them
        }
      }

      const optimized = await atsService.optimizeResume(
        truncatedText,
        jobTitle.trim(),
        (jobDescription || '').trim(),
        parsedAtsResults
      );

      res.json(optimized);
    } catch (error) {
      handleAtsError(res, error, 'optimize', 'Failed to optimize resume. Please try again.');
    }
  });
};

const parseResume = async (req, res) => {
  upload(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: 'File too large. Max 5MB.' });
      }
      return res.status(400).json({ error: err.message });
    }

    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Please upload a PDF resume.' });
      }

      const resumeText = await atsService.extractTextFromPDF(req.file.buffer);

      if (!resumeText || resumeText.length < 50) {
        return res.status(400).json({
          error: 'Could not extract enough text from the PDF. Make sure it is not a scanned image.',
        });
      }

      const truncatedText = resumeText.slice(0, MAX_RESUME_TEXT_LENGTH);
      const source = req.body.source || 'resume';
      const parsed = await atsService.parseResumeToJSON(truncatedText, source);

      res.json(parsed);
    } catch (error) {
      handleAtsError(res, error, 'parse', 'Failed to parse resume. Please try again.');
    }
  });
};

const quickScore = async (req, res) => {
  try {
    const { resumeData, jobTitle, jobDescription } = req.body;

    if (!resumeData || typeof resumeData !== 'object') {
      return res.status(400).json({ error: 'Resume data is required.' });
    }
    if (!jobTitle || typeof jobTitle !== 'string' || jobTitle.trim().length < 2) {
      return res.status(400).json({ error: 'Job title is required.' });
    }

    const result = await atsService.quickScore(resumeData, jobTitle.trim(), (jobDescription || '').trim());
    res.json(result);
  } catch (error) {
    handleAtsError(res, error, 'score', 'Failed to score resume.');
  }
};

// Sane upper bounds for the unauthenticated endpoint — reject (not truncate)
// oversized inputs before any scoring work happens.
const PUBLIC_MAX_RESUME_CHARS = 15000;
const PUBLIC_MAX_JOB_TITLE_CHARS = 200;

const publicQuickScore = async (req, res) => {
  try {
    const { resumeText, jobTitle } = req.body;

    if (!resumeText || typeof resumeText !== 'string' || resumeText.trim().length < 50) {
      return res.status(400).json({ error: 'Resume text is required (at least 50 characters).' });
    }
    if (resumeText.length > PUBLIC_MAX_RESUME_CHARS) {
      return res.status(400).json({ error: `Resume text is too long (max ${PUBLIC_MAX_RESUME_CHARS} characters).` });
    }
    if (!jobTitle || typeof jobTitle !== 'string' || jobTitle.trim().length < 2) {
      return res.status(400).json({ error: 'Job title is required.' });
    }
    if (jobTitle.length > PUBLIC_MAX_JOB_TITLE_CHARS) {
      return res.status(400).json({ error: `Job title is too long (max ${PUBLIC_MAX_JOB_TITLE_CHARS} characters).` });
    }

    // All validation + rate-limit checks have passed before we do any work.
    const result = await atsService.quickScoreFromText(resumeText, jobTitle.trim());
    res.json(result);
  } catch (error) {
    handleAtsError(res, error, 'score', 'Failed to score resume.');
  }
};

module.exports = { analyzeResume, optimizeResume, parseResume, quickScore, publicQuickScore };
