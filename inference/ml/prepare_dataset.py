import json
import random
from pathlib import Path
from datasets import load_dataset, Dataset, DatasetDict

def normalize_code(code: str) -> str:
    """Basic normalization for code sample cleaning."""
    lines = [line.rstrip() for line in code.splitlines() if line.strip()]
    return "\n".join(lines)

def main():
    print("Downloading and preparing dataset for CodeBERT fine-tuning...")
    ds = load_dataset("basakdemirok/AIGCodeSet")
    
    output_dir = Path("inference/ml/dataset")
    output_dir.mkdir(parents=True, exist_ok=True)
    
    samples = []
    seen_hashes = set()
    
    for split_name in ds.keys():
        for row in ds[split_name]:
            code_content = row.get("code") or row.get("content") or ""
            label = row.get("label", 0)
            
            if not code_content or len(code_content) < 50 or len(code_content) > 100000:
                continue
                
            code_norm = normalize_code(code_content)
            code_hash = hash(code_norm)
            if code_hash in seen_hashes:
                continue
            seen_hashes.add(code_hash)
            
            samples.append({
                "content": code_norm,
                "label": int(label)
            })
            
    print(f"Loaded and deduplicated {len(samples)} valid samples.")
    
    # Stratified 80 / 10 / 10 split
    random.seed(42)
    random.shuffle(samples)
    
    n_total = len(samples)
    n_train = int(n_total * 0.8)
    n_val = int(n_total * 0.1)
    
    train_samples = samples[:n_train]
    val_samples = samples[n_train:n_train + n_val]
    test_samples = samples[n_train + n_val:]
    
    splits = {
        "train": train_samples,
        "validation": val_samples,
        "test": test_samples
    }
    
    for split_name, split_data in splits.items():
        file_path = output_dir / f"{split_name}.jsonl"
        with file_path.open("w", encoding="utf-8") as f:
            for row in split_data:
                f.write(json.dumps(row) + "\n")
        print(f"Saved {len(split_data)} items to {file_path}")
        
    print("Dataset preparation complete.")

if __name__ == "__main__":
    main()
