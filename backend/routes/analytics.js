const express = require('express');
const router = express.Router();
const store = require('../db/sqlite');

// GET /api/feedback - Retrieve all uploaded items
router.get('/feedback', (req, res) => {
  try {
    const feedbackList = store.getAllJobs();
    return res.json(feedbackList);
  } catch (err) {
    console.error('[Analytics API] Error fetching feedback list:', err.message);
    return res.status(500).json({ error: `Failed to retrieve feedback list: ${err.message}` });
  }
});

// GET /api/analytics - Get aggregated dashboard metrics
router.get('/analytics', (req, res) => {
  try {
    const stats = store.getAnalytics();
    return res.json(stats);
  } catch (err) {
    console.error('[Analytics API] Error compiling analytics metrics:', err.message);
    return res.status(500).json({ error: `Failed to compile analytics: ${err.message}` });
  }
});

// GET /api/status/:jobId - Track status of a single job
router.get('/status/:jobId', (req, res) => {
  try {
    const { jobId } = req.params;
    const job = store.getJob(jobId);
    
    if (!job) {
      return res.status(404).json({ error: `No analysis job found with ID "${jobId}"` });
    }
    
    return res.json({
      jobId: job.jobId,
      status: job.status,
      originalName: job.originalName,
      fileType: job.fileType,
      uploadedAt: job.uploadedAt,
      error: job.error || null,
      sentiment: job.sentiment || null,
      entities: job.entities || null,
      summary: job.summary || null,
      completedAt: job.completedAt || null,
      processingTime: job.processingTime || null,
      triggeredAlerts: job.triggeredAlerts || [],
      originalLanguage: job.originalLanguage || null,
      wasTranslated: job.wasTranslated || false
    });
  } catch (err) {
    console.error(`[Analytics API] Error checking status for ${req.params.jobId}:`, err.message);
    return res.status(500).json({ error: `Failed to check job status: ${err.message}` });
  }
});

// DELETE /api/feedback/:jobId - Delete feedback record
router.delete('/feedback/:jobId', (req, res) => {
  try {
    const { jobId } = req.params;
    const deleted = store.deleteJob(jobId);
    
    if (!deleted) {
      return res.status(404).json({ error: `No analysis job found with ID "${jobId}"` });
    }
    
    return res.json({ success: true, jobId });
  } catch (err) {
    console.error(`[Analytics API] Error deleting job ${req.params.jobId}:`, err.message);
    return res.status(500).json({ error: `Failed to delete feedback record: ${err.message}` });
  }
});

module.exports = router;
