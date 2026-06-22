const redisQueue = require('../queue/redisQueue');
const fileParser = require('../services/fileParser');
const hfService = require('../services/huggingfaceService');
const store = require('../db/sqlite');
const summaryWorker = require('./summaryWorker');
const languageService = require('../services/languageService');
const alertsStore = require('../db/alertsStore');

/**
 * Local Fallback Sentiment Engine
 * @param {string} text 
 */
function localSentiment(text) {
  const t = (text || '').toLowerCase();
  const pos = ['good','great','excellent','amazing','love','best','happy','fantastic','wonderful','positive','helpful','smooth','efficient','recommend','satisfied','perfect','outstanding','brilliant','superb','awesome'];
  const neg = ['bad','terrible','awful','hate','worst','poor','horrible','disappointed','broken','failed','slow','useless','error','issue','problem','frustrating','annoying','waste','negative','complaint'];
  let posScore = 0, negScore = 0;
  pos.forEach(w => { const r = new RegExp(`\\b${w}\\b`,'g'); posScore += (t.match(r)||[]).length; });
  neg.forEach(w => { const r = new RegExp(`\\b${w}\\b`,'g'); negScore += (t.match(r)||[]).length; });
  const total = posScore + negScore || 1;
  const posRatio = posScore / total;
  const negRatio = negScore / total;
  if (posRatio > 0.6) return { label: 'positive', scores: { positive: posRatio, negative: negRatio, neutral: 0.1, mixed: 0.05 } };
  if (negRatio > 0.6) return { label: 'negative', scores: { positive: posRatio, negative: negRatio, neutral: 0.1, mixed: 0.05 } };
  if (posScore > 0 && negScore > 0) return { label: 'mixed', scores: { positive: posRatio, negative: negRatio, neutral: 0.1, mixed: Math.min(posRatio, negRatio) } };
  return { label: 'neutral', scores: { positive: 0.1, negative: 0.1, neutral: 0.8, mixed: 0.05 } };
}

/**
 * Local Fallback NER Engine
 * @param {string} text 
 */
function localNER(text) {
  const entities = [];
  const capWords = (text || '').match(/\b[A-Z][a-z]{2,}\b/g) || [];
  const freq = {};
  capWords.forEach(w => { if (!['The','This','That','These','Those','When','Where','What','How','Why'].includes(w)) freq[w] = (freq[w]||0)+1; });
  Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,15).forEach(([word, count]) => {
    entities.push({ word, entity_group: 'MISC', score: 0.7, count });
  });
  return entities;
}

/**
 * Start the Sentiment Processing Worker loop
 */
async function start() {
  console.log('🤖 Sentiment Worker started and listening for jobs...');
  
  while (true) {
    let job = null;
    const startTime = Date.now();
    try {
      job = await redisQueue.dequeue('sentiment_queue');
      if (!job) {
        continue;
      }

      console.log(`[Worker] Job ${job.jobId}: parsing`);
      store.updateJob(job.jobId, { status: 'parsing' });

      // Step 1: Parse File
      let text = '';
      try {
        text = await fileParser.parseFile(job.filePath, job.fileType);
      } catch (parserErr) {
        const elapsed = Date.now() - startTime;
        console.error(`[Sentiment Worker] Job ${job.jobId} failed: ${parserErr.message}`);
        console.log(`[Worker] Job ${job.jobId}: failed in ${elapsed}ms: parsing error`);
        store.updateJob(job.jobId, {
          status: 'parse_failed',
          error: parserErr.message
        });
        continue;
      }

      // Step 1.5: Language Detection & Translation (Feature 5)
      let originalLanguage = 'en';
      let wasTranslated = false;
      let processedText = text;

      try {
        originalLanguage = await languageService.detectLanguage(text);
        if (originalLanguage !== 'en') {
          processedText = await languageService.translateText(text, originalLanguage);
          wasTranslated = processedText !== text;
        }
      } catch (langErr) {
        console.warn(`[Sentiment Worker] Language processing failed for job ${job.jobId}: ${langErr.message}`);
      }

      // Step 1.7: Keyword Alert Check (Feature 4)
      const triggeredAlerts = [];
      try {
        const rules = alertsStore.getRules();
        const lowerText = processedText.toLowerCase();
        rules.forEach(rule => {
          if (lowerText.includes(rule.keyword.toLowerCase())) {
            triggeredAlerts.push({
              keyword: rule.keyword,
              severity: rule.severity
            });
          }
        });
        if (triggeredAlerts.length > 0) {
          console.log(`[Sentiment Worker] Job ${job.jobId} triggered alerts:`, triggeredAlerts);
        }
      } catch (alertErr) {
        console.warn(`[Sentiment Worker] Alert triggers check failed for job ${job.jobId}: ${alertErr.message}`);
      }

      // Step 2: Analyze Sentiment
      console.log(`[Worker] Job ${job.jobId}: analyzing`);
      store.updateJob(job.jobId, { 
        status: 'analyzing', 
        text: processedText,
        originalLanguage,
        wasTranslated,
        triggeredAlerts
      });

      let sentiment, entities;
      try {
        sentiment = await hfService.analyzeSentiment(processedText);
        entities = await hfService.extractEntities(processedText);
      } catch (hfErr) {
        const isNetworkError = hfErr.message.includes('ENOTFOUND') || 
                               hfErr.message.includes('ETIMEDOUT') || 
                               hfErr.message.includes('ECONNREFUSED') || 
                               hfErr.message.includes('EAI_AGAIN');

        if (isNetworkError) {
          console.warn(`[Sentiment Worker] Network/DNS offline (${hfErr.message}). Falling back to local engines immediately.`);
          sentiment = localSentiment(processedText);
          const rawEntities = localNER(processedText);
          entities = rawEntities.map(e => ({
            word: e.word,
            type: e.entity_group || 'MISC',
            score: e.score || 0.7
          }));
        } else {
          console.warn(`[Sentiment Worker] Hugging Face analysis failed: ${hfErr.message}. Retrying once in 20 seconds...`);
          // Wait 20 seconds
          await new Promise(resolve => setTimeout(resolve, 20000));
          
          try {
            sentiment = await hfService.analyzeSentiment(processedText);
            entities = await hfService.extractEntities(processedText);
          } catch (retryErr) {
            console.warn(`[Sentiment Worker] Hugging Face retry failed: ${retryErr.message}. Falling back to local sentiment/NER fallbacks.`);
            sentiment = localSentiment(processedText);
            const rawEntities = localNER(processedText);
            entities = rawEntities.map(e => ({
              word: e.word,
              type: e.entity_group || 'MISC',
              score: e.score || 0.7
            }));
          }
        }
      }

      // Update store state with parsed sentiment & entities
      const updatedJob = store.updateJob(job.jobId, {
        sentiment,
        entities,
        status: 'analyzed'
      });

      // Step 3: Trigger summary worker inline
      console.log(`[Worker] Job ${job.jobId}: summarizing`);
      store.updateJob(job.jobId, { status: 'summarizing' });

      await summaryWorker.processJob(updatedJob, startTime);

    } catch (err) {
      const elapsed = Date.now() - startTime;
      const jobIdStr = job ? job.jobId : 'Unknown';
      console.error(`[Sentiment Worker] Job ${jobIdStr} failed: ${err.message}`);
      console.log(`[Worker] Job ${jobIdStr}: failed in ${elapsed}ms: unexpected error`);
      
      if (job && job.jobId) {
        store.updateJob(job.jobId, {
          status: 'failed',
          error: `Processing error: ${err.message}`
        });
      }
      
      // Prevent tight loop crash
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

module.exports = {
  start
};
