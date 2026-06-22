const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const store = require('../db/sqlite');
const redisQueue = require('../queue/redisQueue');

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, `file-${uniqueSuffix}${ext}`);
  }
});

// File Type Filter
const allowedExtensions = ['.txt', '.pdf', '.docx', '.mp3', '.wav', '.json', '.csv'];

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`Unsupported file type: "${ext}". Supported formats: ${allowedExtensions.join(', ')}`), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 15 * 1024 * 1024 } // Limit: 15MB
});

// POST /api/upload
router.post('/', (req, res) => {
  // Use multer single upload handler with error catching
  upload.single('file')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file provided. Please upload a valid file.' });
    }

    const jobId = uuidv4();
    const filePath = req.file.path;
    const fileType = path.extname(req.file.originalname).toLowerCase();
    const originalName = req.file.originalname;

    const jobData = {
      jobId,
      filePath,
      fileType,
      originalName,
      status: 'queued'
    };

    // Save job structure to the in-memory database store
    const job = store.saveJob(jobId, jobData);

    try {
      // Enqueue to background processing pipeline
      await redisQueue.enqueue('sentiment_queue', {
        jobId,
        filePath,
        fileType,
        originalName,
        uploadedAt: job.uploadedAt
      });

      return res.status(202).json({
        jobId,
        status: 'queued',
        originalName,
        uploadedAt: job.uploadedAt
      });
    } catch (enqueueErr) {
      console.error(`[Upload API] Failed to enqueue job ${jobId}:`, enqueueErr.message);
      store.updateJob(jobId, {
        status: 'failed',
        error: `Pipeline queuing failed: ${enqueueErr.message}`
      });
      return res.status(500).json({
        error: `Could not schedule processing: ${enqueueErr.message}`,
        jobId
      });
    }
  });
});

module.exports = router;
