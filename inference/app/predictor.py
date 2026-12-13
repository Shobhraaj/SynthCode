from __future__ import annotations

import time

from inference.app.schemas import FileInput, FileScore, PredictResponse


class ModelNotLoadedError(RuntimeError):
    pass


def normalize_code(code: str) -> str:
    """Must match normalize_code in ml/prepare_dataset.py, or serving drifts from training."""
    return "\n".join(line.rstrip() for line in code.splitlines() if line.strip())


class Predictor:
    def __init__(self, model, tokenizer, settings):
        self.model = model
        self.tokenizer = tokenizer
        self.settings = settings
        self.max_tokens = settings.MAX_TOKENS
        self.overlap = settings.CHUNK_OVERLAP

    def predict_batch(self, files: list[FileInput]) -> PredictResponse:
        started = time.perf_counter()
        if not self.ready:
            raise ModelNotLoadedError("No trained model is loaded")
        scores = self._predict_with_model(files)
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return PredictResponse(scores=scores, model_version=self.settings.MODEL_VERSION, inference_time_ms=elapsed_ms)

    @property
    def ready(self) -> bool:
        return self.model is not None and self.tokenizer is not None

    def warmup(self) -> None:
        if self.model is None or self.tokenizer is None:
            return
        try:
            import torch

            tokens = self.tokenizer("def hello(): pass", return_tensors="pt", truncation=True).to(self.model.device)
            with torch.no_grad():
                self.model(**tokens)
        except Exception:
            return

    def _predict_with_model(self, files: list[FileInput]) -> list[FileScore]:
        import torch

        results: list[FileScore] = []
        for file in files:
            code = normalize_code(file.content)
            if not code:
                results.append(FileScore(path=file.path, score=0.0, chunks_analyzed=0))
                continue
            # Every window gets its own start/end tokens, as during training.
            encoded = self.tokenizer(
                code,
                truncation=True,
                max_length=self.max_tokens,
                stride=self.overlap,
                return_overflowing_tokens=True,
                padding=True,
                return_tensors="pt",
            )
            input_ids, mask = encoded["input_ids"], encoded["attention_mask"]
            probs: list[float] = []
            for start in range(0, len(input_ids), self.settings.MAX_BATCH_SIZE):
                end = start + self.settings.MAX_BATCH_SIZE
                with torch.no_grad():
                    logits = self.model(
                        input_ids=input_ids[start:end].to(self.model.device),
                        attention_mask=mask[start:end].to(self.model.device),
                    ).logits
                if logits.shape[-1] == 1:
                    ai_probability = torch.sigmoid(logits[:, 0])
                else:
                    ai_probability = torch.softmax(logits, dim=-1)[:, 1]
                probs.extend(ai_probability.cpu().tolist())
            results.append(FileScore(path=file.path, score=round(sum(probs) / len(probs), 4), chunks_analyzed=len(probs)))
        return results
