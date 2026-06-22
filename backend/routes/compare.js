const express = require('express');
const router = express.Router();
const sqlite = require('../db/sqlite');
const Anthropic = require('@anthropic-ai/sdk');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
let anthropicClient = null;

if (ANTHROPIC_API_KEY) {
  anthropicClient = new Anthropic({
    apiKey: ANTHROPIC_API_KEY
  });
}

/**
 * Strip markdown code fences if present in the response
 * @param {string} text 
 */
function stripMarkdown(text) {
  let cleaned = (text || '').trim();
  cleaned = cleaned.replace(/^```json\s*/i, '');
  cleaned = cleaned.replace(/^```\s*/, '');
  cleaned = cleaned.replace(/\s*```$/, '');
  return cleaned.trim();
}

/**
 * Calculate Jaccard similarity between two arrays of keywords/themes
 */
function localCompareFallback(jobA, jobB) {
  console.log(`[Compare API] Generating local offline comparison between ${jobA.originalName} and ${jobB.originalName}`);
  
  const themesA = (jobA.summary?.keyThemes || []).map(t => t.toLowerCase().trim());
  const themesB = (jobB.summary?.keyThemes || []).map(t => t.toLowerCase().trim());
  
  const setA = new Set(themesA);
  const setB = new Set(themesB);
  
  const commonThemes = themesA.filter(t => setB.has(t));
  const uniqueToA = themesA.filter(t => !setB.has(t)).map(t => `Focuses on ${t}`);
  const uniqueToB = themesB.filter(t => !setA.has(t)).map(t => `Focuses on ${t}`);
  
  // Jaccard similarity score
  const unionSize = new Set([...themesA, ...themesB]).size || 1;
  const similarity_score = Math.round((commonThemes.length / unionSize) * 100) || 20; // 20% base similarity if themes list is empty or minimal

  if (uniqueToA.length === 0) uniqueToA.push('General topics');
  if (uniqueToB.length === 0) uniqueToB.push('General topics');

  // Determine shift
  const labelA = jobA.sentiment?.label || 'neutral';
  const labelB = jobB.sentiment?.label || 'neutral';
  let sentiment_shift = 'similar';
  if (labelA === 'negative' && labelB !== 'negative') {
    sentiment_shift = `"${jobA.originalName}" is more negative`;
  } else if (labelB === 'negative' && labelA !== 'negative') {
    sentiment_shift = `"${jobB.originalName}" is more negative`;
  } else if (labelA === 'positive' && labelB !== 'positive') {
    sentiment_shift = `"${jobB.originalName}" is more negative`;
  } else if (labelB === 'positive' && labelA !== 'positive') {
    sentiment_shift = `"${jobA.originalName}" is more negative`;
  }

  const combined_recommendation = `Analyze the overlapping issues relating to ${commonThemes.join(', ') || 'user complaints'} and review unique points on both items.`;

  return {
    similarity_score,
    common_themes: commonThemes.length > 0 ? commonThemes : ['User Experience', 'General Operations'],
    unique_to_a: uniqueToA,
    unique_to_b: uniqueToB,
    sentiment_shift,
    combined_recommendation
  };
}

// POST /api/compare
router.post('/', async (req, res) => {
  try {
    const { jobIdA, jobIdB } = req.body;

    if (!jobIdA || !jobIdB) {
      return res.status(400).json({ error: 'Both jobIdA and jobIdB are required parameters.' });
    }

    const jobA = sqlite.getJob(jobIdA);
    const jobB = sqlite.getJob(jobIdB);

    if (!jobA || !jobB) {
      return res.status(404).json({ error: 'One or both of the specified feedback items could not be found.' });
    }

    // Fallback immediately if Claude is not configured
    if (!anthropicClient) {
      const comparison = localCompareFallback(jobA, jobB);
      return res.json(comparison);
    }

    const systemPrompt = `You are a feedback comparative analyst. Compare the following two feedback summaries and return ONLY a valid JSON object matching this exact structure:
{
  "similarity_score": 0-100,
  "common_themes": ["theme1", "theme2"],
  "unique_to_a": ["point unique to file A"],
  "unique_to_b": ["point unique to file B"],
  "sentiment_shift": "A is more negative / B is more positive / similar",
  "combined_recommendation": "combined actionable next step"
}`;

    const promptText = `Compare these two feedback files:

File A: "${jobA.originalName}"
Summary: ${JSON.stringify(jobA.summary || {})}
Sentiment: ${jobA.sentiment?.label || 'neutral'}

File B: "${jobB.originalName}"
Summary: ${JSON.stringify(jobB.summary || {})}
Sentiment: ${jobB.sentiment?.label || 'neutral'}

Please compile the comparison JSON object.`;

    console.log(`[Compare API] Requesting AI comparison for ${jobA.originalName} and ${jobB.originalName}`);
    
    const response = await anthropicClient.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 800,
      temperature: 0.1,
      system: systemPrompt,
      messages: [{ role: 'user', content: promptText }]
    });

    const responseText = response.content[0].text;
    const strippedText = stripMarkdown(responseText);

    try {
      const comparison = JSON.parse(strippedText);
      return res.json(comparison);
    } catch (parseErr) {
      console.warn('[Compare API] Failed to parse AI comparison response as JSON. Falling back to local comparison:', parseErr.message);
      const comparison = localCompareFallback(jobA, jobB);
      return res.json(comparison);
    }

  } catch (err) {
    console.error('[Compare API] Comparison error:', err.message);
    try {
      const jobA = sqlite.getJob(req.body.jobIdA);
      const jobB = sqlite.getJob(req.body.jobIdB);
      if (jobA && jobB) {
        const comparison = localCompareFallback(jobA, jobB);
        return res.json(comparison);
      }
    } catch (e) {
      // Ignore
    }
    return res.status(500).json({ error: `Comparison processing failed: ${err.message}` });
  }
});

module.exports = router;
