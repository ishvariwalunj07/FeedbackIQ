require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

// Import routes
const uploadRouter = require('./routes/upload');
const analyticsRouter = require('./routes/analytics');
const chatRouter = require('./routes/chat');
const compareRouter = require('./routes/compare');
const submitRouter = require('./routes/submit');
const alertsRouter = require('./routes/alerts');

// Import worker modules
const sentimentWorker = require('./workers/sentimentWorker');
const summaryWorker = require('./workers/summaryWorker');

const app = express();
const PORT = process.env.PORT || 3001;

const { isRedisAvailable } = require('./queue/redisQueue');
const store = require('./db/sqlite');

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.json({
    redis: isRedisAvailable(),
    uptime: process.uptime(),
    jobCount: store.getAllJobs().length
  });
});

// Serve API Routes
app.use('/api/upload', uploadRouter);
app.use('/api/chat', chatRouter);
app.use('/api/compare', compareRouter);
app.use('/api/submit-feedback', submitRouter);
app.use('/api/alerts', alertsRouter);
app.use('/api', analyticsRouter); // mounts /api/feedback, /api/analytics, /api/status/:jobId

// Serve Frontend Static Files
app.use(express.static(path.join(__dirname, '../frontend')));

// Fallback to index.html for undefined routes
app.get('*', (req, res, next) => {
  // If it's an API request, let it go to 404
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Start workers on server startup
function startWorkers() {
  sentimentWorker.start().catch(err => {
    console.error('❌ Failed to launch Sentiment Worker:', err.message);
  });
  
  summaryWorker.start().catch(err => {
    console.error('❌ Failed to launch Summary Worker:', err.message);
  });
}

// Start Server
app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
  console.log(`📁 Static assets served from frontend/`);
  console.log(`====================================================`);
  
  startWorkers();
});
