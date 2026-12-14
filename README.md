# SynthCode

SynthCode is a Chrome/Edge extension and FastAPI service that shows AI-generated code confidence signals for GitHub repositories.

The backend fetches repository files, runs statistical heuristics, and can optionally combine them with a fine-tuned CodeBERT inference model.

> Predictions are probabilistic signals, not definitive proof that code was written by AI.

## Features

- Repository-level confidence score and signal breakdown
- Collapsible repository analysis card in GitHub's sidebar
- Per-file score indicators on GitHub repository pages
- Scan history cached in the browser
- Optional CodeBERT inference with CPU or NVIDIA GPU support
- Docker Compose setup for local development

## How It Works

The extension sends a scan request to `POST /api/v1/analyze`. The API fetches and samples repository files, evaluates heuristics, and optionally calls the inference service. The result is available as a background job through the status and results endpoints.

## Run with Docker

Requires Docker with Docker Compose.

```bash
copy backend\.env.example backend\.env
docker compose up --build
```

The API is available at `http://localhost:8000`. Docker runs heuristic scoring by default.

To enable CodeBERT:

1. Place trained weights in `inference/ml/weights/codebert_model/`.
2. Set `INFERENCE_ENABLED=true` in `backend/.env`.
3. Start the ML profile:

```bash
docker compose --profile ml up --build
```

For an NVIDIA GPU:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml --profile ml up --build
```

Optionally set `GITHUB_TOKEN` in `backend/.env` to increase GitHub API limits.

## Run the API Locally

Python 3.11 or newer is required.

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload
```

API documentation is available at `http://localhost:8000/docs`.

## Load the Extension

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `extension/` directory.
5. Open a GitHub repository page.

The extension expects the API at `http://localhost:8000`.

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | Service and inference status |
| `POST` | `/api/v1/analyze` | Start a repository analysis |
| `GET` | `/api/v1/status/{job_id}` | Check analysis progress |
| `GET` | `/api/v1/results/{owner}/{repo}?branch={branch}` | Get a cached result |

## Train CodeBERT

The training scripts use `microsoft/codebert-base`.

```bash
python inference/ml/prepare_dataset.py
python inference/ml/train_codebert.py --epochs 3 --batch_size 16
python inference/ml/evaluate.py --model inference/ml/weights/codebert_model --input inference/ml/dataset/test.jsonl
```

Training dependencies are defined in `inference/pyproject.toml`.

## Tests

```bash
node --test tests/*.test.js
python -m pytest backend/tests -q
python -m compileall main.py backend inference
```

## Project Layout

```text
extension/    Manifest V3 browser extension
backend/      FastAPI analysis API
inference/    CodeBERT inference service and training scripts
tests/        Extension smoke tests
scripts/      Extension packaging utility
```
