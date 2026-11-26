# BlueHarbor Marine Systems — Exported Showcase Run (`run_006`)

This directory contains the actual exported artifacts from running the synthetic **BlueHarbor Marine Systems** HR dataset through the real ForgeAI pipeline (Phases 1–7).

## Run Summary
- **Run Code**: `run_006` (`4a62e24c-f55b-49ff-8de1-14c94b4895c5`)
- **Agent**: `BlueHarbor HR Policy Assistant` (`v1`)
- **Knowledge Base**: `BlueHarbor HR Policies` (3 documents, 113 chunks)
- **Tools Selected**: None (RAG-only; `Calculator`, `CSV Lookup`, `Current Date`, `Weather (Open-Meteo)` rejected)
- **Groundability**: `READY_WITH_WARNINGS` (6 supported, 3 partial, 0 unsupported)
- **Evaluation**: 21 grounded cases (`answerable: 11`, `out_of_scope: 5`, `edge_case: 3`, `multi_doc: 2`)
- **Final Score**: `100.0%` overall (`97.6%` correctness, `100%` grounding, `100%` retrieval, `100%` refusal accuracy)
- **Stop Reason**: `target_reached` (iteration 1)

## Contents
- `brief.txt` — Input brief
- `synthesis_prompt.md` — Synthetic dataset specification
- `source_documents/` — The 3 synthetic HR markdown documents
- `artifacts/` — Persisted `requirements.json`, `groundability.json`, `agent_definition_initial.json`, `agent_definition_final.json`, `eval_set.json`, `evaluation_initial.json`, `iterations/`, `scorecards/`, and `final_report.json`
