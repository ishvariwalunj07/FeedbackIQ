const Anthropic = require('@anthropic-ai/sdk');
const store = require('../db/sqlite');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
let anthropicClient = null;

if (ANTHROPIC_API_KEY) {
  anthropicClient = new Anthropic({
    apiKey: ANTHROPIC_API_KEY
  });
}

/**
 * Generate a local text-based fallback summary when API fails
 * @param {string} text 
 */
function localSummaryFallback(text) {
  const cleanText = text || '';
  // 1. Executive Summary - first 3 sentences
  const sentences = cleanText.split(/[.!?]\s+/).map(s => s.trim()).filter(s => s.length > 0);
  let executive_summary = sentences.slice(0, 3).join('. ');
  if (executive_summary && !executive_summary.endsWith('.')) {
    executive_summary += '.';
  }
  if (!executive_summary) {
    executive_summary = 'General feedback response collected for processing.';
  }

  // 2. Key Themes - top 3 words of length >= 4
  const words = cleanText.toLowerCase().match(/\b[a-z]{4,}\b/g) || [];
  const stopwords = new Set([
    'the', 'with', 'this', 'that', 'they', 'them', 'their', 'from', 'have', 'were', 'been', 'would', 
    'could', 'should', 'about', 'there', 'their', 'then', 'than', 'here', 'some', 'other', 'your', 
    'feedback', 'product', 'system', 'engine', 'engineers', 'service', 'customer', 'users'
  ]);
  const wordFreq = {};
  words.forEach(w => {
    if (!stopwords.has(w)) {
      wordFreq[w] = (wordFreq[w] || 0) + 1;
    }
  });

  const key_themes = Object.entries(wordFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(entry => entry[0]);

  if (key_themes.length === 0) {
    key_themes.push('general', 'system', 'user');
  }

  // 3. Top Issues
  const top_issues = key_themes.map(theme => `Review and check performance relating to ${theme}`);

  // 4. Action Recommendation
  const recommended_action = `Perform verification checks on identified themes: ${key_themes.join(', ')}.`;

  return {
    executive_summary,
    top_issues,
    recommended_action,
    key_themes,
    urgency_level: 'medium'
  };
}

/**
 * Strip markdown code fences if present in the response
 * @param {string} text 
 */
function stripMarkdown(text) {
  let cleaned = (text || '').trim();
  // Remove starting ```json or ```
  cleaned = cleaned.replace(/^```json\s*/i, '');
  cleaned = cleaned.replace(/^```\s*/, '');
  // Remove trailing ```
  cleaned = cleaned.replace(/\s*```$/, '');
  return cleaned.trim();
}

/**
 * Main process function called inline from sentimentWorker
 * @param {object} job 
 * @param {number} startTime timestamp when job processing started
 */
async function processJob(job, startTime) {
  if (!job) return;

  const systemPrompt = `You are an enterprise feedback analyst. Analyze the following feedback text and respond ONLY with a valid JSON object (no markdown, no preamble) in this exact structure:
{
  "executive_summary": "2-3 sentence summary of the overall feedback",
  "top_issues": ["Issue 1", "Issue 2", "Issue 3"],
  "recommended_action": "One specific actionable recommendation",
  "key_themes": ["theme1", "theme2", "theme3"],
  "urgency_level": "low|medium|high"
}`;

  let summary = null;

  if (anthropicClient) {
    try {
      const response = await anthropicClient.messages.create({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 1000,
        temperature: 0.1,
        system: systemPrompt,
        messages: [{ role: 'user', content: `Feedback text to analyze:\n\n${job.text}` }]
      });

      const outputText = response.content[0].text;
      const strippedText = stripMarkdown(outputText);

      try {
        summary = JSON.parse(strippedText);
      } catch (jsonErr) {
        console.warn(`[Summary Worker] JSON parse failed on Claude response, attempting string extraction: ${jsonErr.message}`);
        // Fallback: search for first '{' and last '}'
        const firstBrace = strippedText.indexOf('{');
        const lastBrace = strippedText.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1) {
          try {
            summary = JSON.parse(strippedText.substring(firstBrace, lastBrace + 1));
          } catch (e) {
            console.error('[Summary Worker] Regex JSON extraction failed. Using fallback.');
          }
        }
      }
    } catch (apiErr) {
      console.error(`[Summary Worker] Anthropic Claude API call failed: ${apiErr.message}`);
    }
  } else {
    console.warn('[Summary Worker] ANTHROPIC_API_KEY not defined. Falling back to local summarizer.');
  }

  // Fallback if API failed or JSON parse failed
  if (!summary) {
    console.log(`[Summary Worker] Generating local fallback insights for job ${job.jobId}...`);
    summary = localSummaryFallback(job.text);
  }

  // Update store status and completion details
  store.updateJob(job.jobId, {
    summary,
    status: 'completed'
  });

  const elapsed = Date.now() - startTime;
  console.log(`[Worker] Job ${job.jobId}: completed in ${elapsed}ms`);
}

/**
 * Placeholder start loop (needed for backwards compatibility since server.js calls it on boot)
 */
async function start() {
  console.log('🤖 Summary Worker start loop registered. Listening inline from Sentiment Worker.');
  // Do nothing since sentimentWorker calls processJob inline
}

module.exports = {
  start,
  processJob
};
