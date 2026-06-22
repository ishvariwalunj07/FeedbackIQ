const Redis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
let redisClient = null;
let useLocalQueue = false;

// Local queue fallback structures
const localQueues = {
  sentiment_queue: [],
  summary_queue: []
};

try {
  console.log(`Connecting to Redis at: ${REDIS_URL}`);
  redisClient = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 1, // Fail fast to trigger fallback
    connectTimeout: 2000,
    enableOfflineQueue: false
  });

  redisClient.on('error', (err) => {
    if (!useLocalQueue) {
      console.warn(`⚠️ Redis unavailable (${err.message}). Using in-memory queue — data will not persist across restarts.`);
      useLocalQueue = true;
    }
  });

  redisClient.on('connect', () => {
    console.log('✅ Connected to Redis successfully.');
    useLocalQueue = false;
  });
} catch (err) {
  console.warn(`⚠️ Redis unavailable (${err.message}). Using in-memory queue — data will not persist across restarts.`);
  useLocalQueue = true;
}

/**
 * Check if Redis connection is active and not using local fallback
 */
function isRedisAvailable() {
  return !useLocalQueue && redisClient !== null && redisClient.status === 'ready';
}

/**
 * Enqueue job data into a queue
 * @param {string} queueName 
 * @param {object} jobData 
 */
async function enqueue(queueName, jobData) {
  if (!useLocalQueue && redisClient && redisClient.status === 'ready') {
    try {
      await redisClient.lpush(queueName, JSON.stringify(jobData));
      return;
    } catch (err) {
      console.warn(`⚠️ Redis unavailable (${err.message}). Using in-memory queue — data will not persist across restarts.`);
      useLocalQueue = true;
    }
  }

  // Local fallback enqueue
  if (!localQueues[queueName]) {
    localQueues[queueName] = [];
  }
  localQueues[queueName].push(jobData);
}

/**
 * Dequeue job data from a queue (polls if empty)
 * @param {string} queueName 
 */
async function dequeue(queueName) {
  if (!useLocalQueue && redisClient && redisClient.status === 'ready') {
    try {
      // BRPOP returns [key, value]
      const result = await redisClient.brpop(queueName, 2); // timeout 2 seconds to check status
      if (result) {
        return JSON.parse(result[1]);
      }
      return null; // Return null on Redis empty timeout so we do not fall through to local queue
    } catch (err) {
      console.warn(`⚠️ Redis unavailable (${err.message}). Using in-memory queue — data will not persist across restarts.`);
      useLocalQueue = true;
    }
  }

  // Local fallback dequeue (polls for 2 seconds, then returns null so worker can loop again)
  return new Promise((resolve) => {
    let attempts = 0;
    const interval = setInterval(() => {
      const queue = localQueues[queueName] || [];
      if (queue.length > 0) {
        clearInterval(interval);
        resolve(queue.shift());
        return;
      }
      attempts++;
      if (attempts >= 4) { // 4 * 500ms = 2s timeout
        clearInterval(interval);
        resolve(null);
      }
    }, 500);
  });
}

module.exports = {
  enqueue,
  dequeue,
  isRedisAvailable
};
