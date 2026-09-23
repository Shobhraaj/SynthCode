from __future__ import annotations
import os

class ModelLoader:
    def __init__(self, model_path: str, device: str):
        self.model_path = model_path
        self.device = device
        self.model = None
        self.tokenizer = None
        self.model_type = "heuristic"
        self._load()

    def _load(self) -> None:
        try:
            import torch
            from transformers import AutoModelForSequenceClassification, AutoTokenizer
        except ImportError:
            return

        if not os.path.exists(self.model_path):
            return

        try:
            target_device = "cuda" if (self.device == "cuda" and torch.cuda.is_available()) else "cpu"
            self.tokenizer = AutoTokenizer.from_pretrained(self.model_path)
            self.model = AutoModelForSequenceClassification.from_pretrained(self.model_path)
            self.model.to(target_device)
            self.model.eval()
            self.model_type = "codebert"
        except Exception as e:
            print(f"[ModelLoader] Failed loading weights from {self.model_path}: {e}")
            self.model = None
            self.tokenizer = None
            self.model_type = "heuristic"
