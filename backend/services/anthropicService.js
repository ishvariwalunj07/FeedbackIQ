const Anthropic = require('@anthropic-ai/sdk');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

let anthropicClient = null;

if (ANTHROPIC_API_KEY) {
  anthropicClient = new Anthropic({
    apiKey: ANTHROPIC_API_KEY
  });
}

/**
 * Generate AI Summary using Claude 3.5 Sonnet
 * @param {string} text 
 */
async function generateSummary(text) {
  if (!anthropicClient) {
    throw new Error('ANTHROPIC_API_KEY is not defined in the environment.');
  }

  if (!text || typeof text !== 'string') {
    return {
      raw: 'No feedback content available to summarize.',
      executiveSummary: 'No feedback content available.',
      topIssues: [],
      recommendedAction: 'N/A'
    };
  }

  const prompt = `You are an executive insights assistant. Summarize the following feedback into:
1) A 3-sentence executive summary
2) Top 3 issues as bullet points
3) One recommended action

Format your output exactly as follows:
[EXECUTIVE SUMMARY]
<3-sentence executive summary>

[TOP ISSUES]
- <issue 1>
- <issue 2>
- <issue 3>

[RECOMMENDED ACTION]
<recommended action>

Do not include any conversational intro or outro. Be extremely concise and direct.

Feedback text:
${text.substring(0, 15000)} // Truncate to stay within prompt limits safely`;

  try {
    const response = await anthropicClient.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 1000,
      temperature: 0.1,
      messages: [{ role: 'user', content: prompt }]
    });

    const outputText = response.content[0].text;
    return parseClaudeResponse(outputText);
  } catch (err) {
    console.error('[Anthropic API] Error generating summary:', err.message);
    throw new Error(`Anthropic API failed: ${err.message}`);
  }
}

/**
 * Parse the structured Claude response
 * @param {string} text 
 */
function parseClaudeResponse(text) {
  const result = {
    raw: text,
    executiveSummary: '',
    topIssues: [],
    recommendedAction: ''
  };

  const summaryMatch = text.match(/\[EXECUTIVE SUMMARY\]([\s\S]*?)(?=\[TOP ISSUES\]|$)/i);
  const issuesMatch = text.match(/\[TOP ISSUES\]([\s\S]*?)(?=\[RECOMMENDED ACTION\]|$)/i);
  const actionMatch = text.match(/\[RECOMMENDED ACTION\]([\s\S]*?)$/i);

  if (summaryMatch) {
    result.executiveSummary = summaryMatch[1].trim();
  }
  if (issuesMatch) {
    result.topIssues = issuesMatch[1]
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .map(line => line.replace(/^-\s*/, '').trim())
      .filter(line => line.length > 0)
      .slice(0, 3); // Restrict to top 3 issues
  }
  if (actionMatch) {
    result.recommendedAction = actionMatch[1].trim();
  }

  // Fallback: If parsing fails, store the whole text in the executiveSummary
  if (!result.executiveSummary && !result.recommendedAction) {
    result.executiveSummary = text;
  }

  return result;
}

module.exports = {
  generateSummary
};
