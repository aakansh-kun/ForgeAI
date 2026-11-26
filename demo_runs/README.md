# ForgeAI — Showcase Demonstrations Comparison

Both demonstrations below were executed end-to-end through the **same** generic ForgeAI pipeline (Ingestion → RAG → Intake → Groundability → Agent Generation → Tool Selection → Evaluation → Quality Report) with zero domain-specific code.

## 1. BlueHarbor HR (`blueharbor_hr/`)
- **Domain**: Shore-office HR Policy
- **Run Code**: `run_006`
- **Knowledge**: 3 Markdown policy documents (`113` chunks)
- **Selected Tools**: None (RAG-only; `Calculator`, `CSV Lookup`, `Current Date`, `Weather` rejected)
- **Eval Cases**: `21` (`answerable: 11`, `out_of_scope: 5`, `edge_case: 3`, `multi_doc: 2`)
- **Final Score**: `100.0%` (`21/21` passed; `97.6%` correctness, `100.0%` grounding, `100.0%` retrieval, `100.0%` refusal)
- **Remaining Failures**: `0` (`stop_reason: target_reached`)

## 2. Maritime Procurement (`maritime_procurement/`)
- **Domain**: Shipboard Spare-Parts & Procurement (`MV Horizon Crest`)
- **Run Code**: `run_007`
- **Knowledge**: 48-row CSV catalogue + 3 Markdown technical/policy documents (`120` chunks)
- **Selected Tools**: `Calculator`, `CSV Lookup` (`Current Date`, `Weather` rejected)
- **Eval Cases**: `21` (`answerable: 11`, `out_of_scope: 5`, `edge_case: 3`, `multi_doc: 2`)
- **Final Score**: `85.7%` (`18/21` passed; `88.1%` correctness, `96.7%` grounding, `90.5%` retrieval, `100.0%` refusal)
- **Remaining Failures**: `3` (`retrieval_miss: 2`, `hallucination: 1`; `stop_reason: target_reached`)
