const axios = require('axios');

const HF_API_KEY = process.env.HUGGINGFACE_API_KEY;

/**
 * Call Hugging Face API with a single retry for model loading errors
 * @param {string} model 
 * @param {any} data 
 * @param {object} config 
 * @param {boolean} isRetry 
 */
async function callHF(model, data, config = {}, isRetry = false) {
  if (!HF_API_KEY) {
    throw new Error('HUGGINGFACE_API_KEY is not defined in the environment.');
  }

  try {
    const response = await axios.post(
      `https://api-inference.huggingface.co/models/${model}`,
      data,
      {
        headers: {
          Authorization: `Bearer ${HF_API_KEY}`,
          ...config.headers
        },
        timeout: 60000,
        ...config
      }
    );

    if (response.data && response.data.error) {
      throw new Error(response.data.error);
    }

    return response.data;
  } catch (err) {
    const errorMsg = err.response?.data?.error || err.message;
    const status = err.response?.status;
    
    console.error(`[HuggingFace API] Error invoking model ${model}:`, errorMsg, `(Status: ${status})`);

    // Model loading check
    const isModelLoading = (
      status === 503 ||
      (errorMsg && typeof errorMsg === 'string' && (
        errorMsg.toLowerCase().includes('loading') || 
        errorMsg.toLowerCase().includes('currently loading') ||
        errorMsg.toLowerCase().includes('estimated_time')
      ))
    );

    if (!isRetry && isModelLoading) {
      const delaySec = 20;
      console.log(`[HuggingFace API] Model ${model} is currently loading. Retrying in ${delaySec} seconds...`);
      await new Promise(resolve => setTimeout(resolve, delaySec * 1000));
      return callHF(model, data, config, true);
    }

    throw new Error(`Hugging Face API failed: ${errorMsg}`);
  }
}

/**
 * Perform Sentiment Analysis using cardiffnlp/twitter-roberta-base-sentiment-latest
 * @param {string} text 
 */
async function analyzeSentiment(text) {
  // Input validation
  if (!text || typeof text !== 'string') {
    return {
      label: 'neutral',
      scores: { positive: 0, negative: 0, neutral: 1, mixed: 0 }
    };
  }

  // RoBERTa models usually have a max sequence length (approx 512 tokens).
  // Let's truncate the text to prevent token overflow.
  const truncatedText = text.substring(0, 2000);

  const data = await callHF('cardiffnlp/twitter-roberta-base-sentiment-latest', {
    inputs: truncatedText
  });

  // Hugging Face returns an array of arrays of objects: [[ {label, score}, ... ]]
  const predictions = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  
  let positive = 0;
  let negative = 0;
  let neutral = 0;

  predictions.forEach(pred => {
    const label = (pred.label || '').toLowerCase();
    const score = pred.score || 0;

    if (label === 'positive' || label === 'label_2') {
      positive = score;
    } else if (label === 'negative' || label === 'label_0') {
      negative = score;
    } else if (label === 'neutral' || label === 'label_1') {
      neutral = score;
    }
  });

  // Determine label based on score thresholds & mixed heuristic
  let label = 'neutral';
  const maxScore = Math.max(positive, negative, neutral);

  if (maxScore === positive) label = 'positive';
  else if (maxScore === negative) label = 'negative';
  else label = 'neutral';

  // Mixed sentiment: multiple sentiments are relatively high (threshold 0.35)
  const threshold = 0.35;
  let highCount = 0;
  if (positive >= threshold) highCount++;
  if (negative >= threshold) highCount++;
  if (neutral >= threshold) highCount++;

  if (highCount >= 2) {
    label = 'mixed';
  }

  return {
    label,
    scores: { positive, negative, neutral }
  };
}

/**
 * Extract Entities using dslim/bert-base-NER
 * @param {string} text 
 */
async function extractEntities(text) {
  if (!text || typeof text !== 'string') {
    return [];
  }

  const truncatedText = text.substring(0, 2000);

  const data = await callHF('dslim/bert-base-NER', {
    inputs: truncatedText,
    parameters: {
      aggregation_strategy: 'simple'
    }
  });

  const rawEntities = Array.isArray(data) ? data : [];
  const entities = [];

  rawEntities.forEach(ent => {
    let type = ent.entity_group || ent.entity;
    if (!type) return;

    type = type.toUpperCase();
    if (type.includes('PER') || type.includes('PERSON')) {
      type = 'PERSON';
    } else if (type.includes('ORG')) {
      type = 'ORG';
    } else if (type.includes('LOC')) {
      type = 'LOC';
    } else {
      type = 'MISC';
    }

    let word = ent.word || '';
    // Clean subword tokens
    word = word.replace(/##/g, '').replace(/\s+/g, ' ').trim();
    if (!word || word.length < 2) return;

    entities.push({
      word,
      type,
      score: ent.score || 0
    });
  });

  // Filter duplicates
  const seen = new Set();
  return entities.filter(ent => {
    const key = `${ent.word.toLowerCase()}_${ent.type}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Transcribe Audio using openai/whisper-large-v3
 * @param {Buffer} audioBuffer 
 * @param {string} mimeType 
 */
async function transcribeAudio(audioBuffer, mimeType = 'audio/mpeg') {
  const data = await callHF(
    'openai/whisper-large-v3',
    audioBuffer,
    {
      headers: {
        'Content-Type': mimeType
      }
    }
  );

  return data.text || '';
}

module.exports = {
  analyzeSentiment,
  extractEntities,
  transcribeAudio
};
