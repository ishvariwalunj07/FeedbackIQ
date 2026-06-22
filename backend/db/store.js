const store = new Map();

/**
 * Save a new job
 * @param {string} jobId 
 * @param {object} data 
 */
function saveJob(jobId, data) {
  const job = {
    jobId,
    status: 'queued',
    uploadedAt: new Date().toISOString(),
    ...data
  };
  store.set(jobId, job);
  return job;
}

/**
 * Update an existing job
 * @param {string} jobId 
 * @param {object} updates 
 */
function updateJob(jobId, updates) {
  const existing = store.get(jobId);
  if (!existing) return null;
  
  const updated = {
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString()
  };

  // If status transitions to completed/failed, calculate processing time
  if (updates.status === 'completed' && !existing.completedAt) {
    updated.completedAt = new Date().toISOString();
    const start = new Date(updated.uploadedAt).getTime();
    const end = new Date(updated.completedAt).getTime();
    updated.processingTime = end - start;
  } else if (updates.status === 'failed' || updates.status === 'parse_failed' || updates.status === 'analysis_failed') {
    updated.failedAt = new Date().toISOString();
  }

  store.set(jobId, updated);
  return updated;
}

/**
 * Get details of a single job
 * @param {string} jobId 
 */
function getJob(jobId) {
  return store.get(jobId) || null;
}

/**
 * Get all jobs sorted by upload time (newest first)
 */
function getAllJobs() {
  return Array.from(store.values()).sort((a, b) => {
    return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
  });
}

/**
 * Filter jobs by their status string
 * @param {string} status 
 */
function getJobsByStatus(status) {
  return Array.from(store.values()).filter(j => j.status === status);
}

/**
 * Delete a job from the store
 * @param {string} jobId 
 */
function deleteJob(jobId) {
  return store.delete(jobId);
}

/**
 * Get aggregated analytics
 */
function getAnalytics() {
  const jobs = Array.from(store.values());
  const completedJobs = jobs.filter(j => j.status === 'completed');

  const total = jobs.length;

  // Group status distribution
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

  // Sentiment Distribution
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

  // File Type Distribution
  const byFileType = {
    pdf: 0,
    txt: 0,
    docx: 0,
    csv: 0,
    json: 0,
    mp3: 0,
    wav: 0
  };

  jobs.forEach(job => {
    if (job.fileType) {
      const ext = job.fileType.replace('.', '').toLowerCase();
      if (ext in byFileType) {
        byFileType[ext]++;
      }
    }
  });

  // Average Processing Time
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

  // Trend Data for the last 7 days: array of { date: 'YYYY-MM-DD', uploaded: U, completed: C }
  const trend = [];
  const dateCounts = {};

  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split('T')[0]; // YYYY-MM-DD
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

  // Top Entities (consolidated by word & type)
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
