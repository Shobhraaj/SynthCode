# SynthCode

SynthCode is a Manifest V3 browser extension and FastAPI backend service for surfacing AI-generated code confidence signals on GitHub repository pages.

This repository now features the **Phase 3 Update**: a modern, glassmorphic UI overhaul and an upgraded ML pipeline fine-tuning `microsoft/codebert-base` transformers for code detection.

---

## What's Implemented

### Track A — Modern Extension UI
- **Glassmorphic Aesthetic**: Translucent backdrop blur (`backdrop-filter: blur(14px)`), glowing HSL border accents, and crisp Inter typography.
- **SVG Circular Gauge**: Animated circular score progress gauge with counter animation.
- **Signal Breakdown Chart**: Visual bar breakdown displaying top heuristic and transformer model signals.
- **API Health Dot**: Real-time API backend connectivity status dot in the extension popup.
- **Scan History**: Timeline of recent repository scans stored in `chrome.storage.local`.
- **Badge & Card Overlay**: Injected badge beside GitHub repository titles, sidebar score card, and mini file-level score indicators.
- **PNG Icon Package**: Multi-resolution PNG icon set (16x16, 32x32, 48x48, 128x128) in manifest version 2.0.0.

### Track B — CodeBERT ML Pipeline & Backend
- **Data Preparation (`prepare_dataset.py`)**: Code cleaning, hash deduplication, and stratified 80/10/10 train/val/test splits.
- **CodeBERT Fine-Tuning (`train_codebert.py`)**: Fine-tunes `microsoft/codebert-base` on binary classification with sliding-window tokenization, targeting ≥85% accuracy.
- **Model Evaluation (`evaluate.py`)**: Evaluation suite supporting both token-baseline JSON models and HuggingFace Transformer model directories.
- **Inference Service Upgrade (`model_loader.py`, `predictor.py`, `config.py`)**: Support for fine-tuned CodeBERT model weights with automatic CPU/GPU device selection and confidence scores.
- **Ensemble Scorer (`scorer.py`, `schemas.py`)**: Increased ML prediction weight to 0.80 for CodeBERT, returning `model_type`, confidence score, and repository `signal_breakdown`.

### Track C — Automated Tests & CI
- Extension background and popup smoke test suites (`tests/extension-smoke.test.js`, `tests/popup-smoke.test.js`).
- Pytest test suite for backend services (`backend/tests/test_services/`).
- GitHub Actions CI workflow running JS smoke tests and Python pytest checks (`.github/workflows/ci.yml`).

---

## Project Structure

```text
.
├── extension/
│   ├── manifest.json
│   ├── background.js
│   ├── content.js
│   ├── content.css
│   ├── popup.html
│   ├── popup.css
│   ├── popup.js
│   └── icons/
│       ├── icon.svg
│       ├── icon16.png
│       ├── icon32.png
│       ├── icon48.png
│       └── icon128.png
├── tests/
│   ├── extension-smoke.test.js
│   └── popup-smoke.test.js
├── .github/workflows/ci.yml
├── backend/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── app/
│   │   ├── api/v1/
│   │   ├── services/
│   │   ├── cache/
│   │   ├── db/
│   │   └── models/
│   └── tests/test_services/
├── inference/
│   ├── Dockerfile.gpu
│   ├── pyproject.toml
│   ├── app/
│   │   ├── config.py
│   │   ├── main.py
│   │   ├── model_loader.py
│   │   ├── predictor.py
│   │   └── schemas.py
│   └── ml/
│       ├── prepare_dataset.py
│       ├── train_codebert.py
│       ├── train.py
│       └── evaluate.py
├── docker-compose.yml
├── main.py
└── requirements.txt
```

---

## How Repository Scanning Works

1. When you open a GitHub repository page, the content script reads the URL (`owner/repo@branch`) and requests a scan from the extension background service worker.
2. The background worker checks `chrome.storage.local` for cached results (valid for 24 hours).
3. If uncached, the extension sends a request to `POST /api/v1/analyze`.
4. The backend fetches repository tree structure, samples source files, runs heuristic analysis (naming entropy, comment uniformity, structure repetition, boilerplate ratio), and calls the CodeBERT inference service.
5. The **Ensemble Scorer** combines heuristic and transformer predictions (weighted 80% ML / 20% heuristic for CodeBERT) into an overall confidence score:
   - **`human`**: overall score < 30%
   - **`mixed`**: overall score 30% – 50%
   - **`AI-coded`**: overall score > 50%
6. The extension renders the confidence score as an animated badge, glassmorphic sidebar card, per-file score tags, and detailed popup overview.

> **Note**: SynthCode predictions are probabilistic signals based on statistical patterns and models. They should be treated as one input in evaluation, never as definitive proof.

---

## Running The Local Backend

### 1. Setup Environment
```bash
python -m venv .venv
# On Windows:
.venv\Scripts\activate
# On Linux/macOS:
source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Start API Gateway
```bash
uvicorn main:app --reload
```
The API gateway will run on `http://localhost:8000`.

Endpoints:
- `GET /api/v1/health`
- `POST /api/v1/analyze`
- `GET /api/v1/results/{owner}/{repo}`
- `GET /api/v1/status/{job_id}`

---

## Training The CodeBERT Model

### 1. Prepare Dataset
```bash
python inference/ml/prepare_dataset.py
```
Downloads `basakdemirok/AIGCodeSet`, removes duplicates, filters invalid sizes, and saves stratified splits into `inference/ml/dataset/`.

### 2. Fine-tune CodeBERT
```bash
python inference/ml/train_codebert.py --epochs 3 --batch_size 16
```
Fine-tunes `microsoft/codebert-base` and saves trained weights into `inference/ml/weights/codebert_model/`.

### 3. Evaluate Model
```bash
python inference/ml/evaluate.py --model inference/ml/weights/codebert_model --input inference/ml/dataset/test.jsonl
```
Calculates Accuracy, Precision, Recall, F1 score, and ROC-AUC metrics.

---

## Loading The Extension

1. Open Chrome or Edge and navigate to `chrome://extensions`.
2. Enable **Developer mode** in the top right.
3. Click **Load unpacked**.
4. Select the `extension/` directory.
5. Visit any GitHub repository page (e.g. `https://github.com/openai/openai-python`).

---

## Running Tests

```bash
# Run JavaScript extension and popup smoke tests
node --test tests/extension-smoke.test.js tests/popup-smoke.test.js

# Check extension JavaScript syntax
node --check extension/background.js
node --check extension/content.js
node --check extension/popup.js

# Verify Python compilation
python -m compileall main.py backend inference

# Run backend Python unit test suite
python -m pytest backend/tests -q
```
