const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const sqlite = require('../db/sqlite');
const redisQueue = require('../queue/redisQueue');

// POST /api/submit-feedback
router.post('/', async (req, res) => {
  try {
    const { name, category, rating, text } = req.body;

    if (!text || text.trim().length < 50) {
      return res.status(400).json({ error: 'Feedback text is required and must be at least 50 characters long.' });
    }

    const jobId = uuidv4();
    
    // Format descriptive source filename
    const ratingStars = '★'.repeat(Number(rating) || 5);
    const originalName = name && name.trim() 
      ? `Portal: ${name.trim()} (${category}) [${ratingStars}]` 
      : `Portal: Anonymous (${category}) [${ratingStars}]`;

    // Save submissions text to a text file in uploads so standard txt parser parses it
    const uploadsDir = path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filePath = path.join(uploadsDir, `submit-${jobId}.txt`);
    fs.writeFileSync(filePath, text, 'utf8');

    // Job configuration metadata
    const jobData = {
      jobId,
      filePath,
      fileType: 'form-submission', // Stored in DB as form-submission for frontend icons
      originalName,
      status: 'queued'
    };

    const job = sqlite.saveJob(jobId, jobData);

    // Queue job for parsing as txt
    await redisQueue.enqueue('sentiment_queue', {
      jobId,
      filePath,
      fileType: 'txt', // Worker sees 'txt' to read file successfully
      originalName,
      uploadedAt: job.uploadedAt
    });

    console.log(`[Submit API] Public portal feedback registered: Job ID ${jobId}`);

    return res.status(202).json({
      success: true,
      jobId,
      status: 'queued'
    });

  } catch (err) {
    console.error('[Submit API] Failed to submit feedback form:', err.message);
    return res.status(500).json({ error: `Feedback submission pipeline failed: ${err.message}` });
  }
});

module.exports = router;
