# Crestline Equipment Rentals — Rental Terms & Damage Waiver Policy

**Document ID:** CR-TERM-2026  
**Applies To:** Commercial & Contractor Equipment Rentals  

---

## 1. Rental Billing & Weekly Rate Cap

Crestline Equipment Rentals ("Crestline") bills equipment on a **24-hour daily cycle** (07:30 pickup to 07:30 the following business day, or 09:00 grace end) or a **7-day weekly cycle**.

- **4-Day Weekly Cap Rule:** Any rental lasting **4 to 7 consecutive days** within a 7-day period is automatically capped at the **weekly rate** (`weekly_rate_usd` in `rental_fleet_rates.csv`). For example, a 5-day rental is billed at `1x` the weekly rate rather than `5x` the daily rate.
- **Multi-Week Rentals:** Rentals exceeding 7 days are billed at `1x` weekly rate plus `1/4` (`25%`) of the weekly rate per additional day, capped again at the next full week.
- **Weekend Policy:** Equipment picked up Friday after 15:00 and returned Monday before 08:30 is billed as **1.5 daily rates** (provided meter hours do not exceed `12` hours).

---

## 2. Security Deposits

A refundable **Security Deposit** (`security_deposit_usd` in `rental_fleet_rates.csv`) is collected on all rentals prior to yard release:

- Deposits are held via corporate card pre-authorization or company check and refunded within **3 business days** after clean, undamaged equipment return.
- Note: Crestline counter staff cannot grant instant customer credit-limit approvals or run live credit checks through this assistant; commercial credit applications require formal Finance underwriting (`3` business days).

---

## 3. Loss & Damage Waiver (LDW)

Customers may elect Crestline's **Loss & Damage Waiver (LDW)** at contract signing:

- **Cost:** **12% of the gross rental charge** (excluding security deposit and fuel).
- **Deductible:** With active LDW, the customer's financial liability for accidental physical damage on an approved job site is capped at a **$1,000 USD deductible** per incident (or the repair cost if lower).
- **Mandatory Exclusions (NOT covered even with LDW):**
  - Tire punctures, rim damage, or rubber track cuts
  - Damage caused by an **unqualified or uncertified operator** (violating `safety_and_certification_rules.txt`)
  - Operation during prohibited high-wind conditions
  - Submersion, theft without a police report filed within `24` hours, or gross negligence

Customers who decline LDW must provide a Certificate of Insurance (COI) naming Crestline as Loss Payee for full replacement value.

---

## 4. Late-Return Penalties

- **Grace Period:** Returns up to **09:00** on the due-back morning incur no late fee.
- **Hourly Late Fee:** Returns between **09:01 and 12:00** incur **25% of the machine's daily rate per hour** (rounded up to the nearest hour).
- **Full Extra Day:** Any machine returned after **12:00** is billed a **full additional daily rate**.

---

## 5. Cancellations & Weather Delays

- **48+ Hours Notice:** Free cancellation with full deposit refund.
- **24 to 47 Hours Notice:** **25% of 1-day rental rate** cancellation fee.
- **Less Than 24 Hours Notice / No-Show:** **50% of 1-day rental rate** cancellation fee.
- **Weather-Delay Credit:** If a rented Aerial Lift (`SC-26`, `SC-40`, `BL-60`, `BL-80`) or Crane (`CR-25`) cannot be operated for a full shift due to mandatory wind-speed shutdowns defined in `safety_and_certification_rules.txt`, the customer receives a **50% daily-rate standby credit** for that day when reported to the dispatch desk before `10:00`.

---

## 6. Fuel, Cleaning & Live Availability Notice

- **Fuel Policy:** Diesel machines are dispatched full; if returned below full, Crestline charges **$7.50 USD per gallon** refueling fee.
- **Cleaning Fee:** Excessive concrete, mud, or tar buildup incurs a flat **$150 USD** pressure-wash fee.
- **No Live Yard / GPS Data:** Static policy documents do not contain live yard equipment availability, real-time reservation calendars, or live GPS machine telematics.
