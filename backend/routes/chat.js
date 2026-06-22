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

// Local offline query responder
function generateOfflineChatReply(message, jobs) {
  const msg = (message || '').toLowerCase();
  
  if (msg.includes('complaint') || msg.includes('negative') || msg.includes('issue') || msg.includes('bad')) {
    const negativeJobs = jobs.filter(j => j.sentiment?.label === 'negative');
    if (negativeJobs.length === 0) {
      return "Based on my offline analysis, there are no feedback records with negative sentiment currently processed.";
    }
    let reply = `Based on my offline analysis, here are the feedback records containing negative sentiment:\n\n`;
    negativeJobs.forEach(j => {
      reply += `- **${j.originalName}**: ${j.summary?.executiveSummary || j.summary?.raw || 'No summary available.'}\n`;
      if (Array.isArray(j.summary?.topIssues) && j.summary.topIssues.length > 0) {
        reply += `  *Issues identified:* ${j.summary.topIssues.join(', ')}\n`;
      }
    });
    return reply;
  }
  
  if (msg.includes('summar') || msg.includes('all feedback') || msg.includes('everything') || msg.includes('list')) {
    if (jobs.length === 0) {
      return "No feedback records have been processed and completed yet. Please upload files or submit text via the portal.";
    }
    let reply = `Here is an offline summary of the processed feedback records (${jobs.length} completed items):\n\n`;
    jobs.forEach((j, index) => {
      reply += `${index + 1}. **${j.originalName}** (Sentiment: **${j.sentiment?.label || 'N/A'}**)\n`;
      reply += `   *Summary:* ${j.summary?.executiveSummary || j.summary?.raw || 'N/A'}\n`;
      if (j.summary?.recommendedAction) {
        reply += `   *Recommendation:* ${j.summary.recommendedAction}\n`;
      }
      reply += '\n';
    });
    return reply;
  }
  
  if (msg.includes('action') || msg.includes('recommend') || msg.includes('do first') || msg.includes('next steps')) {
    const jobsWithRec = jobs.filter(j => j.summary?.recommendedAction);
    if (jobsWithRec.length === 0) {
      return "No actionable recommendations are currently available in the feedback dataset.";
    }
    let reply = "Here are the top recommended actions identified from the processed feedback data:\n\n";
    jobsWithRec.forEach(j => {
      reply += `- **${j.originalName}**: ${j.summary.recommendedAction}\n`;
    });
    return reply;
  }

  // General search capability in offline mode
  const matchingJobs = [];
  jobs.forEach(j => {
    const textToSearch = `${j.originalName} ${j.text || ''} ${JSON.stringify(j.summary || {})}`.toLowerCase();
    if (textToSearch.includes(msg)) {
      matchingJobs.push(j);
    }
  });

  if (matchingJobs.length > 0) {
    let reply = `Operating in offline fallback mode. I found ${matchingJobs.length} records matching your query:\n\n`;
    matchingJobs.slice(0, 5).forEach(j => {
      reply += `- **${j.originalName}** (${j.sentiment?.label}): ${j.summary?.executiveSummary || 'No summary available.'}\n`;
    });
    return reply;
  }
  
  return "I am operating in Offline Mode (no Anthropic API key configured). I can help answer questions such as 'What are the top complaints?', 'Which files had negative sentiment?', 'What action should I take first?', or 'Summarize all feedback'.";
}

// POST /api/chat
router.post('/', async (req, res) => {
  try {
    const { message, history } = req.body;
    
    if (!message) {
      return res.status(400).json({ error: 'Message content is required.' });
    }

    // Retrieve all completed jobs from SQLite
    const completedJobs = sqlite.getAllJobs().filter(j => j.status === 'completed');

    // If client is not configured, fall back to offline query responder immediately
    if (!anthropicClient) {
      console.log('[Chat API] Anthropic API key missing — running local search fallback.');
      const reply = generateOfflineChatReply(message, completedJobs);
      return res.json({ reply });
    }

    // Build context string from jobs
    let contextStr = 'Here is the processed feedback data available to you:\n\n';
    completedJobs.forEach(job => {
      contextStr += `=== RECORD ===\n`;
      contextStr += `Filename: ${job.originalName}\n`;
      contextStr += `Source Type: ${job.fileType}\n`;
      contextStr += `Sentiment: ${job.sentiment?.label || 'N/A'}\n`;
      contextStr += `AI Executive Summary: ${job.summary?.executiveSummary || job.summary?.raw || 'N/A'}\n`;
      if (Array.isArray(job.summary?.topIssues) && job.summary.topIssues.length > 0) {
        contextStr += `Top Issues: ${job.summary.topIssues.join(', ')}\n`;
      }
      if (Array.isArray(job.summary?.keyThemes) && job.summary.keyThemes.length > 0) {
        contextStr += `Key Themes: ${job.summary.keyThemes.join(', ')}\n`;
      }
      if (job.summary?.recommendedAction) {
        contextStr += `Action Recommendation: ${job.summary.recommendedAction}\n`;
      }
      if (Array.isArray(job.entities) && job.entities.length > 0) {
        const entStr = job.entities.map(e => `${e.word} (${e.type})`).join(', ');
        contextStr += `Named Entities: ${entStr}\n`;
      }
      contextStr += `==============\n\n`;
    });

    const systemPrompt = `You are FeedbackIQ Assistant, an expert analyst. You have access to the following feedback data that has been processed. Answer the user's questions accurately based only on this data. If the answer isn't in the data, say so clearly. Be concise and insightful.\n\n${contextStr}`;

    // Map chat history format to Anthropic Messages standard API
    const messages = [];
    if (Array.isArray(history)) {
      history.forEach(h => {
        const role = h.role || (h.sender === 'user' ? 'user' : 'assistant');
        const content = h.content || h.text;
        if (role && content) {
          messages.push({
            role: role === 'ai' ? 'assistant' : role,
            content: String(content)
          });
        }
      });
    }
    
    messages.push({
      role: 'user',
      content: String(message)
    });

    console.log(`[Chat API] Sending message to Claude (History length: ${messages.length - 1})`);
    
    const response = await anthropicClient.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 800,
      temperature: 0.2,
      system: systemPrompt,
      messages: messages
    });

    const reply = response.content[0].text;
    return res.json({ reply });

  } catch (err) {
    console.error('[Chat API] Error in chat processing:', err.message);
    
    // Fallback on unexpected Anthropic API error
    try {
      const completedJobs = sqlite.getAllJobs().filter(j => j.status === 'completed');
      const reply = generateOfflineChatReply(req.body.message, completedJobs);
      return res.json({ reply });
    } catch (fallbackErr) {
      return res.status(500).json({ error: `Chat engine failure: ${err.message}` });
    }
  }
});

module.exports = router;
