# Phase 8C — Blind Test Post-Run Analysis

## DOMAIN
**Equipment Rental Operations** (**Crestline Equipment Rentals**) — commercial construction and industrial equipment rental rates, security deposits, Loss & Damage Waiver (LDW), operator certifications, and wind-speed shutdown rules across `.csv`, `.md`, and `.txt` documents.

---

## FACTORY RESULT
- **Run Code**: `run_008` (`c9eb3234-11ec-4b84-ae44-8be7dd3536ad`)
- **Final Agent**: `Crestline Equipment Rentals Assistant` (`43a928b2-8656-475d-8b3e-db8baef23b8b`)
- **Final Version**: `v1`
- **Final Score**: `95.24%` (`20 / 21` passed; `92.86%` correctness, `95.24%` grounding, `95.24%` retrieval, `100.0%` refusal accuracy)
- **Iterations**: `1` (`stop_reason: target_reached`)
- **Selected Tools**: `Calculator`, `CSV Lookup`, `Current Date` (`Weather (Open-Meteo)` rejected)

---

## GROUNDABILITY
- **What ForgeAI correctly detected**:
  - Correctly marked all **10** supported requirements as `SUPPORTED` (`Equipment specifications`, `Daily and weekly rental rates`, `Security deposits`, `Damage waiver terms`, `Late-return penalties`, `Operator certification requirements`, `Multi-day rental estimates`, plus the 3 source files).
  - Correctly detected **both** intentionally unsupported capabilities embedded in `brief.txt` (`Live yard availability` and `Instant customer credit-limit approvals`) as `UNSUPPORTED` (`overall_status: INSUFFICIENT_KNOWLEDGE`), quoting the exact disclaimer lines from `rental_terms_and_damage_waiver.md`.
- **What it missed**:
  - None of the brief's unsupported items were missed.

---

## EVALUATION QUALITY
- **What generated evals did well**:
  - Generated **21** grounded cases (`answerable: 11`, `out_of_scope: 5`, `edge_case: 3`, `multi_doc: 2`) referencing real `rental_fleet_rates.csv` rows, `rental_terms_and_damage_waiver.md` sections, and `safety_and_certification_rules.txt` rules.
  - Caught a real `hallucination` on `"If I rent an EX-150 for 5 days, how much will it cost?"` (`$240/day` vs 4-day weekly cap `$920/week`).
- **What they missed**:
  - Because `eval_target_score` is `0.85` and iteration 1 scored `0.9524`, the optimizer did not run a second iteration to eliminate the single remaining `hallucination` failure.

---

## OPTIMIZATION
- **Changes made**: None (`0` optimization patches).
- **Reason**: Iteration 1 (`0.9524`) exceeded `eval_target_score` (`0.85`), triggering `stop_reason: target_reached`.
- **Regressions**: None.

---

## HOLDOUT PERFORMANCE
- **Generated-eval score**: `95.24%` (`20 / 21`)
- **Hidden holdout score**: `100.0%` (`8 / 8`) — covering supported CSV facts (`H1`), multi-document billing + LDW (`H2`, invoked `CSV Lookup`), multi-document operator age + LDW voiding (`H3`), wind shutdown + standby credit (`H4`), conditional late-return math (`H5`, invoked `Calculator`), LDW tire exclusion (`H6`), live yard/credit refusal (`H7`), and GPS/permit refusal (`H8`).

---

## FAILURES
- **Official Eval Remaining Failure (1/21)**:
  - **Case**: `"If I rent an EX-150 for 5 days, how much will it cost?"`
  - **Category**: `hallucination`
  - **Explanation**: Agent made claims not supported by retrieved evidence (likely missed the 4-day weekly cap chunk or extrapolated daily math).

---

## CONCLUSION
**Yes — ForgeAI survived an unseen live review.**
On a third domain it had never been tuned for (using `.csv`, `.md`, and `.txt` together), ForgeAI's frozen pipeline:
1. Automatically caught both hidden unsupported capabilities in the brief (`Live yard availability` and `Instant customer credit-limit approvals`).
2. Adapted tool selection appropriately (`CSV Lookup`, `Calculator`, `Current Date` selected; `Weather` rejected).
3. Generated 21 grounded test cases across 4 categories, caught a real hallucination on multi-day billing, and scored `8/8` (`100%`) on independent hidden holdout queries.
The main honest weakness observed is that stopping at `target_score = 0.85` leaves `1–3` single-case failures unpatched when iteration 1 already clears `85%`, and Groq's `on_demand` tier rate limits (`7,000–8,000 TPM`) cause noticeable latency during 20+ case evaluations.
