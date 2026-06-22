/**
 * Charts Initialization and Management Wrapper for Chart.js
 * Deep Violet Intelligence Theme Colors
 */

let sentimentChart = null;
let trendChart = null;

/**
 * Initialize or update the Sentiment Distribution Donut Chart
 * @param {HTMLCanvasElement} canvas 
 * @param {object} distribution { positive, negative, neutral, mixed }
 */
function initSentimentChart(canvas, distribution) {
  if (!canvas) return;

  const data = [
    distribution.positive || 0,
    distribution.negative || 0,
    distribution.neutral || 0,
    distribution.mixed || 0
  ];

  const total = data.reduce((a, b) => a + b, 0);
  const isEmpty = total === 0;

  // Destroy previous instance to re-configure plugins/datasets cleanly
  if (sentimentChart) {
    sentimentChart.destroy();
    sentimentChart = null;
  }

  const chartData = isEmpty ? [1, 0, 0, 0] : data;
  const bgColors = isEmpty
    ? ['#1A1A26', '#1A1A26', '#1A1A26', '#1A1A26']
    : [
        '#10B981',  // positive: emerald green
        '#F43F5E',  // negative: rose red
        '#F59E0B',  // neutral: amber
        '#8B5CF6'   // mixed: purple
      ];

  const borderColors = isEmpty
    ? ['#2D2D44', '#2D2D44', '#2D2D44', '#2D2D44']
    : bgColors;

  const ctx = canvas.getContext('2d');
  
  // Custom plugin to draw center text
  const centerTextPlugin = {
    id: 'centerText',
    beforeDraw(chart) {
      const { ctx, width, height } = chart;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      if (isEmpty) {
        ctx.font = '600 14px "Inter", sans-serif';
        ctx.fillStyle = '#9B99B8';
        ctx.fillText('Awaiting Data', width / 2, height / 2);
      } else {
        ctx.font = '500 11px "Inter", sans-serif';
        ctx.fillStyle = '#9B99B8';
        ctx.fillText('TOTAL ITEMS', width / 2, height / 2 - 10);
        
        ctx.font = 'bold 22px "Inter", sans-serif';
        ctx.fillStyle = '#F1F0FF';
        ctx.fillText(total.toString(), width / 2, height / 2 + 10);
      }
      ctx.restore();
    }
  };

  sentimentChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: isEmpty ? ['No Data'] : ['Positive', 'Negative', 'Neutral', 'Mixed'],
      datasets: [{
        data: chartData,
        backgroundColor: bgColors,
        borderColor: borderColors,
        borderWidth: isEmpty ? 1 : 1.5,
        hoverOffset: isEmpty ? 0 : 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          display: !isEmpty,
          labels: {
            color: '#9B99B8', // --text-secondary
            font: {
              family: 'Inter',
              size: 12,
              weight: '500'
            },
            padding: 15,
            usePointStyle: true,
            pointStyle: 'circle'
          }
        },
        tooltip: {
          enabled: !isEmpty,
          backgroundColor: '#12121A', // --bg-surface
          titleColor: '#F1F0FF',       // --text-primary
          bodyColor: '#9B99B8',        // --text-secondary
          borderColor: '#2D2D44',      // --border
          borderWidth: 1,
          padding: 10,
          displayColors: true,
          boxWidth: 8,
          boxHeight: 8,
          boxPadding: 4,
          usePointStyle: true
        }
      },
      cutout: '72%'
    },
    plugins: [centerTextPlugin]
  });
}

/**
 * Initialize or update the Submission Trend Line Chart (Uploaded vs Completed)
 * @param {HTMLCanvasElement} canvas 
 * @param {array} trendData Array of { date, uploaded, completed }
 */
function initTrendChart(canvas, trendData) {
  if (!canvas) return;

  // Format YYYY-MM-DD to short date e.g. "Jun 22"
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const labels = trendData.map(item => {
    try {
      const parts = item.date.split('-');
      if (parts.length === 3) {
        const monthIndex = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        return `${months[monthIndex]} ${day}`;
      }
      return item.date;
    } catch (e) {
      return item.date;
    }
  });

  const uploadedPoints = trendData.map(item => item.uploaded || 0);
  const completedPoints = trendData.map(item => item.completed || 0);

  if (trendChart) {
    trendChart.destroy();
    trendChart = null;
  }

  const ctx = canvas.getContext('2d');
  
  // Gradients for area fills
  const uploadGradient = ctx.createLinearGradient(0, 0, 0, 250);
  uploadGradient.addColorStop(0, 'rgba(6, 182, 212, 0.25)');
  uploadGradient.addColorStop(1, 'rgba(6, 182, 212, 0.0)');

  const completeGradient = ctx.createLinearGradient(0, 0, 0, 250);
  completeGradient.addColorStop(0, 'rgba(139, 92, 246, 0.25)');
  completeGradient.addColorStop(1, 'rgba(139, 92, 246, 0.0)');

  trendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Uploaded',
          data: uploadedPoints,
          borderColor: '#06B6D4', // cyan
          borderWidth: 2,
          backgroundColor: uploadGradient,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: '#06B6D4',
          pointBorderColor: '#0A0A0F',
          pointBorderWidth: 1.5,
          pointRadius: 3.5,
          pointHoverRadius: 5.5
        },
        {
          label: 'Completed',
          data: completedPoints,
          borderColor: '#8B5CF6', // purple/violet
          borderWidth: 2,
          backgroundColor: completeGradient,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: '#8B5CF6',
          pointBorderColor: '#0A0A0F',
          pointBorderWidth: 1.5,
          pointRadius: 3.5,
          pointHoverRadius: 5.5
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: 'top',
          align: 'end',
          labels: {
            color: '#9B99B8',
            font: {
              family: 'Inter',
              size: 11
            },
            boxWidth: 12,
            boxHeight: 6,
            usePointStyle: false
          }
        },
        tooltip: {
          backgroundColor: '#12121A',
          titleColor: '#F1F0FF',
          bodyColor: '#9B99B8',
          borderColor: '#2D2D44',
          borderWidth: 1,
          padding: 10,
          displayColors: true,
          boxWidth: 8,
          boxHeight: 8,
          usePointStyle: true
        }
      },
      scales: {
        x: {
          grid: {
            color: 'rgba(45, 45, 68, 0.4)',
            drawBorder: false
          },
          ticks: {
            color: '#9B99B8',
            font: {
              family: 'Inter',
              size: 11
            }
          }
        },
        y: {
          grid: {
            color: 'rgba(45, 45, 68, 0.4)',
            drawBorder: false
          },
          ticks: {
            color: '#9B99B8',
            font: {
              family: 'Inter',
              size: 11
            },
            stepSize: 1,
            precision: 0,
            beginAtZero: true
          }
        }
      }
    }
  });
}

// Attach to window object for access by main.js
window.FeedbackCharts = {
  initSentimentChart,
  initTrendChart
};
