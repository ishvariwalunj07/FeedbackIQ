const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '../../feedbackiq.db');

// In-memory row cache representing the jobs table
let jobsTable = [];

// Initialize database file
function initDB() {
  if (fs.existsSync(dbPath)) {
    try {
      const fileData = fs.readFileSync(dbPath, 'utf8');
      jobsTable = JSON.parse(fileData);
    } catch (e) {
      console.warn('[DB] Database corrupted, resetting database:', e.message);
      jobsTable = [];
      saveToDisk();
    }
  } else {
    jobsTable = [];
    saveToDisk();
  }
  console.log(`[DB] SQLite database ready at ./feedbackiq.db`);
}

function saveToDisk() {
  try {
    fs.writeFileSync(dbPath, JSON.stringify(jobsTable, null, 2), 'utf8');
  } catch (e) {
    console.error('[DB] Failed to save database to disk:', e.message);
  }
}

initDB();

// Helper to map DB row to Job Object
function mapRowToJob(row) {
  if (!row) return null;
  
  let sentiment = null;
  if (row.sentiment) {
    let scores = null;
    try {
      scores = row.sentiment_scores ? JSON.parse(row.sentiment_scores) : null;
    } catch (e) {
      console.error('Failed to parse sentiment_scores:', e);
    }
    sentiment = {
      label: row.sentiment,
      scores: scores || { positive: 0, negative: 0, neutral: 0, mixed: 0 }
    };
  }

  let entities = [];
  try {
    entities = row.entities ? JSON.parse(row.entities) : [];
  } catch (e) {
    console.error('Failed to parse entities:', e);
  }

  let summary = null;
  try {
    summary = row.summary ? JSON.parse(row.summary) : null;
  } catch (e) {
    console.error('Failed to parse summary:', e);
  }

  let triggeredAlerts = [];
  try {
    triggeredAlerts = row.triggered_alerts ? JSON.parse(row.triggered_alerts) : [];
  } catch (e) {
    console.error('Failed to parse triggered_alerts:', e);
  }

  let languageObj = {};
  if (row.language) {
    try {
      languageObj = JSON.parse(row.language);
    } catch (e) {
      languageObj = { originalLanguage: row.language, wasTranslated: row.language !== 'en' };
    }
  }

  return {
    jobId: row.id,
    originalName: row.filename,
    fileType: row.filetype,
    status: row.status,
    sentiment,
    entities,
    summary,
    text: row.raw_text,
    error: row.error,
    originalLanguage: languageObj.originalLanguage || null,
    wasTranslated: languageObj.wasTranslated || false,
    triggeredAlerts,
    processingTime: row.processing_time,
    uploadedAt: row.created_at,
    completedAt: row.completed_at
  };
}

function saveJob(jobId, data) {
  const createdAt = data.uploadedAt || new Date().toISOString();
  
  const langStr = JSON.stringify({
    originalLanguage: data.originalLanguage || null,
    wasTranslated: data.wasTranslated || false
  });

  const newRow = {
    id: jobId,
    filename: data.originalName || null,
    filetype: data.fileType || null,
    status: data.status || 'queued',
    sentiment: data.sentiment?.label || null,
    sentiment_scores: data.sentiment?.scores ? JSON.stringify(data.sentiment.scores) : null,
    entities: data.entities ? JSON.stringify(data.entities) : null,
    summary: data.summary ? JSON.stringify(data.summary) : null,
    raw_text: data.text || null,
    error: data.error || null,
    language: langStr,
    triggered_alerts: data.triggeredAlerts ? JSON.stringify(data.triggeredAlerts) : null,
    processing_time: data.processingTime || null,
    created_at: createdAt,
    completed_at: data.completedAt || null
  };

  // Remove existing if duplicate
  jobsTable = jobsTable.filter(j => j.id !== jobId);
  jobsTable.push(newRow);
  saveToDisk();

  return getJob(jobId);
}

function updateJob(jobId, updates) {
  const existingRow = jobsTable.find(j => j.id === jobId);
  if (!existingRow) return null;
  const existing = mapRowToJob(existingRow);

  const updated = {
    ...existing,
    ...updates
  };

  if (updates.status === 'completed' && !existing.completedAt) {
    updated.completedAt = new Date().toISOString();
    const start = new Date(updated.uploadedAt).getTime();
    const end = new Date(updated.completedAt).getTime();
    updated.processingTime = end - start;
  }

  const langStr = JSON.stringify({
    originalLanguage: updated.originalLanguage || null,
    wasTranslated: updated.wasTranslated || false
  });

  const updatedRow = {
    id: jobId,
    filename: updated.originalName || null,
    filetype: updated.fileType || null,
    status: updated.status || 'queued',
    sentiment: updated.sentiment?.label || null,
    sentiment_scores: updated.sentiment?.scores ? JSON.stringify(updated.sentiment.scores) : null,
    entities: updated.entities ? JSON.stringify(updated.entities) : null,
    summary: updated.summary ? JSON.stringify(updated.summary) : null,
    raw_text: updated.text || null,
    error: updated.error || null,
    language: langStr,
    triggered_alerts: updated.triggeredAlerts ? JSON.stringify(updated.triggeredAlerts) : null,
    processing_time: updated.processingTime || null,
    created_at: updated.uploadedAt,
    completed_at: updated.completedAt || null
  };

  jobsTable = jobsTable.map(j => j.id === jobId ? updatedRow : j);
  saveToDisk();

  return getJob(jobId);
}

function getJob(jobId) {
  const row = jobsTable.find(j => j.id === jobId);
  return mapRowToJob(row);
}

function getAllJobs() {
  // Return sorted by created_at DESC
  return jobsTable
    .map(mapRowToJob)
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
}

function getJobsByStatus(status) {
  return jobsTable
    .filter(j => j.status === status)
    .map(mapRowToJob);
}

function deleteJob(jobId) {
  const originalLength = jobsTable.length;
  jobsTable = jobsTable.filter(j => j.id !== jobId);
  if (jobsTable.length !== originalLength) {
    saveToDisk();
    return true;
  }
  return false;
}

function getAnalytics() {
  const jobs = getAllJobs();
  const completedJobs = jobs.filter(j => j.status === 'completed');

  const total = jobs.length;

  const byStatus = {
    queued: 0,
    parsing: 0,
    analyzing: 0,
    summarizing: 0,
    completed: 0,
    failed: 0
  };

  jobs.forEach(job => {
    const s = job.status || 'failed';
    if (s === 'parse_failed' || s === 'analysis_failed' || s === 'failed') {
      byStatus.failed++;
    } else if (s in byStatus) {
      byStatus[s]++;
    } else {
      byStatus.failed++;
    }
  });

  const bySentiment = {
    positive: 0,
    negative: 0,
    neutral: 0,
    mixed: 0
  };

  completedJobs.forEach(job => {
    const label = job.sentiment && job.sentiment.label;
    if (label && label in bySentiment) {
      bySentiment[label]++;
    }
  });

  const byFileType = {
    pdf: 0,
    txt: 0,
    docx: 0,
    csv: 0,
    json: 0,
    mp3: 0,
    wav: 0,
    'form-submission': 0
  };

  jobs.forEach(job => {
    if (job.fileType) {
      const ext = job.fileType.replace('.', '').toLowerCase();
      if (ext in byFileType) {
        byFileType[ext]++;
      }
    }
  });

  let totalProcessingTime = 0;
  let processingTimeCount = 0;
  completedJobs.forEach(job => {
    if (typeof job.processingTime === 'number') {
      totalProcessingTime += job.processingTime;
      processingTimeCount++;
    }
  });
  const avgProcessingTime = processingTimeCount > 0 
    ? Math.round(totalProcessingTime / processingTimeCount) 
    : 0;

  const trend = [];
  const dateCounts = {};

  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split('T')[0];
    dateCounts[dateStr] = { uploaded: 0, completed: 0 };
  }

  jobs.forEach(job => {
    if (job.uploadedAt) {
      const jobDate = job.uploadedAt.split('T')[0];
      if (jobDate in dateCounts) {
        dateCounts[jobDate].uploaded++;
      }
    }
    if (job.completedAt) {
      const jobDate = job.completedAt.split('T')[0];
      if (jobDate in dateCounts) {
        dateCounts[jobDate].completed++;
      }
    }
  });

  Object.entries(dateCounts)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .forEach(([date, counts]) => {
      trend.push({ date, uploaded: counts.uploaded, completed: counts.completed });
    });

  const entityCounts = {};
  completedJobs.forEach(job => {
    if (Array.isArray(job.entities)) {
      job.entities.forEach(ent => {
        const word = (ent.word || '').trim();
        const type = ent.type || 'MISC';
        if (!word) return;

        const key = `${word.toLowerCase()}_${type}`;
        if (!entityCounts[key]) {
          entityCounts[key] = {
            word,
            type,
            count: 0
          };
        }
        entityCounts[key].count++;
      });
    }
  });

  const topEntities = Object.values(entityCounts)
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  return {
    total,
    byStatus,
    bySentiment,
    byFileType,
    trend,
    avgProcessingTime,
    topEntities
  };
}

module.exports = {
  saveJob,
  updateJob,
  getJob,
  getAllJobs,
  getJobsByStatus,
  deleteJob,
  getAnalytics
};
