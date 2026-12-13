# Runs on CPU; add docker-compose.gpu.yml to use an NVIDIA GPU.
FROM python:3.11-slim

WORKDIR /code
COPY pyproject.toml .
RUN pip install --no-cache-dir .

COPY __init__.py ./inference/__init__.py
COPY app/ ./inference/app/
COPY ml/ ./inference/ml/
ENV PYTHONPATH=/code

EXPOSE 8001
CMD ["uvicorn", "inference.app.main:app", "--host", "0.0.0.0", "--port", "8001"]
