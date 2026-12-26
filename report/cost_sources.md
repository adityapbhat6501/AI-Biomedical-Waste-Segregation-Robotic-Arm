# Cost basis for Table 18 (component cost sheet)

Report: `report/Project_Report (2).docx`, chapter **COST OF THE PROJECT**, Table 18.

Prices are indicative Indian retail prices in November 2026 for the parts as
specified. GST is included and shipping is excluded. They are planning
figures, not invoice values; replace them with the actual purchase amounts if
the team has the bills.

Amount = Quantity × Unit price, computed in code (`_apply_cost_refs_photos.py`),
never typed by hand. The table rounds nothing; amounts are exact products.

## 1. Prices used

| Sl. | Component (as in Table 18) | Qty | Unit price (INR) | Amount (INR) |
|---:|---|---:|---:|---:|
| 1 | ESP32 DevKit V1 | 2 | 449 | 898 |
| 2 | ESP32-C3 Mini | 1 | 349 | 349 |
| 3 | PCA9685 16-channel PWM board | 1 | 349 | 349 |
| 4 | DRV8825 stepper driver | 2 | 249 | 498 |
| 5 | NEMA17 stepper motor | 2 | 1499 | 2998 |
| 6 | MG996R-class servo | 2 | 749 | 1498 |
| 7 | MG90S-class servo | 1 | 249 | 249 |
| 8 | Mechanical limit switch | 1 | 149 | 149 |
| 9 | Analogue joystick module | 2 | 149 | 298 |
| 10 | USB camera | 1 | 4299 | 4299 |
| 11 | 12 V DC power supply | 1 | 899 | 899 |
| 12 | 5 V power bank | 1 | 2499 | 2499 |
| 13 | 100 microfarad capacitor | 2 | 10 | 20 |
| 14 | Printed frame, fasteners and wiring | 1 set | 6500 | 6500 |

**Total = 21,503 INR** (rows 1–14), which is inside the 20,000–22,000 band
agreed for the report.

## 2. Row 14 — printed frame, fasteners and wiring

The workspace has no filament mass, slicer project or fastener bill, so this
row is costed as a single assembly: filament for the printed links and
brackets, screws and inserts, bearings, servo horns, wire, sleeving and
connectors. It is one line because the build has no itemised bill of materials
for these consumables.

## 3. Arithmetic check

```
 449 x 2 =  898        749 x 2 = 1498
 349 x 1 =  349        249 x 1 =  249
 349 x 1 =  349        149 x 1 =  149
 249 x 2 =  498        149 x 2 =  298
1499 x 2 = 2998       4299 x 1 = 4299
 899 x 1 =  899       2499 x 1 = 2499
  10 x 2 =   20       6500 x 1 = 6500
sum(rows 1-14) = 21503
```

Recomputing the printed Amount column against Quantity × Unit price in the
rendered table gives no mismatch (asserted in the edit script).

## 4. Caveats

- Prices move; the note under Table 18 says that the figures are indicative
  prices for the parts as specified and not the amounts actually paid.
- The Total row is the sum of rows 1–14; it is no longer left blank.
