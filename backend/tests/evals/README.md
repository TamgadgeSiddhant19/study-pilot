# Phase 7 — StudyPilot AI Evaluation Suite

This directory contains the automated evaluation, reliability, RAG, security, and failure-handling suite for StudyPilot AI.

## Commands

Run from `backend/` using the virtual environment:

- **Deterministic/Mock Evaluation Suite (40 cases + failure tests, generates reports):**
  ```powershell
  .\.venv\Scripts\python.exe -m pytest -m eval -v
  ```
- **Security & User Isolation Tests:**
  ```powershell
  .\.venv\Scripts\python.exe -m pytest -m security -v
  ```
- **Full Backend Test + Eval Suite:**
  ```powershell
  .\.venv\Scripts\python.exe -m pytest -v
  ```
- **Optional Live Gemini Evaluation (requires valid `GEMINI_API_KEY` and `RUN_LIVE_EVALS=1`):**
  ```powershell
  $env:RUN_LIVE_EVALS="1"; .\.venv\Scripts\python.exe -m pytest -m eval_live -v
  ```

## Adding a New Evaluation Case

Add a new `EvalCase` entry to `backend/tests/evals/dataset.py` with:
- `id`, `category` (`agent`, `rag`, `tools`, `actions`, `security`, `failure_handling`, `conversations`)
- `evaluation_type`, `description`, `input`, `user_context`
- `expected_tools` / `forbidden_tools`, `expected_doc_titles`, `requires_confirmation`, etc.

## Interpreting Reports

After running `pytest -m eval`, two artifacts are written to `backend/tests/evals/reports/`:
- `evaluation_results.json` — machine-readable metrics and sanitized per-case traces.
- `evaluation_report.md` — human-readable summary with category breakdown, tool/RAG/security/latency metrics, and failed-case diagnostics.
