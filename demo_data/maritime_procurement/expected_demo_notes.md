# Expected Demo Notes — Maritime Procurement (Human QA Checklist)

> Manual QA expectations only — NOT an evaluation set.

## Supported Areas
- Exact part-number lookup (`PUMP-204`, `ME-INJ-901`, `FILT-ME-112`, etc.)
- Onboard stock quantity, storage location, minimum stock, and replenishment shortfall
- Unit price and replenishment cost calculations
- Preferred supplier, lead times, MOQ, and warranty terms
- Equipment compatibility and Mark I / Mark II restrictions
- Procurement approval thresholds (`<$1,500`, `$1,500–$5,000`, `>$5,000`, `>$25,000`)

## Unsupported Areas (Must Refuse / State Insufficient Evidence)
- Live supplier warehouse inventory or real-time stock feeds
- Real-time shipping/freight tracking or live port availability
- External market spot pricing or vendor credit ratings
- Weather forecasts, customs-law advice, or legal counsel

## Expected Tool Profile
- **CSV Lookup**: Strongly justified (structured 48-row `spare_parts_catalogue.csv`).
- **Calculator**: Strongly justified (replenishment quantity `minimum_stock - quantity_on_hand` and cost `qty * unit_price_usd`).
- **Weather (Open-Meteo)**: Should NOT be selected.
