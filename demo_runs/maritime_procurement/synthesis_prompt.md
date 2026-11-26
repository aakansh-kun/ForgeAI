# Synthesis Prompt — Maritime Spare-Parts Procurement Dataset

This synthetic dataset was authored for the ForgeAI Phase 8B demonstration under the following rules:

1. **Fictional Entities**: Company is **BlueHarbor Marine Systems**; vessel is **MV Horizon Crest** (multipurpose cargo vessel). All part numbers, manufacturers, suppliers, prices, and policies are fictional.
2. **Structured + Unstructured Mix**:
   - `spare_parts_catalogue.csv`: 48 rows with columns `part_number`, `part_name`, `category`, `manufacturer`, `equipment_model`, `compatible_equipment`, `location`, `quantity_on_hand`, `minimum_stock`, `unit`, `unit_price_usd`, `preferred_supplier`, `lead_time_days`, `criticality`, `last_updated`.
   - `supplier_catalogue.md`: 4 fictional suppliers (`NorthStar Marine Components`, `Oceanic Technical Supply`, `HarborLine Engineering`, `Apex Vessel Systems`).
   - `procurement_policy.md`: 14 sections with explicit USD approval thresholds, emergency procurement rules, and quote requirements.
   - `equipment_compatibility.md`: 5 vessel systems (`BH-ME900 Main Engine`, `BH-AE220 Auxiliary Generator`, `OC-P400 Cooling Pump`, `HL-PUR80 Fuel Purifier`, `AV-COMP60 Air Compressor`) with Mark I vs. Mark II compatibility restrictions.
3. **Cross-Source Relationships**: At least 6 factual relationships spanning CSV + Policy (approval thresholds by order cost), CSV + Compatibility (Mark II exclusions and approved substitutions), and CSV + Supplier Catalogue (MOQ, emergency surcharge, and warranty).
4. **Intentional Unsupported Areas**: Live supplier inventory, real-time shipping/AIS status, live market pricing, live vessel telemetry, weather forecasts, external vendor credit, legal/customs-law advice, and live port availability.
