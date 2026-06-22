/**
 * Intelligent Multi-Format Feedback & Sentiment Analytics Engine
 * Frontend Controller - main.js
 */

document.addEventListener('DOMContentLoaded', () => {
  // Global API Base URL (adjust if hosted on different port, default matches server.js)
  const API_BASE = '/api';

  // Initialize Toast Container
  createToastContainer();

  // Route Handler based on current page
  if (document.getElementById('uploadPage')) {
    initUploadPage(API_BASE);
    startHealthCheckPolling(API_BASE);
  } else if (document.getElementById('dashboardPage')) {
    initDashboardPage(API_BASE);
    startHealthCheckPolling(API_BASE);
  }
});

/**
 * Periodically polls /api/health to update dynamic header status indicators
 */
async function startHealthCheckPolling(apiBase) {
  const updateStatus = async () => {
    try {
      const res = await fetch(`${apiBase}/health`);
      if (res.ok) {
        const health = await res.json();
        const dot = document.getElementById('statusDot');
        const badge = document.getElementById('statusQueueBadge');
        
        if (dot && badge) {
          if (health.redis) {
            dot.className = 'status-dot success';
            badge.textContent = 'Queue: Redis';
            badge.className = 'badge badge-completed';
          } else {
            dot.className = 'status-dot warning';
            badge.textContent = 'Queue: In-Memory';
            badge.className = 'badge badge-analyzing';
          }
        }
      }
    } catch (err) {
      console.warn('Health check request failed:', err.message);
    }
  };

  // Run immediately
  updateStatus();
  // Poll health every 5 seconds
  setInterval(updateStatus, 5000);
}

/* ==========================================================================
   Toast Notifications Utility
   ========================================================================== */
function createToastContainer() {
  if (!document.getElementById('toastContainer')) {
    const container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'ℹ️';
  if (type === 'success') icon = '✅';
  if (type === 'error') icon = '❌';

  toast.innerHTML = `
    <span style="font-size: 1.1rem;">${icon}</span>
    <div style="flex-grow: 1;">${message}</div>
  `;

  container.appendChild(toast);

  // Animate slide-in done automatically by CSS keyframe slideInLeft
  // Wait, fade out and remove after 4 seconds
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 4500);
}

/* ==========================================================================
   Upload Page Logic (index.html)
   ========================================================================== */
function initUploadPage(apiBase) {
  const dragZone = document.getElementById('dragZone');
  const fileInput = document.getElementById('fileInput');
  const selectedFileBox = document.getElementById('selectedFileBox');
  const selectedFileName = document.getElementById('selectedFileName');
  const selectedFileSize = document.getElementById('selectedFileSize');
  const cancelFileBtn = document.getElementById('cancelFileBtn');
  const uploadBtn = document.getElementById('uploadBtn');
  
  const progressContainer = document.getElementById('progressContainer');
  const progressBar = document.getElementById('progressBar');
  const progressPercent = document.getElementById('progressPercent');
  const progressLabel = document.getElementById('progressLabel');

  const activeStatusBanner = document.getElementById('activeStatusBanner');
  const recentUploadsBody = document.getElementById('recentUploadsBody');
  const recentUploadsSpinner = document.getElementById('recentUploadsSpinner');

  let selectedFile = null;
  let pollingInterval = null;

  // Initial Fetch of Recent Uploads
  fetchRecentUploads();

  // Polling setup for active jobs in session
  const activeJobId = localStorage.getItem('last_active_job_id');
  if (activeJobId) {
    trackJobStatus(activeJobId);
  }

  // Click on dragzone triggers file picker
  dragZone.addEventListener('click', () => fileInput.click());

  // Drag over states
  ['dragenter', 'dragover'].forEach(eventName => {
    dragZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      dragZone.classList.add('dragover');
    }, false);
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dragZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      dragZone.classList.remove('dragover');
    }, false);
  });

  // Drop File
  dragZone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length > 0) {
      handleFileSelected(files[0]);
    }
  });

  // Pick File via input element
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFileSelected(e.target.files[0]);
    }
  });

  function handleFileSelected(file) {
    // Check unsupported types on client-side
    const allowed = ['.txt', '.pdf', '.docx', '.mp3', '.wav', '.json', '.csv'];
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    
    if (!allowed.includes(ext)) {
      showToast(`Unsupported file type: ${ext}. Supported: TXT, PDF, DOCX, MP3, WAV, JSON, CSV.`, 'error');
      selectedFile = null;
      selectedFileBox.style.display = 'none';
      return;
    }

    selectedFile = file;
    selectedFileName.textContent = file.name;
    selectedFileSize.textContent = formatBytes(file.size);
    selectedFileBox.style.display = 'flex';
    
    // Clear old progress / banners
    progressContainer.style.display = 'none';
    progressBar.style.width = '0%';
    progressPercent.textContent = '0%';
    activeStatusBanner.style.display = 'none';
  }

  cancelFileBtn.addEventListener('click', () => {
    selectedFile = null;
    selectedFileBox.style.display = 'none';
    fileInput.value = ''; // Reset input
  });

  uploadBtn.addEventListener('click', () => {
    if (!selectedFile) return;

    const formData = new FormData();
    formData.append('file', selectedFile);

    // Hide input selectors, show progress bar
    selectedFileBox.style.display = 'none';
    progressContainer.style.display = 'block';
    progressLabel.textContent = 'Uploading file...';
    progressBar.style.width = '0%';
    progressPercent.textContent = '0%';

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${apiBase}/upload`, true);

    // Upload Progress handler
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        const percent = Math.round((e.loaded / e.total) * 100);
        progressBar.style.width = `${percent}%`;
        progressPercent.textContent = `${percent}%`;
        if (percent === 100) {
          progressLabel.textContent = 'File uploaded. Initiating background processing pipeline...';
        }
      }
    });

    // Request Completed
    xhr.onload = function() {
      if (xhr.status === 202) {
        const res = JSON.parse(xhr.responseText);
        showToast(`Upload successful! Job queued: ${res.jobId}`, 'success');
        
        // Save job ID to track status
        localStorage.setItem('last_active_job_id', res.jobId);
        trackJobStatus(res.jobId);
        
        // Reset file selection
        selectedFile = null;
        fileInput.value = '';
        progressContainer.style.display = 'none';
      } else {
        const res = JSON.parse(xhr.responseText || '{}');
        showToast(res.error || 'Failed to upload file.', 'error');
        progressContainer.style.display = 'none';
        selectedFileBox.style.display = 'flex';
      }
      fetchRecentUploads();
    };

    xhr.onerror = function() {
      showToast('Network error during upload.', 'error');
      progressContainer.style.display = 'none';
      selectedFileBox.style.display = 'flex';
    };

    xhr.send(formData);
  });

  // Track status polling
  function trackJobStatus(jobId) {
    if (pollingInterval) clearInterval(pollingInterval);

    // Show initial banner setup
    activeStatusBanner.style.display = 'flex';
    activeStatusBanner.className = 'status-banner info';
    activeStatusBanner.innerHTML = `
      <div class="status-message">
        <div class="spinner"></div>
        <div class="status-message-text">
          <h4>Job Processing In Progress</h4>
          <p>Analyzing text and computing sentiment metrics. Job ID: <code>${jobId}</code></p>
        </div>
      </div>
      <button class="btn btn-secondary" onclick="location.href='/dashboard.html'">Go to Dashboard</button>
    `;

    pollingInterval = setInterval(async () => {
      try {
        const res = await fetch(`${apiBase}/status/${jobId}`);
        if (!res.ok) {
          throw new Error('Failed to fetch job status.');
        }
        const job = await res.json();
        
        // Update recent uploads list dynamically
        fetchRecentUploads();

        if (job.status === 'completed') {
          clearInterval(pollingInterval);
          localStorage.removeItem('last_active_job_id');
          showToast(`Job ${jobId} finished processing successfully!`, 'success');
          
          activeStatusBanner.className = 'status-banner success';
          activeStatusBanner.innerHTML = `
            <div class="status-message">
              <span style="font-size: 1.5rem;">✅</span>
              <div class="status-message-text">
                <h4>Job Completed Successfully</h4>
                <p>Sentiment: <span class="badge badge-${job.sentiment.label}">${job.sentiment.label}</span>. Total processing time: ${job.processingTime}ms.</p>
              </div>
            </div>
            <div>
              <button class="btn btn-primary" onclick="location.href='/dashboard.html'">View Analytics</button>
              <button class="btn btn-secondary" style="margin-left: 8px;" id="dismissBannerBtn">Dismiss</button>
            </div>
          `;

          document.getElementById('dismissBannerBtn').addEventListener('click', () => {
            activeStatusBanner.style.display = 'none';
          });

        } else if (job.status === 'failed') {
          clearInterval(pollingInterval);
          localStorage.removeItem('last_active_job_id');
          showToast(`Job ${jobId} failed to process.`, 'error');

          activeStatusBanner.className = 'status-banner error';
          activeStatusBanner.innerHTML = `
            <div class="status-message">
              <span style="font-size: 1.5rem;">❌</span>
              <div class="status-message-text">
                <h4>Job Processing Failed</h4>
                <p>Error: <code style="color: var(--danger-color);">${job.error || 'Unknown error'}</code></p>
              </div>
            </div>
            <button class="btn btn-secondary" id="dismissBannerBtn">Dismiss</button>
          `;

          document.getElementById('dismissBannerBtn').addEventListener('click', () => {
            activeStatusBanner.style.display = 'none';
          });
        } else {
          // Update message based on status
          const statusText = activeStatusBanner.querySelector('.status-message-text p');
          const spinner = activeStatusBanner.querySelector('.spinner');
          if (statusText) {
            statusText.innerHTML = `Current Stage: <span class="badge badge-${job.status}">${job.status}</span>. Job ID: <code>${jobId}</code>`;
          }
        }

      } catch (err) {
        console.error('Status check error:', err.message);
      }
    }, 3000);
  }

  // Fetch recent uploads for table
  async function fetchRecentUploads() {
    try {
      const res = await fetch(`${apiBase}/feedback`);
      if (!res.ok) throw new Error('Could not fetch uploads.');
      const data = await res.json();
      
      if (recentUploadsSpinner) recentUploadsSpinner.style.display = 'none';
      
      if (data.length === 0) {
        recentUploadsBody.innerHTML = `
          <tr>
            <td colspan="4" style="text-align: center; color: var(--text-secondary); padding: 32px;">
              No recent uploads. Drag & drop files to get started.
            </td>
          </tr>
        `;
        return;
      }

      recentUploadsBody.innerHTML = data.slice(0, 8).map(job => {
        const date = new Date(job.uploadedAt).toLocaleString();
        const typeBadge = `<span style="font-family: monospace; color: var(--accent-blue);">${job.fileType.toUpperCase()}</span>`;
        return `
          <tr>
            <td>
              <div class="file-cell">
                ${getFileIcon(job.fileType)}
                <span>${escapeHtml(job.originalName)}</span>
              </div>
            </td>
            <td>${typeBadge}</td>
            <td><span class="badge badge-${job.status}">${job.status}</span></td>
            <td style="color: var(--text-secondary); font-size: 0.85rem;">${date}</td>
          </tr>
        `;
      }).join('');

    } catch (err) {
      console.error(err.message);
      if (recentUploadsSpinner) recentUploadsSpinner.style.display = 'none';
      recentUploadsBody.innerHTML = `
        <tr>
          <td colspan="4" style="text-align: center; color: var(--danger-color); padding: 32px;">
            ⚠️ Failed to load recent uploads list.
          </td>
        </tr>
      `;
    }
  }
}

/* ==========================================================================
   Dashboard Page Logic (dashboard.html)
   ========================================================================== */
/* ==========================================================================
   Dashboard Page Logic (dashboard.html)
   ========================================================================== */
function initDashboardPage(apiBase) {
  // Elements
  const dashboardContent = document.getElementById('dashboardContent');
  const emptyState = document.getElementById('emptyState');
  
  // KPIs
  const kpiTotal = document.getElementById('kpiTotal');
  const kpiPositive = document.getElementById('kpiPositive');
  const kpiNegative = document.getElementById('kpiNegative');
  const kpiAvgTime = document.getElementById('kpiAvgTime');

  // Mini chips
  const chipCompleted = document.getElementById('chipCompleted');
  const chipProcessing = document.getElementById('chipProcessing');
  const chipFailed = document.getElementById('chipFailed');
  const chipQueued = document.getElementById('chipQueued');

  // Queue Panel
  const processingQueueCard = document.getElementById('processingQueueCard');
  const processingQueueBody = document.getElementById('processingQueueBody');

  // Export elements
  const exportBtn = document.getElementById('exportBtn');
  const exportDropdown = document.getElementById('exportDropdown');
  const exportCsv = document.getElementById('exportCsv');
  const exportJson = document.getElementById('exportJson');
  const exportReport = document.getElementById('exportReport');

  // Time / Poll indicators
  const lastUpdated = document.getElementById('lastUpdated');
  const liveSpinner = document.getElementById('liveSpinner');

  // Chart Canvas Elements
  const sentimentChartCanvas = document.getElementById('sentimentChartCanvas');
  const trendChartCanvas = document.getElementById('trendChartCanvas');

  // Word Cloud
  const wordCloudContainer = document.getElementById('wordCloudContainer');

  // Filters
  const searchFilter = document.getElementById('searchFilter');
  const sentimentFilter = document.getElementById('sentimentFilter');
  const fileTypeFilter = document.getElementById('fileTypeFilter');
  const dateFilter = document.getElementById('dateFilter');

  // Table Grid
  const feedbackGridBody = document.getElementById('feedbackGridBody');

  // Slide-in Drawer Elements
  const drawer = document.getElementById('detailsDrawer');
  const drawerBackdrop = document.getElementById('drawerBackdrop');
  const drawerCloseBtn = document.getElementById('drawerCloseBtn');
  const drawerTitle = document.getElementById('drawerTitle');
  const drawerBody = document.getElementById('drawerBody');

  // In-memory data states
  let allFeedback = [];
  let currentFilters = {
    search: '',
    sentiment: 'all',
    fileType: 'all',
    dateRange: 'all'
  };
  let previousJobStatuses = {}; // Map of jobId -> status
  let selectedCompareIds = new Set();

  // Initial Data Fetch
  refreshDashboardData();
  refreshAlertRules();

  // Auto Refresh Interval: Every 10 seconds
  const autoRefresh = setInterval(refreshDashboardData, 10000);

  // Close Drawer Listeners
  drawerCloseBtn.addEventListener('click', closeDrawer);
  drawerBackdrop.addEventListener('click', closeDrawer);

  // Filter Listeners
  searchFilter.addEventListener('input', (e) => {
    currentFilters.search = e.target.value.trim().toLowerCase();
    applyClientFilters();
  });

  sentimentFilter.addEventListener('change', (e) => {
    currentFilters.sentiment = e.target.value;
    applyClientFilters();
  });

  fileTypeFilter.addEventListener('change', (e) => {
    currentFilters.fileType = e.target.value;
    applyClientFilters();
  });

  dateFilter.addEventListener('change', (e) => {
    currentFilters.dateRange = e.target.value;
    applyClientFilters();
  });

  // Export dropdown toggling
  if (exportBtn && exportDropdown) {
    exportBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      exportDropdown.style.display = exportDropdown.style.display === 'none' ? 'block' : 'none';
    });
    document.addEventListener('click', () => {
      exportDropdown.style.display = 'none';
    });
  }

  // Export action triggers
  if (exportCsv) {
    exportCsv.addEventListener('click', (e) => {
      e.preventDefault();
      downloadCsv();
    });
  }
  if (exportJson) {
    exportJson.addEventListener('click', (e) => {
      e.preventDefault();
      downloadJson();
    });
  }
  if (exportReport) {
    exportReport.addEventListener('click', (e) => {
      e.preventDefault();
      downloadReport();
    });
  }

  // Pull new data from APIs
  async function refreshDashboardData() {
    try {
      // Micro-animation for live spinner
      if (liveSpinner) {
        liveSpinner.style.transform = 'rotate(360deg)';
        liveSpinner.style.transition = 'transform 0.6s ease';
        setTimeout(() => {
          liveSpinner.style.transform = 'none';
          liveSpinner.style.transition = 'none';
        }, 600);
      }

      const [analyticsRes, feedbackRes] = await Promise.all([
        fetch(`${apiBase}/analytics`),
        fetch(`${apiBase}/feedback`)
      ]);

      if (!analyticsRes.ok || !feedbackRes.ok) {
        throw new Error('API fetch error');
      }

      const analytics = await analyticsRes.json();
      allFeedback = await feedbackRes.json();

      // Clean up deleted/missing items from selectedCompareIds
      const activeIds = new Set(allFeedback.map(j => j.jobId));
      for (const id of selectedCompareIds) {
        if (!activeIds.has(id)) {
          selectedCompareIds.delete(id);
        }
      }
      updateCompareButton();

      // Update triggered alerts log
      updateTriggeredAlertsLog(allFeedback);

      if (allFeedback.length === 0) {
        dashboardContent.style.display = 'none';
        emptyState.style.display = 'flex';
        return;
      }

      // Hide empty state and show dashboard content
      emptyState.style.display = 'none';
      dashboardContent.style.display = 'block';

      // Update KPI Row
      updateKPIs(analytics);

      // Update Stats Count Chips
      updateStatusChips(allFeedback);

      // Update Active Processing Queue Card
      updateProcessingQueue(allFeedback);

      // Render Charts
      if (window.FeedbackCharts) {
        window.FeedbackCharts.initSentimentChart(sentimentChartCanvas, analytics.bySentiment || {});
        window.FeedbackCharts.initTrendChart(trendChartCanvas, analytics.trend || []);
      }

      // Render Entity Word Cloud
      renderWordCloud(analytics.topEntities || []);

      // Apply filters & render Grid
      applyClientFilters();

      // Update last updated indicator
      if (lastUpdated) {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        lastUpdated.textContent = `Last updated: ${timeStr}`;
      }

    } catch (err) {
      console.error('Failed to load dashboard:', err.message);
      showToast('Error fetching dashboard update.', 'error');
    }
  }

  // Populate KPIs
  function updateKPIs(data) {
    kpiTotal.textContent = data.total || 0;

    const distribution = data.bySentiment || { positive: 0, negative: 0, neutral: 0, mixed: 0 };
    const completedCount = (distribution.positive || 0) + (distribution.negative || 0) + (distribution.neutral || 0) + (distribution.mixed || 0);

    if (completedCount > 0) {
      const posPct = Math.round(((distribution.positive || 0) / completedCount) * 100);
      const negPct = Math.round(((distribution.negative || 0) / completedCount) * 100);
      kpiPositive.textContent = `${posPct}%`;
      kpiNegative.textContent = `${negPct}%`;
    } else {
      kpiPositive.textContent = '0%';
      kpiNegative.textContent = '0%';
    }

    // Format processing time
    if (data.avgProcessingTime > 0) {
      if (data.avgProcessingTime < 1000) {
        kpiAvgTime.textContent = `${data.avgProcessingTime}ms`;
      } else {
        kpiAvgTime.textContent = `${(data.avgProcessingTime / 1000).toFixed(1)}s`;
      }
    } else {
      kpiAvgTime.textContent = 'N/A';
    }
  }

  // Update Mini Stats chips
  function updateStatusChips(jobs) {
    let completedCount = 0;
    let processingCount = 0;
    let failedCount = 0;
    let queuedCount = 0;

    jobs.forEach(job => {
      if (job.status === 'completed') {
        completedCount++;
      } else if (['parsing', 'analyzing', 'summarizing'].includes(job.status)) {
        processingCount++;
      } else if (['failed', 'parse_failed', 'analysis_failed'].includes(job.status)) {
        failedCount++;
      } else if (job.status === 'queued') {
        queuedCount++;
      }
    });

    if (chipCompleted) chipCompleted.textContent = completedCount;
    if (chipProcessing) chipProcessing.textContent = processingCount;
    if (chipFailed) chipFailed.textContent = failedCount;
    if (chipQueued) chipQueued.textContent = queuedCount;
  }

  // Update Active Processing Queue Panel
  function updateProcessingQueue(jobs) {
    const activeJobs = jobs.filter(job => ['queued', 'parsing', 'analyzing', 'summarizing'].includes(job.status));
    
    if (!processingQueueCard || !processingQueueBody) return;

    if (activeJobs.length === 0) {
      processingQueueCard.style.display = 'none';
      return;
    }

    processingQueueCard.style.display = 'block';
    processingQueueBody.innerHTML = activeJobs.map(job => {
      const elapsedMs = Date.now() - new Date(job.uploadedAt).getTime();
      const elapsedSec = Math.max(0, Math.round(elapsedMs / 1000));
      let elapsedStr = `${elapsedSec}s`;
      if (elapsedSec > 60) {
        elapsedStr = `${Math.floor(elapsedSec / 60)}m ${elapsedSec % 60}s`;
      }

      return `
        <tr>
          <td style="font-family: monospace; font-size: 0.8rem; color: var(--text-secondary);">${job.jobId.substring(0, 8)}</td>
          <td>
            <div class="file-cell">
              ${getFileIcon(job.fileType)}
              <span class="file-name-cell" title="${escapeHtml(job.originalName)}">${escapeHtml(job.originalName)}</span>
            </div>
          </td>
          <td>
            <div style="display: flex; align-items: center; gap: 8px;">
              <div class="spinner" style="width: 14px; height: 14px; border-width: 2px;"></div>
              <span class="badge badge-${job.status}">${job.status}</span>
            </div>
          </td>
          <td style="color: var(--text-secondary); font-size: 0.85rem;">${elapsedStr} ago</td>
        </tr>
      `;
    }).join('');
  }

  // Draw Entity Tag Word Cloud
  function renderWordCloud(entities) {
    if (!entities || entities.length === 0) {
      wordCloudContainer.innerHTML = `<p style="color: var(--text-secondary); text-align: center;">No entities identified yet.</p>`;
      return;
    }

    // Normalize frequencies to determine font sizing
    const counts = entities.map(e => e.count);
    const maxCount = Math.max(...counts);
    const minCount = Math.min(...counts);
    const countRange = maxCount - minCount || 1;

    wordCloudContainer.innerHTML = entities.map(entity => {
      // Calculate font-size: min 13px, max 26px
      const size = 13 + Math.round(((entity.count - minCount) / countRange) * 13);
      let tagClass = 'tag-misc';
      if (entity.type === 'PERSON') tagClass = 'tag-person';
      else if (entity.type === 'ORG') tagClass = 'tag-org';
      else if (entity.type === 'LOC') tagClass = 'tag-loc';

      return `
        <span class="entity-tag ${tagClass}" 
              style="font-size: ${size}px;" 
              title="Frequency: ${entity.count} occurrences"
              onclick="filterByEntity('${escapeHtml(entity.word)}')">
          ${escapeHtml(entity.word)} 
          <span style="font-size: 0.75rem; opacity: 0.6; padding-left: 2px;">${entity.count}</span>
        </span>
      `;
    }).join('');
  }

  // Get currently filtered list of jobs
  function getFilteredFeedback() {
    let filtered = [...allFeedback];

    // 1. Text Search (Filters ID, filename, content text, top entities, summary)
    if (currentFilters.search) {
      const q = currentFilters.search;
      filtered = filtered.filter(job => {
        const nameMatch = job.originalName.toLowerCase().includes(q);
        const textMatch = job.text && job.text.toLowerCase().includes(q);
        const summaryMatch = job.summary && (
          (job.summary.executiveSummary && job.summary.executiveSummary.toLowerCase().includes(q)) ||
          (job.summary.raw && job.summary.raw.toLowerCase().includes(q))
        );
        const entityMatch = Array.isArray(job.entities) && job.entities.some(e => e.word.toLowerCase().includes(q));
        const idMatch = job.jobId.includes(q);
        
        return nameMatch || textMatch || summaryMatch || entityMatch || idMatch;
      });
    }

    // 2. Sentiment Filter
    if (currentFilters.sentiment !== 'all') {
      filtered = filtered.filter(job => {
        return job.sentiment && job.sentiment.label === currentFilters.sentiment;
      });
    }

    // 3. File Type Filter
    if (currentFilters.fileType !== 'all') {
      filtered = filtered.filter(job => {
        const type = currentFilters.fileType;
        if (type === 'audio') {
          return job.fileType === '.mp3' || job.fileType === '.wav';
        }
        return job.fileType === `.${type}`;
      });
    }

    // 4. Date Range Filter
    if (currentFilters.dateRange !== 'all') {
      const now = new Date().getTime();
      let cutOff;
      
      if (currentFilters.dateRange === 'today') {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        cutOff = todayStart.getTime();
      } else if (currentFilters.dateRange === '7d') {
        cutOff = now - (7 * 24 * 60 * 60 * 1000);
      } else if (currentFilters.dateRange === '30d') {
        cutOff = now - (30 * 24 * 60 * 60 * 1000);
      }

      filtered = filtered.filter(job => {
        const uploadedTime = new Date(job.uploadedAt).getTime();
        return uploadedTime >= cutOff;
      });
    }

    return filtered;
  }

  // Filter Table Grid Client-Side
  function applyClientFilters() {
    const filtered = getFilteredFeedback();
    
    // Update Record Count Label
    const recordCountEl = document.getElementById('recordCount');
    if (recordCountEl) {
      recordCountEl.textContent = `Showing ${filtered.length} of ${allFeedback.length} records`;
    }

    renderTableGrid(filtered);
  }

  // Render rows to feedback grid table
  function renderTableGrid(jobs) {
    if (jobs.length === 0) {
      feedbackGridBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align: center; color: var(--text-secondary); padding: 32px;">
            No feedback entries match your active filters.
          </td>
        </tr>
      `;
      return;
    }

    feedbackGridBody.innerHTML = jobs.map(job => {
      // Find top entity
      let topEntityText = 'N/A';
      if (Array.isArray(job.entities) && job.entities.length > 0) {
        const sortedEnts = [...job.entities].sort((a,b) => b.score - a.score);
        topEntityText = `${sortedEnts[0].word} (${sortedEnts[0].type})`;
      }

      // Summary preview text
      let summaryPreview = 'No summary available.';
      if (job.status === 'completed' && job.summary) {
        summaryPreview = job.summary.executiveSummary || job.summary.raw || 'Generated insights ready.';
      } else if (job.status === 'failed') {
        summaryPreview = `Failed: ${job.error || 'error'}`;
      } else {
        summaryPreview = `Status is currently: ${job.status}`;
      }
      
      // Limit summary preview size
      if (summaryPreview.length > 95) {
        summaryPreview = summaryPreview.substring(0, 95) + '...';
      }

      const sentimentBadge = job.sentiment 
        ? `<span class="badge badge-${job.sentiment.label}">${job.sentiment.label}</span>`
        : `<span class="badge badge-${job.status}">${job.status}</span>`;

      // Check if status changed from previous pull
      const prevStatus = previousJobStatuses[job.jobId];
      const hasChanged = prevStatus !== undefined && prevStatus !== job.status;
      previousJobStatuses[job.jobId] = job.status;
      const flashClass = hasChanged ? 'flash-row' : '';

      const isChecked = selectedCompareIds.has(job.jobId) ? 'checked' : '';
      const isCompleted = job.status === 'completed';
      const checkboxHtml = `
        <td class="compare-checkbox-cell" style="text-align: center;">
          <input type="checkbox" class="compare-checkbox" ${isChecked} ${!isCompleted ? 'disabled' : ''} onchange="handleCompareCheckboxChange(event, '${job.jobId}')">
        </td>
      `;

      return `
        <tr class="${flashClass}">
          ${checkboxHtml}
          <td style="font-family: monospace; font-size: 0.8rem; color: var(--text-secondary);">
            ${job.jobId.substring(0, 8)}
          </td>
          <td>
            <div class="file-cell">
              ${getFileIcon(job.fileType)}
              <span class="file-name-cell" title="${escapeHtml(job.originalName)}">${escapeHtml(job.originalName)}</span>
              ${getLanguageBadge(job)}
            </div>
          </td>
          <td>${sentimentBadge}</td>
          <td style="font-size: 0.85rem; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            ${escapeHtml(topEntityText)}
          </td>
          <td style="color: var(--text-secondary); font-size: 0.85rem; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            ${escapeHtml(summaryPreview)}
          </td>
          <td>
            <button class="btn btn-secondary btn-sm" 
                    style="padding: 4px 10px; font-size: 0.8rem;" 
                    onclick="viewJobDetails('${job.jobId}')"
                    ${job.status !== 'completed' && job.status !== 'failed' ? 'disabled' : ''}>
              View Details
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Client Side File Downloader Helper
  function triggerDownload(content, filename, contentType) {
    const blob = new Blob([content], { type: contentType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Successfully exported ${filename}`, 'success');
  }

  // Client Side Export: CSV
  function downloadCsv() {
    const filtered = getFilteredFeedback();
    if (filtered.length === 0) {
      showToast('No records available to export.', 'error');
      return;
    }
    const headers = ['Job ID', 'Filename', 'Format', 'Status', 'Uploaded At', 'Sentiment', 'Executive Summary', 'Top Issues', 'Recommendation', 'Themes', 'Urgency'];
    const rows = filtered.map(job => {
      const summary = job.summary || {};
      return [
        job.jobId,
        job.originalName,
        job.fileType,
        job.status,
        job.uploadedAt,
        job.sentiment?.label || 'N/A',
        summary.executiveSummary || summary.raw || 'N/A',
        (summary.topIssues || []).join('; '),
        summary.recommendedAction || 'N/A',
        (summary.keyThemes || []).join('; '),
        summary.urgencyLevel || 'N/A'
      ];
    });

    const csvContent = [
      headers.map(h => `"${h.replace(/"/g, '""')}"`).join(','),
      ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    triggerDownload(csvContent, 'feedbackIQ_export.csv', 'text/csv;charset=utf-8;');
  }

  // Client Side Export: JSON
  function downloadJson() {
    const filtered = getFilteredFeedback();
    if (filtered.length === 0) {
      showToast('No records available to export.', 'error');
      return;
    }
    triggerDownload(JSON.stringify(filtered, null, 2), 'feedbackIQ_export.json', 'application/json;charset=utf-8;');
  }

  // Client Side Export: Text Report
  function downloadReport() {
    const filtered = getFilteredFeedback();
    if (filtered.length === 0) {
      showToast('No records available to generate report.', 'error');
      return;
    }

    let report = `========================================================================\n`;
    report += `              FEEDBACKIQ EXECUTIVE INTELLIGENCE REPORT\n`;
    report += `              Generated on: ${new Date().toLocaleString()}\n`;
    report += `========================================================================\n\n`;

    report += `EXECUTIVE METRICS SUMMARY\n`;
    report += `-------------------------\n`;
    report += `Total Feedback Records Processed: ${filtered.length}\n`;
    
    const sentimentCounts = { positive: 0, negative: 0, neutral: 0, mixed: 0 };
    filtered.forEach(j => {
      const label = j.sentiment?.label;
      if (label in sentimentCounts) sentimentCounts[label]++;
    });

    report += `Positive Sentiment: ${sentimentCounts.positive}\n`;
    report += `Negative Sentiment: ${sentimentCounts.negative}\n`;
    report += `Neutral Sentiment:  ${sentimentCounts.neutral}\n`;
    report += `Mixed Sentiment:    ${sentimentCounts.mixed}\n\n`;

    report += `DETAILED INSIGHTS BY RECORD\n`;
    report += `---------------------------\n\n`;

    filtered.forEach((job, idx) => {
      const summary = job.summary || {};
      report += `${idx + 1}. [${job.fileType.toUpperCase()}] ${job.originalName}\n`;
      report += `   Job ID: ${job.jobId}\n`;
      report += `   Uploaded At: ${new Date(job.uploadedAt).toLocaleString()}\n`;
      report += `   Sentiment: ${(job.sentiment?.label || 'N/A').toUpperCase()}\n`;
      report += `   Urgency Level: ${(summary.urgencyLevel || 'N/A').toUpperCase()}\n`;
      report += `   \n   Executive AI Summary:\n`;
      report += `     ${summary.executiveSummary || summary.raw || 'No summary available.'}\n`;
      report += `   \n   Top Identified Issues:\n`;
      if (Array.isArray(summary.topIssues) && summary.topIssues.length > 0) {
        summary.topIssues.forEach(issue => {
          report += `     - ${issue}\n`;
        });
      } else {
        report += `     - None identified.\n`;
      }
      report += `   \n   Actionable Recommendation:\n`;
      report += `     ${summary.recommendedAction || 'N/A'}\n`;
      report += `   \n   Key Themes: ${(summary.keyThemes || []).join(', ') || 'N/A'}\n`;
      report += `   ------------------------------------------------------------------------\n\n`;
    });

    triggerDownload(report, 'feedbackIQ_summary_report.txt', 'text/plain;charset=utf-8;');
  }

  // Handle Tag clicks to search
  window.filterByEntity = function(word) {
    searchFilter.value = word;
    currentFilters.search = word.toLowerCase();
    applyClientFilters();
  };

  // Open Drawer Details
  window.viewJobDetails = async function(jobId) {
    const job = allFeedback.find(j => j.jobId === jobId);
    if (!job) return;

    drawerTitle.textContent = job.originalName;
    
    // Reset body
    drawerBody.innerHTML = `
      <div style="text-align: center; padding: 40px;">
        <div class="spinner spinner-large"></div>
        <p style="color: var(--text-secondary); margin-top: 12px;">Compiling details...</p>
      </div>
    `;

    // Open drawer
    drawer.classList.add('open');
    drawerBackdrop.classList.add('active');

    // Populate drawer body template
    setTimeout(() => {
      renderDrawerContent(job);
    }, 150);
  };

  function renderDrawerContent(job) {
    if (job.status === 'failed') {
      drawerBody.innerHTML = `
        <div class="card" style="border-color: rgba(248, 81, 73, 0.4); background-color: rgba(248, 81, 73, 0.05); margin-bottom: 0;">
          <h4 style="color: var(--danger-color); margin-bottom: 8px;">Analysis Failed</h4>
          <p style="font-size: 0.9rem; line-height: 1.5; color: var(--text-primary);">${job.error || 'An unexpected error occurred during background pipeline.'}</p>
          <div style="margin-top: 16px; font-size: 0.8rem; color: var(--text-secondary);">
            Job ID: <code>${job.jobId}</code><br>
            File path: <code>${job.filePath}</code>
          </div>
        </div>
      `;
      return;
    }

    const sentiment = job.sentiment || { label: 'neutral', scores: { positive: 0, negative: 0, neutral: 1, mixed: 0 } };
    const summary = job.summary || { executiveSummary: 'Summary processing not completed.', topIssues: [], recommendedAction: 'N/A', keyThemes: [], urgencyLevel: 'medium' };
    
    // Generate sentiment bars
    const scores = sentiment.scores || { positive: 0, negative: 0, neutral: 0, mixed: 0 };
    const totalScoreSum = (scores.positive + scores.negative + scores.neutral + (scores.mixed || 0)) || 1;
    const posPct = Math.round((scores.positive / totalScoreSum) * 100);
    const negPct = Math.round((scores.negative / totalScoreSum) * 100);
    const neuPct = Math.round((scores.neutral / totalScoreSum) * 100);

    // Generate Entity Badge HTML
    let entitiesHtml = '<p style="color: var(--text-secondary); font-size: 0.85rem;">No entities identified.</p>';
    if (Array.isArray(job.entities) && job.entities.length > 0) {
      entitiesHtml = job.entities.map(ent => {
        let tagClass = 'tag-misc';
        if (ent.type === 'PERSON') tagClass = 'tag-person';
        else if (ent.type === 'ORG') tagClass = 'tag-org';
        else if (ent.type === 'LOC') tagClass = 'tag-loc';
        
        return `<span class="entity-tag ${tagClass}" style="font-size: 0.8rem; padding: 4px 8px; margin: 2px;">
          ${escapeHtml(ent.word)} <small style="opacity: 0.6;">(${ent.type})</small>
        </span>`;
      }).join(' ');
    }

    // Build issues bullet points
    let issuesHtml = '';
    if (Array.isArray(summary.topIssues) && summary.topIssues.length > 0) {
      issuesHtml = `
        <div class="summary-issues">
          <div class="detail-section-title">Top Identified Issues</div>
          <ul>
            ${summary.topIssues.map(issue => `<li>${escapeHtml(issue)}</li>`).join('')}
          </ul>
        </div>
      `;
    }

    // Timeline steps HTML (all completed since details is only for finished completed jobs)
    const timelineHtml = `
      <div>
        <div class="detail-section-title" style="margin-bottom: 8px;">Pipeline Processing Stage</div>
        <div class="timeline-container">
          <div class="timeline-line"></div>
          <div class="timeline-progress" style="width: 100%;"></div>
          <div class="timeline-step completed">
            <div class="timeline-node">1</div>
            <div>Queued</div>
          </div>
          <div class="timeline-step completed">
            <div class="timeline-node">2</div>
            <div>Parsed</div>
          </div>
          <div class="timeline-step completed">
            <div class="timeline-node">3</div>
            <div>Analyzed</div>
          </div>
          <div class="timeline-step completed">
            <div class="timeline-node">4</div>
            <div>Summarized</div>
          </div>
          <div class="timeline-step completed">
            <div class="timeline-node">5</div>
            <div>Completed</div>
          </div>
        </div>
      </div>
    `;

    drawerBody.innerHTML = `
      <!-- Timeline Step Indicator -->
      ${timelineHtml}

      <!-- Row Meta Info -->
      <div style="display: flex; justify-content: space-between; font-size: 0.8rem; color: var(--text-secondary); border-bottom: 1px solid var(--border); padding-bottom: 12px; margin-top: 16px;">
        <span>Format: <strong style="color: var(--text-primary);">${job.fileType.replace('.', '').toUpperCase()}</strong></span>
        <span>Uploaded: <strong>${new Date(job.uploadedAt).toLocaleString()}</strong></span>
        <span>Runtime: <strong>${job.processingTime || 0}ms</strong></span>
      </div>

      <!-- Sentiment Segment -->
      <div>
        <div class="detail-section-title">Sentiment Analysis <span class="badge badge-${sentiment.label}">${sentiment.label}</span></div>
        <div class="sentiment-bar-container">
          <div class="sentiment-bar-row">
            <span class="sentiment-bar-label">Positive</span>
            <div class="sentiment-bar-track">
              <div class="sentiment-bar-fill" style="width: ${posPct}%; background-color: var(--accent-success);"></div>
            </div>
            <span class="sentiment-bar-val">${posPct}%</span>
          </div>
          <div class="sentiment-bar-row">
            <span class="sentiment-bar-label">Negative</span>
            <div class="sentiment-bar-track">
              <div class="sentiment-bar-fill" style="width: ${negPct}%; background-color: var(--accent-danger);"></div>
            </div>
            <span class="sentiment-bar-val">${negPct}%</span>
          </div>
          <div class="sentiment-bar-row">
            <span class="sentiment-bar-label">Neutral</span>
            <div class="sentiment-bar-track">
              <div class="sentiment-bar-fill" style="width: ${neuPct}%; background-color: var(--accent-warning);"></div>
            </div>
            <span class="sentiment-bar-val">${neuPct}%</span>
          </div>
        </div>
      </div>

      <!-- AI Insights Block -->
      <div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <div class="detail-section-title" style="margin-bottom: 0;">AI Executive Insights</div>
          <span class="badge badge-${summary.urgencyLevel || 'medium'}">Urgency: ${summary.urgencyLevel || 'medium'}</span>
        </div>
        <div class="summary-block">
          <div class="summary-exec">
            ${escapeHtml(summary.executiveSummary || summary.raw)}
          </div>
          
          ${issuesHtml}

          <div class="summary-action" style="margin-top: 16px;">
            <span class="action-badge">Recommendation</span>
            <span style="font-weight: 500; font-size: 0.9rem;">${escapeHtml(summary.recommendedAction || 'N/A')}</span>
          </div>
        </div>
      </div>

      <!-- Extracted Text Segment with Raw Copy Action -->
      <div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <div class="detail-section-title" style="margin-bottom: 0;">Extracted Text Content</div>
          <button class="btn btn-secondary btn-sm" id="copyTextBtn" style="padding: 2px 10px; font-size: 0.75rem;">Copy Text</button>
        </div>
        <div class="extracted-text-box">${escapeHtml(job.text || 'No text extracted.')}</div>
      </div>

      <!-- Identified Entities Segment -->
      <div>
        <div class="detail-section-title">Named Entities Identified</div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 0;">
          ${entitiesHtml}
        </div>
      </div>
    `;

    // Add clipboard copy handler
    const copyTextBtn = document.getElementById('copyTextBtn');
    if (copyTextBtn) {
      copyTextBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(job.text || '').then(() => {
          copyTextBtn.textContent = 'Copied!';
          copyTextBtn.style.color = 'var(--accent-success)';
          copyTextBtn.style.borderColor = 'var(--accent-success)';
          setTimeout(() => {
            copyTextBtn.textContent = 'Copy Text';
            copyTextBtn.style.color = '';
            copyTextBtn.style.borderColor = '';
          }, 2000);
        }).catch(err => {
          console.error('Failed to copy text:', err);
          showToast('Failed to copy text to clipboard.', 'error');
        });
      });
    }
  }

  function closeDrawer() {
    drawer.classList.remove('open');
    drawerBackdrop.classList.remove('active');
  }

  // ==========================================================================
  // Language Badge Utility
  // ==========================================================================
  function getLanguageBadge(job) {
    if (!job.originalLanguage || job.originalLanguage === 'en') return '';
    const lang = job.originalLanguage.toLowerCase();
    let emoji = '🌐';
    if (lang === 'hi') emoji = '🇮🇳';
    else if (lang === 'fr') emoji = '🇫🇷';
    else if (lang === 'es') emoji = '🇪🇸';
    else if (lang === 'de') emoji = '🇩🇪';
    return `<span class="lang-badge" title="Translated from ${lang.toUpperCase()}" style="margin-left: 6px;">${emoji} ${lang.toUpperCase()}</span>`;
  }

  // ==========================================================================
  // Comparative Mode Logic
  // ==========================================================================
  window.handleCompareCheckboxChange = function(event, jobId) {
    if (event.target.checked) {
      if (selectedCompareIds.size >= 2) {
        event.target.checked = false;
        showToast('You can only compare exactly 2 feedback items.', 'warning');
        return;
      }
      selectedCompareIds.add(jobId);
    } else {
      selectedCompareIds.delete(jobId);
    }
    updateCompareButton();
  };

  function updateCompareButton() {
    const compareBtn = document.getElementById('compareBtn');
    const compareCount = document.getElementById('compareCount');
    if (!compareBtn || !compareCount) return;

    const count = selectedCompareIds.size;
    compareCount.textContent = count;

    if (count === 2) {
      compareBtn.style.display = 'inline-flex';
    } else {
      compareBtn.style.display = 'none';
    }
  }

  const compareBtn = document.getElementById('compareBtn');
  const compareModalBackdrop = document.getElementById('compareModalBackdrop');
  const compareCloseBtn = document.getElementById('compareCloseBtn');

  if (compareBtn) {
    compareBtn.addEventListener('click', () => {
      if (selectedCompareIds.size !== 2) return;
      const ids = Array.from(selectedCompareIds);
      openCompareModal(ids[0], ids[1]);
    });
  }

  if (compareCloseBtn) {
    compareCloseBtn.addEventListener('click', closeCompareModal);
  }

  function closeCompareModal() {
    if (compareModalBackdrop) {
      compareModalBackdrop.classList.remove('active');
    }
  }

  async function openCompareModal(idA, idB) {
    const jobA = allFeedback.find(j => j.jobId === idA);
    const jobB = allFeedback.find(j => j.jobId === idB);
    if (!jobA || !jobB) return;

    // Show modal with loading state
    compareModalBackdrop.classList.add('active');

    document.getElementById('compareFileAName').textContent = jobA.originalName;
    document.getElementById('compareFileBName').textContent = jobB.originalName;

    // Reset fields to loading
    document.getElementById('compareSimilarityVal').textContent = '...';
    document.getElementById('compareSimilarityGauge').style.background = 'var(--border)';
    document.getElementById('compareSentimentShift').textContent = 'Analyzing...';
    document.getElementById('compareRecommendation').textContent = 'Analyzing overlap...';
    document.getElementById('compareCommonThemes').innerHTML = '<span style="color: var(--text-secondary); font-size: 0.85rem;">Determining overlapping concepts...</span>';

    // Left Column
    document.getElementById('compareFileASentiment').className = `badge badge-${jobA.sentiment?.label || 'neutral'}`;
    document.getElementById('compareFileASentiment').textContent = jobA.sentiment?.label || 'neutral';
    document.getElementById('compareFileASummary').textContent = jobA.summary?.executiveSummary || jobA.summary?.raw || 'N/A';
    document.getElementById('compareFileAIssues').innerHTML = (jobA.summary?.topIssues || []).map(i => `<li>${escapeHtml(i)}</li>`).join('');
    document.getElementById('compareFileAThemes').innerHTML = (jobA.summary?.keyThemes || []).map(t => `<span class="badge badge-queued">${escapeHtml(t)}</span>`).join(' ');

    // Right Column
    document.getElementById('compareFileBSentiment').className = `badge badge-${jobB.sentiment?.label || 'neutral'}`;
    document.getElementById('compareFileBSentiment').textContent = jobB.sentiment?.label || 'neutral';
    document.getElementById('compareFileBSummary').textContent = jobB.summary?.executiveSummary || jobB.summary?.raw || 'N/A';
    document.getElementById('compareFileBIssues').innerHTML = (jobB.summary?.topIssues || []).map(i => `<li>${escapeHtml(i)}</li>`).join('');
    document.getElementById('compareFileBThemes').innerHTML = (jobB.summary?.keyThemes || []).map(t => `<span class="badge badge-queued">${escapeHtml(t)}</span>`).join(' ');

    try {
      const res = await fetch(`/api/compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobIdA: idA, jobIdB: idB })
      });

      if (!res.ok) throw new Error('Comparison API error');

      const data = await res.json();

      // Populate results
      const score = data.similarity_score || 0;
      document.getElementById('compareSimilarityVal').textContent = `${score}%`;
      
      // Update circular gauge background gradient using conic-gradient
      const gaugeCircle = document.getElementById('compareSimilarityGauge');
      gaugeCircle.style.background = `conic-gradient(var(--accent-primary) ${score * 3.6}deg, var(--border) 0deg)`;

      document.getElementById('compareSentimentShift').textContent = data.sentiment_shift || 'Similar';
      document.getElementById('compareRecommendation').textContent = data.combined_recommendation || 'N/A';

      if (Array.isArray(data.common_themes) && data.common_themes.length > 0) {
        document.getElementById('compareCommonThemes').innerHTML = data.common_themes.map(t => `<span class="badge badge-completed">${escapeHtml(t)}</span>`).join(' ');
      } else {
        document.getElementById('compareCommonThemes').innerHTML = '<span style="color: var(--text-secondary); font-size: 0.85rem;">No major overlapping themes found.</span>';
      }

    } catch (err) {
      console.error('Failed to compare items:', err);
      showToast('Failed to retrieve semantic comparison details. Using local Jaccard fallback.', 'error');

      // Local fallback in case of API failure
      const setA = new Set((jobA.summary?.keyThemes || []).map(t => t.toLowerCase()));
      const setB = new Set((jobB.summary?.keyThemes || []).map(t => t.toLowerCase()));
      const common = (jobA.summary?.keyThemes || []).filter(t => setB.has(t.toLowerCase()));
      const union = new Set([...(jobA.summary?.keyThemes || []), ...(jobB.summary?.keyThemes || [])]).size || 1;
      const localScore = Math.round((common.length / union) * 100) || 20;

      document.getElementById('compareSimilarityVal').textContent = `${localScore}%`;
      document.getElementById('compareSimilarityGauge').style.background = `conic-gradient(var(--accent-primary) ${localScore * 3.6}deg, var(--border) 0deg)`;
      
      document.getElementById('compareSentimentShift').textContent = 
        jobA.sentiment?.label === jobB.sentiment?.label ? 'Identical sentiments' : `Shift from ${jobA.sentiment?.label} to ${jobB.sentiment?.label}`;
      document.getElementById('compareRecommendation').textContent = 'Analyze specific feature requests and customer pain points across both files.';

      if (common.length > 0) {
        document.getElementById('compareCommonThemes').innerHTML = common.map(t => `<span class="badge badge-completed">${escapeHtml(t)}</span>`).join(' ');
      } else {
        document.getElementById('compareCommonThemes').innerHTML = '<span style="color: var(--text-secondary); font-size: 0.85rem;">No overlapping themes.</span>';
      }
    }
  }

  // ==========================================================================
  // Ask FeedbackIQ AI Chat Logic
  // ==========================================================================
  const chatTriggerBtn = document.getElementById('chatTriggerBtn');
  const chatPanel = document.getElementById('chatPanel');
  const chatCloseBtn = document.getElementById('chatCloseBtn');
  const chatInput = document.getElementById('chatInput');
  const chatSendBtn = document.getElementById('chatSendBtn');
  const chatMessages = document.getElementById('chatMessages');
  const chatStarterContainer = document.getElementById('chatStarterContainer');

  let chatHistory = [];

  if (chatTriggerBtn && chatPanel) {
    chatTriggerBtn.addEventListener('click', () => {
      chatPanel.classList.toggle('active');
      scrollChatToBottom();
    });
  }

  if (chatCloseBtn) {
    chatCloseBtn.addEventListener('click', () => {
      chatPanel.classList.remove('active');
    });
  }

  if (chatSendBtn) {
    chatSendBtn.addEventListener('click', submitChatMessage);
  }

  if (chatInput) {
    chatInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        submitChatMessage();
      }
    });
  }

  if (chatStarterContainer) {
    chatStarterContainer.addEventListener('click', (e) => {
      const chip = e.target.closest('.chat-starter-chip');
      if (chip) {
        const question = chip.dataset.question;
        chatInput.value = question;
        submitChatMessage();
      }
    });
  }

  function scrollChatToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  async function submitChatMessage() {
    const text = chatInput.value.trim();
    if (!text) return;

    chatInput.value = '';
    appendChatBubble(text, 'user');
    scrollChatToBottom();

    if (chatStarterContainer) {
      chatStarterContainer.style.display = 'none';
    }

    const typingBubble = appendChatBubble(`<div class="typing-dots"><span></span><span></span><span></span></div>`, 'ai-typing');
    scrollChatToBottom();

    try {
      const res = await fetch(`/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history: chatHistory })
      });

      typingBubble.remove();

      if (!res.ok) throw new Error('Chat API returned error status.');

      const data = await res.json();
      const reply = data.reply || 'Sorry, I encountered an issue parsing the response.';

      appendChatBubble(reply, 'ai');
      scrollChatToBottom();

      chatHistory.push({ role: 'user', content: text });
      chatHistory.push({ role: 'assistant', content: reply });

    } catch (err) {
      console.error(err);
      typingBubble.remove();
      appendChatBubble('Failed to communicate with feedback AI assistant. Running offline fallback.', 'ai');
      scrollChatToBottom();
    }
  }

  function appendChatBubble(text, sender) {
    const bubble = document.createElement('div');
    if (sender === 'ai-typing') {
      bubble.className = 'chat-bubble ai';
      bubble.innerHTML = text;
    } else {
      bubble.className = `chat-bubble ${sender}`;
      if (sender === 'ai') {
        bubble.innerHTML = formatMarkdown(text);
      } else {
        bubble.textContent = text;
      }
    }
    chatMessages.appendChild(bubble);
    return bubble;
  }

  function formatMarkdown(text) {
    let html = escapeHtml(text);
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/^\s*-\s+(.*?)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*?<\/li>)/gs, '<ul>$1</ul>');
    html = html.split('\n\n').map(p => `<p style="margin-bottom: 8px;">${p}</p>`).join('');
    html = html.replace(/\n/g, '<br>');
    return html;
  }

  // ==========================================================================
  // Keyword Alerts Rules & Logs Wiring
  // ==========================================================================
  async function refreshAlertRules() {
    try {
      const res = await fetch('/api/alerts');
      if (!res.ok) throw new Error('Failed to load rules.');
      const rules = await res.json();
      
      const listEl = document.getElementById('activeAlertRulesList');
      if (!listEl) return;

      if (rules.length === 0) {
        listEl.innerHTML = `<span style="color: var(--text-muted); font-size: 0.85rem;">No active alert keywords configured.</span>`;
        return;
      }

      listEl.innerHTML = rules.map(rule => {
        const severityClass = rule.severity === 'critical' ? 'urgency-high' : 'urgency-medium';
        return `
          <span class="alert-tag-deletable" data-id="${rule.id}">
            <strong style="text-transform: capitalize;">${escapeHtml(rule.keyword)}</strong>
            <span class="badge ${severityClass}" style="padding: 2px 6px; font-size: 0.65rem;">${rule.severity}</span>
            <button type="button" class="alert-delete-rule-btn" onclick="deleteAlertRule('${rule.id}')" aria-label="Delete alert keyword">&times;</button>
          </span>
        `;
      }).join('');
      
    } catch (err) {
      console.error('[Alerts Panel] Failed to load alert rules:', err.message);
    }
  }

  const addAlertRuleForm = document.getElementById('addAlertRuleForm');
  if (addAlertRuleForm) {
    addAlertRuleForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const keywordEl = document.getElementById('alertRuleKeyword');
      const severityEl = document.getElementById('alertRuleSeverity');
      if (!keywordEl || !severityEl) return;

      const keyword = keywordEl.value.trim();
      const severity = severityEl.value;

      try {
        const res = await fetch('/api/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ keyword, severity })
        });

        if (!res.ok) throw new Error('Rule submission failed.');

        showToast(`Alert rule created for keyword "${keyword}"`, 'success');
        keywordEl.value = '';
        
        await refreshAlertRules();
        await refreshDashboardData();
      } catch (err) {
        showToast('Failed to add alert rule.', 'error');
      }
    });
  }

  window.deleteAlertRule = async function(id) {
    try {
      const res = await fetch(`/api/alerts/${id}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Delete rule failed.');
      showToast('Alert rule deleted.', 'success');
      await refreshAlertRules();
      await refreshDashboardData();
    } catch (err) {
      showToast('Failed to delete rule.', 'error');
    }
  };

  function updateTriggeredAlertsLog(jobs) {
    const logBody = document.getElementById('triggeredAlertsLogBody');
    const sidebarDot = document.getElementById('sidebarAlertDot');
    if (!logBody) return;

    const matches = [];
    jobs.forEach(job => {
      if (job.status === 'completed' && Array.isArray(job.triggeredAlerts)) {
        job.triggeredAlerts.forEach(alert => {
          matches.push({
            filename: job.originalName,
            jobId: job.jobId,
            keyword: alert.keyword,
            severity: alert.severity
          });
        });
      }
    });

    if (sidebarDot) {
      if (matches.length > 0) {
        sidebarDot.style.display = 'block';
      } else {
        sidebarDot.style.display = 'none';
      }
    }

    if (matches.length === 0) {
      logBody.innerHTML = `
        <tr>
          <td colspan="3" style="text-align: center; color: var(--text-secondary); padding: 24px;">
            No alert triggers matched in current feedback data.
          </td>
        </tr>
      `;
      return;
    }

    logBody.innerHTML = matches.map(match => {
      const sevClass = match.severity === 'critical' ? 'urgency-high' : 'urgency-medium';
      return `
        <tr>
          <td>
            <a href="#" onclick="viewJobDetails('${match.jobId}'); return false;" style="color: var(--accent-data); text-decoration: none; font-weight: 500;">
              ${escapeHtml(match.filename)}
            </a>
          </td>
          <td><strong style="color: var(--text-primary); font-family: monospace;">"${escapeHtml(match.keyword)}"</strong></td>
          <td><span class="badge ${sevClass}" style="font-size: 0.7rem; padding: 2px 6px;">${match.severity.toUpperCase()}</span></td>
        </tr>
      `;
    }).join('');
  }
}

/* ==========================================================================
   Helper Utilities
   ========================================================================== */
function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function getFileIcon(extension) {
  const ext = (extension || '').toLowerCase();
  
  // Return standard visual icons based on extensions
  let pathString = '';
  
  if (ext === 'form-submission') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#A855F7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="file-icon-svg" style="width: 18px; height: 18px;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><path d="M9 14h6"/><path d="M9 16h6"/></svg>`;
  } else if (ext === '.pdf') {
    // PDF Red Icon (rose red --accent-danger)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#F43F5E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="file-icon-svg"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>`;
  } else if (ext === '.docx') {
    // Word Blue Icon (violet --accent-primary)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="file-icon-svg"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>`;
  } else if (ext === '.mp3' || ext === '.wav') {
    // Audio Purple Icon (purple --accent-mixed)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#8B5CF6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="file-icon-svg"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
  } else if (ext === '.json' || ext === '.csv') {
    // Data Yellow Icon (cyan --accent-data)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#06B6D4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="file-icon-svg"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`;
  } else {
    // Default Text File Icon (muted --text-secondary)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#9B99B8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="file-icon-svg"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`;
  }
}

function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text).replace(/[&<>"']/g, function(m) { return map[m]; });
}
