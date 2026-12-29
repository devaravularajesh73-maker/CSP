# AI Complaint Analysis Methodology

The system keeps AI functionality strictly focused on the proposed complaint-analysis workflow (`backend/app/services/gemini_service.py` and `backend/app/ml/classifier_service.py`).

## 1. Google Gemini API (Primary When Configured)
- Reads `GEMINI_API_KEY` and `GEMINI_MODEL` (default: `gemini-flash-latest`) from OS environment variables or project root `.env` file.
- Authenticates via the `x-goog-api-key` HTTP header (never embedded in query strings).
- Uses structured JSON output (`responseMimeType: "application/json"`) to return validated category, confidence, suggestions, priority, reasons, and real database department ID.
- If the configured model returns HTTP `400`/`404`, automatically queries `GET /v1beta/models` to discover a currently supported `generateContent` Flash model for that API key and caches it in memory.
- If Gemini is unconfigured, times out, or returns an error, the system falls back transparently to the local ML pipeline and includes `ai_provider` and `ai_warning` in the response.

## 2. Text-Side Category Classification (Local ML Fallback)
- **Dataset:** `backend/app/ml/data/bbmp_complaints_dataset.csv` (380 labeled civic complaint samples across 6 municipal categories).
- **Model:** Sublinear `TfidfVectorizer(ngram_range=(1, 3), max_features=5000)` + `LogisticRegression(C=2.0)`.
- **Hybrid Scoring:** Model class probabilities are blended with domain keyword activation weights to improve robustness on short complaint titles and descriptions.
- **Output:** Predicted category, normalized confidence score (0.55–0.98), top 3 suggestions, and `requires_human_review` flag when confidence < 0.70.

## 3. Priority Detection & Emergency Handling
- Scores combine citizen **Emergency flag** (`+65`), safety hazard keywords (`+45`), and category baseline severity (`+10` to `+25`).
- Thresholds: `>= 60` **Urgent** (6h SLA), `40–59` **High** (24h SLA), `25–39` **Medium** (48h SLA), `< 25` **Low** (72h SLA).

## 4. Duplicate Complaint Detection
- Compares incoming title + description against active (`status != 'Rejected'`) database complaints using:
  - TF-IDF cosine similarity (`ngram_range=(1, 2)`)
  - Word-level Jaccard overlap
  - Category match bonus
  - Optional GPS Haversine proximity boost (within 500 m)
- Returns ranked similarity suggestions with match reasons; **never** automatically deletes complaints.

## 5. Image-Side Evidence Analysis
- When Gemini is configured, sends the uploaded evidence photo inline to Gemini multimodal vision for visual category, severity, tags, and summary.
- Local fallback inspects image color/luminance distributions via **Pillow** plus filename cues.
- Extracts EXIF GPS coordinates when embedded in the photo.

## 6. Department Recommendation
- Maps the predicted category (or Gemini-selected real department ID) to the matching row in `departments` and recommends an available staff member (`backend/app/services/routing_service.py`).
