const axios = require('axios');

const HF_API_KEY = process.env.HUGGINGFACE_API_KEY;

/**
 * Call Hugging Face API
 * @param {string} model 
 * @param {any} data 
 */
async function callHF(model, data) {
  if (!HF_API_KEY) {
    throw new Error('HUGGINGFACE_API_KEY is not defined in the environment.');
  }

  const response = await axios.post(
    `https://api-inference.huggingface.co/models/${model}`,
    data,
    {
      headers: {
        Authorization: `Bearer ${HF_API_KEY}`
      },
      timeout: 15000
    }
  );

  if (response.data && response.data.error) {
    throw new Error(response.data.error);
  }

  return response.data;
}

/**
 * Detect language of feedback text
 * @param {string} text 
 */
async function detectLanguage(text) {
  if (!text || typeof text !== 'string' || text.trim().length < 10) return 'en';
  
  const truncatedText = text.substring(0, 1000);
  
  try {
    const result = await callHF('papluca/xlm-roberta-base-language-detection', {
      inputs: truncatedText
    });
    
    // Result format: [[{"label": "en", "score": 0.9}, ...]]
    if (Array.isArray(result) && Array.isArray(result[0]) && result[0][0]) {
      const bestMatch = result[0][0];
      console.log(`[LanguageService] Language detected: ${bestMatch.label} (Score: ${bestMatch.score})`);
      return bestMatch.label;
    }
  } catch (err) {
    console.warn(`[LanguageService] Language detection failed: ${err.message}. Defaulting to 'en'.`);
  }
  return 'en';
}

/**
 * Translate feedback text to English
 * @param {string} text 
 * @param {string} sourceLang hi | fr | es | de
 */
async function translateText(text, sourceLang) {
  if (!text || typeof text !== 'string' || sourceLang === 'en') return text;

  const models = {
    hi: 'Helsinki-NLP/opus-mt-hi-en',
    fr: 'Helsinki-NLP/opus-mt-fr-en',
    es: 'Helsinki-NLP/opus-mt-es-en',
    de: 'Helsinki-NLP/opus-mt-de-en'
  };

  const model = models[sourceLang];
  if (!model) {
    console.log(`[LanguageService] Translation model not supported for language: ${sourceLang}. Skipping translation.`);
    return text;
  }

  try {
    const result = await callHF(model, {
      inputs: text
    });
    
    // Result format: [{"translation_text": "..."}]
    if (Array.isArray(result) && result[0] && result[0].translation_text) {
      console.log(`[LanguageService] Translated text successfully from ${sourceLang} using ${model}`);
      return result[0].translation_text;
    }
  } catch (err) {
    console.warn(`[LanguageService] Translation failed for ${sourceLang} using ${model}: ${err.message}. Using original text.`);
  }
  return text;
}

module.exports = {
  detectLanguage,
  translateText
};
