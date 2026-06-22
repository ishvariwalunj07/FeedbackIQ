# Aether Engine: Intelligent Multi-Format Feedback & Sentiment Analytics Engine

A production-ready, full-stack application that handles document-to-voice feedback extraction, multi-dimensional sentiment analysis, entity recognition (NER), and AI-driven insights summarizing.

## 🗂️ Architecture Diagram

```
                                 +-------------------------------------+
                                 |         Frontend Application        |
                                 |  (index.html / dashboard.html / JS) |
                                 +------------------+------------------+
                                                    |
                                    HTTP File Upload / REST APIs
                                                    |
                                                    v
                                 +-------------------------------------+
                                 |            Express Server           |
                                 |         (backend/server.js)         |
                                 +------------------+------------------+
                                                    |
                                          Push Job / Poll Status
                                                    |
                                                    v
                                 +-------------------------------------+
                                 |        In-Memory DB Store           |
                                 |         (backend/db/store.js)       |
                                 +------------------+------------------+
                                                    |
                                           Enqueue / Dequeue
                                                    |
                                                    v
                                 +-------------------------------------+
                                 |             redisQueue              |
                                 |  (LPUSH/BRPOP with memory fallback) |
                                 +--------+-------------------+---------+
                                          |                   |
                           Dequeue Job    |                   | Dequeue Job
                                          v                   v
                        +----------------------+     +----------------------+
                        |   Sentiment Worker   |     |    Summary Worker    |
                        | (sentimentWorker.js) |     |  (summaryWorker.js)  |
                        +----------+-----------+     +-----------+----------+
                                   |                             |
                       Parse file  |                             | AI Insights
                       & AI Models |                             |
                                   v                             v
                        +----------------------+     +----------------------+
                        |  fileParser / HF API |     |  Anthropic Claude API|
                        | (Roberta / NER / Whsp)     |   (claude-3-5-sonnet)|
                        +----------------------+     +----------------------+
```

---

## ✨ Features

- **Multi-Format Parsing Engine**: Extracts raw textual contents from `.txt`, `.json`, `.csv`, `.pdf` (via `pdf-parse`), `.docx` (via `mammoth`), and audio recordings `.mp3` and `.wav` (via Hugging Face Whisper API).
- **Sentiment & Entity Extraction Pipeline**: Employs Hugging Face Inference models (`cardiffnlp/twitter-roberta-base-sentiment-latest` & `dslim/bert-base-NER`) to categorize feedback sentiment, identify mixed sentiments, and list named entities.
- **AI Executive Insights**: Crafts concise 3-sentence summaries, identifies top issues, and provides recommended actions using Anthropic Claude 3.5 Sonnet.
- **Fail-safe Queuing**: Implements background list workers utilizing Redis (`LPUSH`/`BRPOP`). In case of a missing Redis connection, a robust event-driven in-memory fallback queue maintains complete process operations.
- **Polished Dark UI Theme**: Features a GitHub-styled premium enterprise interface complete with KPI indicators, interactive Chart.js donut & trend lines, drag-and-drop file indicators, details modal drawer, real-time filters, and toast notifications.

---

## 🛠️ Prerequisites

- **Node.js**: Version 18.0.0 or higher
- **Redis (Optional)**: Version 6.x or higher. If Redis is not connected, the application will issue a console warning and fall back to its internal in-memory queue, which is fully functional.

---

## 🚀 Local Setup & Installation

1. **Clone or Download** the project files to your directory.
2. **Install Dependencies**:
   ```bash
   npm install
   ```
3. **Configure Environment Variables**:
   Copy `.env.example` to `.env` and fill in the required keys:
   ```bash
   cp .env.example .env
   ```
   Modify `.env`:
   ```env
   ANTHROPIC_API_KEY=your_anthropic_api_key
   HUGGINGFACE_API_KEY=your_huggingface_api_key
   REDIS_URL=redis://localhost:6379
   PORT=3001
   ```
4. **Launch Server & Workers**:
   ```bash
   node backend/server.js
   ```
   This command starts the Express server and spins up the background worker loops (`sentimentWorker` and `summaryWorker`) synchronously.

5. **Open Application**:
   Navigate to [http://localhost:3001](http://localhost:3001) in your browser.

---

## 📂 Supported Formats

- **Documents**: `.txt`, `.pdf`, `.docx`
- **Audio Files**: `.mp3`, `.wav`
- **Structured Files**: `.json`, `.csv`

---

## 📡 REST API Documentation

### `POST /api/upload`
Uploads a source file to be parsed and processed.
- **Body**: Multipart form data with key `file`.
- **Response (202 Accepted)**:
  ```json
  {
    "jobId": "f784d1bc-863a-4467-bc1a-55bc5e5d3c01",
    "status": "queued",
    "originalName": "feedback_transcript.mp3",
    "uploadedAt": "2026-06-22T12:00:00.000Z"
  }
  ```

### `GET /api/status/:jobId`
Tracks the processing state of a single job.
- **Response (200 OK)**:
  ```json
  {
    "jobId": "f784d1bc-863a-4467-bc1a-55bc5e5d3c01",
    "status": "completed",
    "originalName": "feedback.txt",
    "fileType": ".txt",
    "uploadedAt": "2026-06-22T12:00:00.000Z",
    "sentiment": {
      "label": "mixed",
      "scores": { "positive": 0.42, "negative": 0.38, "neutral": 0.20 }
    },
    "entities": [
      { "word": "Stripe", "type": "ORG", "score": 0.99 }
    ],
    "summary": {
      "executiveSummary": "A detailed executive description...",
      "topIssues": ["billing issues", "latency"],
      "recommendedAction": "Address Stripe API connection lag."
    },
    "processingTime": 1420
  }
  ```

### `GET /api/feedback`
Returns a chronological list of all feedback records in history.

### `GET /api/analytics`
Compiles aggregated statistics for the metrics dashboard, including:
- Total items processed.
- Sentiment distribution metrics.
- Top 20 most frequent NER entity tag arrays.
- Average processing speed in milliseconds.
- Daily upload trend totals for chart rendering.
