# MV Horizon Crest — Maritime Spare-Parts Procurement Dataset

This directory contains a completely synthetic, fictional shipboard spare-parts inventory and procurement dataset for **BlueHarbor Marine Systems**, supporting the multipurpose cargo vessel **MV Horizon Crest**.

## Included Files
- `brief.txt` — Initial agent brief for ForgeAI.
- `synthesis_prompt.md` — Synthesis specification used to generate the synthetic maritime dataset.
- `expected_demo_notes.md` — Human QA checklist (not an eval set).
- `documents/spare_parts_catalogue.csv` — 48 synthetic spare-part inventory records across 12 shipboard categories.
- `documents/supplier_catalogue.md` — 4 fictional maritime suppliers, delivery terms, warranties, and emergency SLAs.
- `documents/procurement_policy.md` — 14-section procurement governance, approval thresholds, and replenishment rules.
- `documents/equipment_compatibility.md` — Technical compatibility, Mark I/II restrictions, and approved substitutions for 5 vessel systems.

## How to Run Through ForgeAI
1. Open **RAG Inspector** (`/knowledge`), create Knowledge Base `MV Horizon Crest — Spares & Procurement`, upload all 4 files from `documents/`, and click **Process & Index**.
2. Open **Forge** (`/forge`), select `MV Horizon Crest — Spares & Procurement`, paste `brief.txt`, and execute Intake -> Groundability -> Generate Agent -> Run Evaluation & Optimize.
3. Exported real run artifacts are stored in `demo_runs/maritime_procurement/`.
