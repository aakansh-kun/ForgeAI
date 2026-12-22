# BlueHarbor Marine Systems — Shipboard Spare-Parts Procurement Policy

**Document ID:** BH-PROC-POL-002  
**Vessel Covered:** MV Horizon Crest  
**Effective Date:** January 1, 2026  

---

## 1. Procurement Principles

BlueHarbor Marine Systems ("BlueHarbor") manages shipboard spare-parts procurement to ensure vessel seaworthiness, safety compliance, and cost control. All purchases must be traceable, justified by onboard minimum stock levels or planned maintenance schedules, and sourced through approved vendors whenever possible.

This policy governs internal procurement workflows only. It does not provide customs-law advice, commercial legal counsel, or external vendor credit assessments.

---

## 2. Purchase Request Process

1. **Identification:** The **Chief Engineer** (for engine room, electrical, and purifier spares) or **Chief Officer** (for deck machinery and safety equipment) identifies a stock shortfall (`quantity_on_hand < minimum_stock`) or upcoming dry-dock/maintenance requirement.
2. **Requisition Submission:** Submit a Purchase Requisition (PR) in the Fleet Procurement Portal citing the exact `part_number`, `quantity_requested`, `unit_price_usd`, `preferred_supplier`, and vessel ETA at the next hub port.
3. **Verification:** Fleet Procurement verifies onboard stock against `spare_parts_catalogue.csv` and checks compatibility rules in `equipment_compatibility.md` before issuing a Purchase Order (PO).

---

## 3. Approval Thresholds

Total Purchase Order value (`quantity * unit_price_usd`, excluding freight) determines the mandatory approval authority:

- **Tier 1 — Up to $1,500 USD (`<= $1,500`):** Approved by the **Chief Engineer** (or **Chief Officer** for deck/safety items). No shore-office counter-signature required for preferred-supplier items.
- **Tier 2 — $1,501 to $5,000 USD (`$1,501 – $5,000`):** Requires **Chief Engineer** initiation plus written approval from the **Technical Superintendent**.
- **Tier 3 — $5,001 to $25,000 USD (`$5,001 – $25,000`):** Requires **Technical Superintendent** endorsement plus **Fleet Operations Manager** approval.
- **Tier 4 — Above $25,000 USD (`> $25,000`):** Requires **Fleet Operations Manager** endorsement plus **Director of Technical & Finance** executive sign-off.

Splitting a single requirement into multiple smaller Purchase Requisitions to bypass an approval threshold is strictly prohibited.

---

## 4. Critical Spare Procedures

Parts marked `criticality = CRITICAL` in `spare_parts_catalogue.csv` (such as `ME-INJ-901`, `ME-EXV-902`, `ME-LIN-903`, `PUMP-204`, `PUR-801`, `ELEC-301`, `VALV-801`) are essential for propulsion, power generation, or statutory safety:

- Whenever a `CRITICAL` item drops below `minimum_stock`, a replenishment PR must be raised within **24 hours**.
- If a `CRITICAL` item reaches **zero stock (`quantity_on_hand = 0`)** (for example, `ME-LIN-903`, `AE-GOV-224`, `ELEC-303`, `DECK-404`, or `VALV-804`), the Chief Engineer must immediately notify the **Technical Superintendent** and initiate **Emergency Procurement** (Section 6).

---

## 5. Preferred Suppliers

Orders must be placed with the `preferred_supplier` listed in `spare_parts_catalogue.csv` and detailed in `supplier_catalogue.md`.

- Non-preferred or unapproved vendors may only be used if the preferred supplier confirms in writing that the part is out of stock or cannot meet the required vessel sailing schedule, and the substitution is approved by the Technical Superintendent.

---

## 6. Emergency Procurement

An **Emergency Purchase** is authorized only when a `CRITICAL` failure threatens vessel safety, propulsion, or port-state detention:

- The **Technical Superintendent** may verbally authorize an immediate order up to **$10,000 USD** with a `24`-hour retroactive written PR filing requirement.
- Emergency orders above **$10,000 USD** require rapid email/SMS approval from the **Fleet Operations Manager**.
- Emergency expedite surcharges (`10%–15%` or flat `$220` per `supplier_catalogue.md`) are automatically approved under emergency authorization.

---

## 7. Quote Requirements

- **Under $3,000 USD:** Single quote or contracted catalogue price from the `preferred_supplier` is sufficient.
- **$3,000 to $15,000 USD:** Minimum **two (2) competitive written quotes** unless the part is an OEM sole-source item (documented with a Sole-Source Justification form).
- **Above $15,000 USD:** Minimum **three (3) formal sealed quotes** or verified OEM sole-source framework contract.

---

## 8. Purchase Orders

Every approved PR converts to a numbered Purchase Order (`PO-HC-YYYY-XXXX`) issued by Fleet Procurement. The PO must state `part_number`, quantity, agreed `unit_price_usd`, Incoterms (`CIF`, `DAP`, `FCA`, or `CIP`), required delivery port, and vessel agent contact.

---

## 9. Receiving

Upon delivery to the port agent or vessel gangway:

- The receiving officer checks package count, external integrity, and matching `part_number` against the PO and packing list.
- Any shipping damage or short-shipment must be noted on the delivery receipt and reported to Fleet Procurement within **24 hours**.

---

## 10. Inspection

- **Critical Spares & Pressure/Safety Parts:** Must undergo physical dimension/part-number verification and certificate check (material test certificate or class certificate where applicable) by the **Second Engineer** or **Chief Engineer** prior to entering the shipboard store.
- Discrepant or non-conforming parts must be quarantined and returned under the supplier's warranty/return terms (`supplier_catalogue.md`).

---

## 11. Stock Replenishment

Standard replenishment target is to restore `quantity_on_hand` back to `minimum_stock` (or `minimum_stock + 1` for `HIGH`/`CRITICAL` items with `lead_time_days >= 14`, subject to Technical Superintendent approval).

- **Replenishment Quantity Formula:** `additional_units_required = max(0, minimum_stock - quantity_on_hand)`.
- **Replenishment Cost Formula:** `estimated_cost_usd = additional_units_required * unit_price_usd`.
- Monthly stock audits are performed on the **1st of each month** by the Engine Storekeeper and Chief Officer.

---

## 12. Documentation

All PRs, POs, competitive quotes, sole-source justifications, and signed receiving notes must be retained in the Fleet Procurement archive for **5 years** for class and financial audit compliance.

---

## 13. Conflict of Interest

Shipboard officers and shore procurement staff must not accept personal gifts, commissions, or rebates from marine suppliers. Any family or financial relationship with a vendor must be disclosed to Compliance within `14` days.

---

## 14. Exceptions

Any deviation from approval thresholds, quote counts, or preferred-supplier rules requires written sign-off from the **Fleet Operations Manager** and **Director of Technical & Finance** prior to PO issuance, except under Section 6 Emergency Procurement.
