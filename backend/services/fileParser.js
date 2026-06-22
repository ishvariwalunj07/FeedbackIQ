const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const huggingfaceService = require('./huggingfaceService');

/**
 * Parse uploaded files and return extracted text with a 4-level fallback for PDFs
 * @param {string} filePath 
 * @param {string} fileType 
 */
async function parseFile(filePath, fileType) {
  const ext = (fileType || '').replace('.', '').toLowerCase();

  if (ext === 'pdf') {
    // Level 1: pdf-parse with timeout
    try {
      const buffer = fs.readFileSync(filePath);
      const data = await Promise.race([
        pdfParse(buffer, { max: 0 }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 15000))
      ]);
      if (data.text && data.text.trim().length > 20) {
        console.log('[FileParser] PDF parsed via: pdf-parse');
        return data.text;
      }
    } catch (e) { 
      console.log('[FileParser] pdf-parse failed:', e.message); 
    }

    // Level 2: pdfjs-dist
    try {
      const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');
      const buffer = fs.readFileSync(filePath);
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map(item => item.str).join(' ') + '\n';
      }
      if (text.trim().length > 20) {
        console.log('[FileParser] PDF parsed via: pdfjs-dist');
        return text;
      }
    } catch (e) { 
      console.log('[FileParser] pdfjs-dist failed:', e.message); 
    }

    // Level 3: raw ASCII string extraction from buffer
    try {
      const buffer = fs.readFileSync(filePath);
      const raw = buffer.toString('latin1');
      const strings = raw.match(/[\x20-\x7E]{6,}/g) || [];
      const text = strings.filter(s => /[a-zA-Z]{3,}/.test(s)).join(' ');
      if (text.length > 50) {
        console.log('[FileParser] PDF parsed via: raw buffer extraction');
        return text;
      }
    } catch (e) { 
      console.log('[FileParser] raw extraction failed:', e.message); 
    }

    // Level 4: return placeholder so pipeline continues
    console.log('[FileParser] All PDF methods failed — using placeholder text');
    return 'This document could not be parsed automatically. The content may be scanned, encrypted, or image-based. Manual review is recommended.';
  }

  // Handle non-PDF handlers
  switch (ext) {
    case 'txt':
      return fs.readFileSync(filePath, 'utf8');

    case 'json': {
      const rawJson = fs.readFileSync(filePath, 'utf8');
      try {
        const parsed = JSON.parse(rawJson);
        if (typeof parsed === 'object' && parsed !== null) {
          if (parsed.feedback) return String(parsed.feedback);
          if (parsed.text) return String(parsed.text);
          if (parsed.comment) return String(parsed.comment);
          if (parsed.comments) return String(parsed.comments);
          
          if (Array.isArray(parsed)) {
            return parsed
              .map(item => {
                if (typeof item === 'string') return item;
                if (typeof item === 'object' && item !== null) {
                  return item.feedback || item.text || item.comment || JSON.stringify(item);
                }
                return String(item);
              })
              .join('\n');
          }
          return JSON.stringify(parsed, null, 2);
        }
        return rawJson;
      } catch (err) {
        return rawJson;
      }
    }

    case 'csv': {
      const rawCsv = fs.readFileSync(filePath, 'utf8');
      const lines = rawCsv.split(/\r?\n/).filter(line => line.trim());
      if (lines.length === 0) return '';
      
      const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/['"]/g, ''));
      const feedbackKeywords = ['feedback', 'comment', 'text', 'body', 'message', 'review', 'description'];
      const targetIndices = [];
      
      headers.forEach((h, idx) => {
        if (feedbackKeywords.some(keyword => h.includes(keyword))) {
          targetIndices.push(idx);
        }
      });

      if (targetIndices.length === 0) {
        return lines.join('\n');
      }

      const extracted = [];
      for (let i = 1; i < lines.length; i++) {
        const cells = lines[i].split(',');
        const rowText = targetIndices
          .map(idx => cells[idx])
          .filter(val => val !== undefined)
          .map(val => val.trim().replace(/^['"]|['"]$/g, ''))
          .join(' ');
        if (rowText) {
          extracted.push(rowText);
        }
      }
      return extracted.join('\n');
    }

    case 'docx': {
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value || '';
    }

    case 'mp3':
    case 'wav': {
      const audioBuffer = fs.readFileSync(filePath);
      const mimeType = ext === 'wav' ? 'audio/wav' : 'audio/mpeg';
      return await huggingfaceService.transcribeAudio(audioBuffer, mimeType);
    }

    default:
      throw new Error(`Unsupported file type extension: ${ext}`);
  }
}

module.exports = {
  parseFile
};
