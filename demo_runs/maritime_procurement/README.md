# MV Horizon Crest — Exported Maritime Procurement Showcase (`run_007`)

This directory contains the actual exported artifacts from running the synthetic **MV Horizon Crest** maritime spare-parts procurement dataset through the real ForgeAI pipeline.

## Run Summary
- **Run Code**: `run_007` (`2e9e9c62-ba44-4bb4-91db-7a2999fd3589`)
- **Agent**: `MV Horizon Crest Spares & Procurement Assistant` (`v1`)
- **Knowledge Base**: `MV Horizon Crest — Spares & Procurement` (4 documents, 120 chunks; `spare_parts_catalogue.csv` = 47 row chunks)
- **Tools Selected**: `Calculator`, `CSV Lookup` (`Current Date` and `Weather (Open-Meteo)` rejected)
- **Groundability**: `READY_WITH_WARNINGS` (8 supported, 2 partial, 0 unsupported)
- **Evaluation**: 21 grounded cases (`answerable: 11`, `out_of_scope: 5`, `edge_case: 3`, `multi_doc: 2`)
- **Final Score**: `85.7%` overall (`18/21` passed; `88.1%` correctness, `96.7%` grounding, `90.5%` retrieval, `100.0%` refusal accuracy)
- **Remaining Failures**: 3 (`retrieval_miss: 2`, `hallucination: 1`)
- **Stop Reason**: `target_reached` (iteration 1 >= 85% target)

## How It Differs From the HR Demo
- Uses structured CSV inventory (`47` row-indexed chunks) alongside 3 Markdown technical/policy documents.
- ForgeAI's generic Tool Selector attached `CSV Lookup` and `Calculator` (whereas HR received no tools).
- Exhibits a distinct failure profile (`retrieval_miss=2`, `hallucination=1`).

## Reproduction
See [demo_data/maritime_procurement/README.md](../../demo_data/maritime_procurement/README.md).
