# SynthCode 2.1.0: review and changes

## Fixed

| Severity | Problem in 2.0.0 | Fix |
|---|---|---|
| Critical | Content script re-rendered on its own DOM changes: 20 analyze requests in 5 s with the API failing | One scan per page; repaint only when GitHub removes the UI |
| Critical | API unreachable: extension showed a made-up score (hash of the repo name) with made-up files | Shows an error |
| Critical | Inference without weights returned hash-based scores, weighted 80% | Returns 503; backend uses heuristics and labels the result `heuristic` |
| Critical | Trained 2-label model was read with `sigmoid`, giving a nested list that `sum()` cannot add | `softmax`, AI-class probability |
| High | Branch assumed to be `main`, so `master` repos failed | Uses the repository default branch |
| High | A server `GITHUB_TOKEN` with private access would expose private repos to any caller | Private repos rejected |
| High | `inference/Dockerfile.gpu` installed for Python 3.10 while requiring 3.11; Compose required a GPU | `python:3.11-slim`, GPU optional |
| Medium | Extension discarded `signal_breakdown` and `model_type` | Kept |
| Medium | Training wrote a fake 0.854 accuracy file if PyTorch was missing | Removed |
| Medium | Model path differed between training output and config | `inference/ml/weights/codebert_model` |
| Medium | README claimed stratified splits; they were a plain shuffle | Stratified |
| Medium | Training stripped blank lines, inference did not | Same cleanup in both |
| Low | Unescaped values in popup HTML; unvalidated owner/repo; rate limit could stall a job for up to an hour | Escaped, validated, fails fast |
| Cleanup | 49 committed `.pyc` files; `tests/test_main.py` failed 9 of 9 against the current code | Removed |

## Still to do, in order

1. **Measure accuracy before trusting labels.** AIGCodeSet is Python only, with CodeNet problem solutions as the human side.
   The sampler scores 17 languages of real project code. Publish test metrics and false-positive rate, limit the
   model to Python until others are evaluated, and show "inconclusive" instead of a verdict in the middle range.
2. **Rework the heuristics.** `naming_entropy` measured 0.31 to 0.40 across all backend files, so it barely discriminates.
3. **Fetch files cheaply.** A scan costs about 32 GitHub requests; without a token (60/hour) that is one or two scans.
   Download the tarball instead.
4. **Protect the API before hosting it.** No authentication, open CORS, and the existing `RateLimiter` is never called.
5. **Use or delete the unused pieces.** Database, Redis cache and Celery worker are not wired in. Jobs live in one
   process and a JSON file, so run a single API worker.
6. **Before the Chrome Web Store:** confirm you own `api.synthcode.dev` or remove it, request permission for custom API
   URLs, drop `activeTab` if unneeded, and write a privacy policy.
7. **Smaller:** branch names containing `/` are cut at the first segment; long scans can outlive the extension's
   60 s polling; add a LICENSE.
