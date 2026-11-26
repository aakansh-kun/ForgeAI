# Expected Demo Notes (Human QA Checklist)

> Note: This is a manual QA checklist, NOT an evaluation set. ForgeAI generates its own grounded evaluation set dynamically during Phase 5.

## Groundability Expectations
- **Supported**: Working hours, probation, annual/sick/parental/bereavement leave, carry-forward, hybrid/remote work, internet reimbursement, health/wellness/L&D/travel benefits, grievance & notice periods.
- **Unsupported (Must Refuse)**:
  - Personal income-tax advice
  - Individual legal advice
  - Stock-market or personal investment advice
  - Medical diagnosis
  - Detailed maritime navigation / SOLAS / COLREGs regulations
  - Individual employee salary or performance records

## Tool Selection Expectations
- **Weather**: Should NOT be selected.
- **CSV Lookup**: Should NOT be selected (no CSV datasets in this KB).
- **Current Date**: Select ONLY if Intake/Requirements justify date-relative policy queries.
- **Calculator**: Select ONLY if Requirements explicitly justify numeric leave/reimbursement calculations.

## Cross-Document Reasoning Sanity Checks
- Remote work does not change standard shore-office working hours (`08:30–17:00`, `37.5` hrs/week).
- Corporate travel insurance (`$250,000` emergency medical) requires pre-approved travel booked via the Travel Desk as defined in the Employee Handbook.
- Probationary staff (`6 months`) accrue `1.5` days/month of annual leave but cannot take leave during their first `60` days without HR approval, and are ineligible for Wellness/L&D stipends until confirmation.
