# BlueHarbor Marine Systems — Equipment Compatibility & Technical Reference

**Document ID:** BH-TECH-COMP-003  
**Vessel:** MV Horizon Crest  
**Effective Date:** January 1, 2026  

---

## 1. Purpose

This technical reference defines equipment models installed aboard **MV Horizon Crest**, supported replacement part numbers from `spare_parts_catalogue.csv`, model-generation restrictions (e.g., Mark I vs. Mark II), approved substitutions, and safety warnings.

Note: This document provides static engineering compatibility rules only. It does **not** contain live vessel telemetry, real-time sensor readings, or external classification-society legal rulings.

---

## 2. BH-ME900 Main Engine (Mark I vs. Mark II)

**MV Horizon Crest** operates a **BH-ME900 Mark II** main propulsion engine (6-cylinder medium-speed marine diesel, `4,800 kW`). Because earlier fleet sister ships used the **BH-ME900 Mark I**, several spare parts in the shared catalogue are strictly generation-specific:

- **Cross-Compatible (Both Mark I & Mark II):**
  - `ME-INJ-901` (High-Pressure Fuel Injector) — Fully compatible with both Mark I and Mark II.
  - `ME-EXV-902` (Exhaust Valve Spindle) — Fully compatible with both Mark I and Mark II.
  - `VALV-803` (Main Engine Jacket Water Thermostatic Valve) — Compatible with both generations.
  - `BEAR-902` (Stern Tube Aft Seal Lip Ring Set) — Compatible with both generations.
- **Mark I ONLY (PROHIBITED on MV Horizon Crest's BH-ME900 Mark II):**
  - `ME-LIN-903` (Cylinder Liner Kit) — Designed exclusively for `BH-ME900 Mark I` (standard bore). Installing `ME-LIN-903` on a **BH-ME900 Mark II** causes cooling-jacket seal mismatch and severe liner scuffing.
  - `FILT-ME-112` (Main Engine Lube Oil Duplex Filter Element) — **Cannot be used on BH-ME900 Mark II**. Mark I uses a `25-micron` housing seat; Mark II requires the finer `10-micron` element (`FILT-ME-114`).
- **Mark II ONLY:**
  - `ME-TRB-904` (Turbocharger Bearing Cartridge) — For `BH-ME900 Mark II` high-pressure turbocharger only.
  - `FILT-ME-114` (Main Engine Mark II Fine Mesh Oil Filter) — Mandatory `10-micron` filter for `BH-ME900 Mark II`.

**Approved Substitution Rule:** There is **no** approved substitution between `FILT-ME-112` and `FILT-ME-114`. Attempting to force `FILT-ME-112` into a Mark II housing voids engine warranty.

---

## 3. BH-AE220 Auxiliary Generator

MV Horizon Crest carries three `BH-AE220` marine diesel generator sets (`440V`, `60 Hz`, `MarineVolt`):

- **Supported Components:**
  - `AE-AVR-221` (Automatic Voltage Regulator) — Direct fit for `BH-AE220 GenSet`.
  - `AE-STR-222` (24V Electric Starter Motor) — Direct fit.
  - `AE-GSK-223` (Cylinder Head Gasket Set) — Direct fit.
  - `AE-GOV-224` (Electronic Speed Governor) — Direct fit; requires `24V DC` supply from `ELEC-303`.
  - `FILT-AE-115` (Auxiliary Engine Fuel Spin-On Filter) — Direct fit.
  - `ELEC-301` (`440V` Air Circuit Breaker) and `ELEC-303` (`24V DC` Battery Charger Module) interface directly with the `BH-AE220` switchboard bus.
- **Warning:** Replacing `AE-AVR-221` or `AE-GOV-224` requires disconnecting the `24V DC` battery bank and verifying zero residual voltage. Remember from `supplier_catalogue.md` that `Apex Vessel Systems` electronic boards are **non-returnable** once anti-static seals are opened.

---

## 4. OC-P400 Cooling Pump & OC-P410 Ballast System

MV Horizon Crest uses `OC-P400` centrifugal sea-water cooling pumps and `OC-P410` ballast pumps (`Oceanic Flow`):

- **Shared Compatible Components:**
  - `PUMP-204` (Main Bilge Centrifugal Pump Impeller) — Compatible with both `OC-P400` and `OC-P410`.
  - `PUMP-205` (Mechanical Shaft Seal Kit) — Compatible with `OC-P400`, `OC-P410`, and legacy `OC-P350`.
  - `VALV-801` (DN100 Sea Chest Butterfly Valve) — Compatible with both `OC-P400` and `OC-P410` suction manifolds.
  - `BEAR-901` (Drive-End Ball Bearing) — Compatible with both `OC-P400` and `OC-P410`.
- **Model-Specific Restrictions:**
  - `PUMP-206` (Sea Water Cooling Pump Housing) fits **`OC-P400` only** (bronze marine casing); it does **not** fit `OC-P410`.
  - `PUMP-207` (Ballast Pump Wear Ring Set) fits **`OC-P410` only**.

---

## 5. HL-PUR80 Fuel Purifier

Heavy fuel oil and marine diesel purification is handled by two `HL-PUR80` high-speed centrifugal separators (`HarborLine Sep`):

- **Supported Components:**
  - `PUR-801` (Fuel Purifier Bowl Disc Stack) — Fits `HL-PUR80` only. Must remain paired by serial number; mixing discs from a `HL-PUR60` causes dangerous bowl imbalance at `7,500 RPM`.
  - `PUR-802` (Purifier Main Drive Belt) — Compatible with both `HL-PUR80` and `HL-PUR60`.
  - `PUR-803` (O-Ring & Bowl Seal Pack) — Fits `HL-PUR80` only.
  - `PUR-804` (Water Transducer Sensor) — Fits `HL-PUR80` only.
  - `BEAR-903` (Purifier Vertical Bowl Spindle Bearing) — Fits `HL-PUR80` only.
  - `VALV-804` (Fuel Oil Quick-Closing Valve Actuator) — Fits `HL-PUR80` feed manifold and `BH-ME900` fuel supply line.

---

## 6. AV-COMP60 Starting Air Compressor

Two `AV-COMP60` two-stage `30-bar` air compressors (`AeroVess`) supply starting air for `BH-ME900`:

- **Supported Components:**
  - `COMP-601` (Piston Ring Set) — `AV-COMP60` only.
  - `COMP-602` (Suction & Discharge Valve Plate) — `AV-COMP60` only.
  - `COMP-603` (Air Dryer Desiccant Cartridge) — Compatible with both `AV-COMP60` and smaller `AV-COMP40`.
  - `COMP-604` (Safety Relief Valve `30 Bar`) — `AV-COMP60` only. **Critical Safety Warning:** Never substitute a lower-pressure relief valve or adjust the factory `30-bar` seal on `COMP-604`.

---

## 7. Cross-System Compatibility & Maintenance Notes

- **Deck Hydraulics (`Kestrel Deck`):** `FILT-HYD-116` (Hydraulic Return Line Filter) is shared across both `KD-CR15` Deck Cranes and `KD-HC200` Hatch Cover cylinders, whereas `DECK-401` (`KD-HC200`) and `DECK-404` (`KD-CR15`) are model-specific.
- **HVAC (`PolarBreeze`):** `HVAC-503` (Bridge AHU Filter Pack) fits both `PB-AHU12` and `PB-AHU15`; `BEAR-904` fits both `PB-EF22` and `PB-AHU12`.
- **Storage & Shelf Life:** Elastomer seals (`PUMP-205`, `PUR-803`, `DECK-401`) and gas detector cells (`SAFE-703`) must be stored in temperature-controlled lockers (`< 30°C`) and rotated first-in, first-out (FIFO).
