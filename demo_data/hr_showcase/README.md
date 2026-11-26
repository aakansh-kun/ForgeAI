# BlueHarbor Marine Systems — HR Showcase Dataset

This directory contains a completely synthetic, fictional HR policy dataset for **BlueHarbor Marine Systems**, a fictional maritime technology and shipping-services company. No real employee data or proprietary company documents are used.

## Included Files
- `brief.txt` — The initial agent brief used to launch the ForgeAI factory run.
- `synthesis_prompt.md` — The synthesis specification used to generate the synthetic documents.
- `expected_demo_notes.md` — Human QA checklist (not an eval set).
- `documents/employee_handbook.md` — Core employment, working hours, probation, travel, security, conduct, and separation policies.
- `documents/leave_and_attendance_policy.md` — Annual, sick, casual, parental, bereavement leave, carry-forward, and attendance rules.
- `documents/remote_work_and_benefits.md` — Hybrid/remote work, equipment, internet reimbursement, health/wellness/L&D, and travel insurance.

## How to Run Through ForgeAI
1. Start ForgeAI (`uvicorn app.main:app` on port 8000 and `npm run dev` on port 5173).
2. Open **RAG Inspector** (`/knowledge`) and create a Knowledge Base named `BlueHarbor HR Policies`.
3. Upload the three `.md` files from `demo_data/hr_showcase/documents/` and click **Process & Index**.
4. Open **Forge** (`/forge`), select `BlueHarbor HR Policies`, paste `brief.txt`, and run **Intake** -> **Clarifications** -> **Requirements** -> **Groundability** -> **Generate Agent** -> **Run Evaluation & Optimize**.
5. Inspect the resulting agent, evaluation cases, optimization changes, quality report, and artifacts in the ForgeAI UI.

## Where Resulting Artifacts Are Stored
- Runtime artifacts are written to `runs/<run_code>/`.
- Exported showcase evidence is stored in `demo_runs/blueharbor_hr/`.
