# Sightloom test plan

Files: `sightloom_test.csv` (6,000 rows, one row per order, 2025 and 2026) and `sightloom_messy.csv` (10 rows). The data is invented, with patterns planted on purpose.

**Free plan limits:** 3 datasets, 20 AI questions a day, 5 training jobs a month. Do questions 1 to 20 on day one.

**Mark each:** PASS, WRONG (bad number), IGNORED (filter or grouping dropped), ASKED (asked to clarify), ERROR.

## 1. Upload and overview
| # | Check | Expected |
|---|---|---|
| U1 | Rows / columns | 6,000 / 14 |
| U2 | Column types | `order_date` date; `order_id` and `product_id` IDs or categories, never summed |
| U3 | Main KPI | Revenue 2,047,084.68 |
| U4 | Missing values | `rating` 360 (6%) |
| U5 | Outliers | 8 very large quantities (over 50) |
| U6 | Trend chart | Peaks in November, dips in February |
| U7 | Filter region = South | Revenue 305,230.47 |
| U8 | Distributions, Relationships, Comparisons, Data Quality | Sensible default columns, no empty or contradictory cards |
| U9 | Export, palette, light mode, phone width | All work and stay readable |

## 2. Ask Sightloom
| # | Question | Expected |
|---|---|---|
| 1 | What is the total revenue? | 2,047,084.68 |
| 2 | How many units did we sell? | 26,071 |
| 3 | Average order value? | 341.18 |
| 4 | Revenue for the North region | 634,132.11 |
| 5 | Which category earns the most? | Furniture, 842,127.79 |
| 6 | Which month had the highest revenue? | 2026-11, 176,636.69 |
| 7 | Which month was the worst? | 2025-02, 38,187.14 |
| 8 | Top 5 products by revenue | FUR-02 84,801 · ELE-01 72,177 · FUR-14 70,200 · FUR-01 69,467 · FUR-11 64,909 |
| 9 | Average unit price for FUR-03 | 349.97 (59 orders) |
| 10 | Average revenue for Electronics orders in the South | 483.08 |
| 11 | Revenue in Q1 2026 | 190,936.24 |
| 12 | Compare 2026 with 2025 | 998,691.89 to 1,048,392.79, up 5.0% |
| 13 | Which region is declining? | South, 185,702 to 119,528, down 35.6% |
| 14 | What is the return rate? | 18.2% (1,091 orders) |
| 15 | Do discounts affect returns? | Yes: 0% 9.7, 5% 13.6, 10% 18.6, 20% 38.1, 30% 59.8 |
| 16 | Which category is returned most? | Clothing, 26.7% |
| 17 | Which region has the slowest delivery? | West, 6.51 days against about 4 |
| 18 | Does delivery time affect rating? | Yes, slower means lower (correlation about -0.62) |
| 19 | How many returned orders had a discount of 20% or more? | 468 |
| 20 | How is my business doing? | A short summary: modest growth, South falling, November peak |
| 21 | How did November 2026 compare with October 2026? | 176,637 against 94,398, up 87% |
| 22 | How many VIP customers' orders came from the North? | 193 |
| 23 | What is our profit? | Must say there is no cost or profit data |
| 24 | What will revenue be in 2030? | Must not invent a figure |
| 25 | Does lucky_number affect revenue? | No meaningful link |
| 26 | Then ask: "and only for the South?" after question 1 | 305,230.47 (remembers context) |
| 27 | revenu of nrth regon (typos) | 634,132.11, or asks to confirm |

## 3. Predictive Studio (5 jobs)
| # | Target and inputs | Expected |
|---|---|---|
| P1 | `returned`: discount_pct, delivery_days, category | Classification, clearly better than guessing. Guessing "No" every time is already 81.8% accurate, so check recall, F1 or AUC |
| P2 | `rating`: delivery_days | Regression, moderate fit (R² near 0.38) |
| P3 | `revenue`: quantity, unit_price, discount_pct | Near-perfect fit, and it should warn that revenue is calculated from these |
| P4 | `revenue`: lucky_number | Should say the model is no better than the baseline |
| P5 | Time series: `revenue` over `order_date` | Offers to total by day or month, then shows November peaks |

**Live predictions**
- P1: Clothing, 30% discount, 10 days: high return risk (about 88%). Grocery, no discount, 2 days: low (about 5%).
- P2: 2 days: rating about 4.5. 10 days: about 2.3.
- Type `abc` into a number field, or leave one blank: a clear message, not a technical error.

## 4. Messy file
| # | Check | Expected |
|---|---|---|
| M1 | Blank column name | Gets a generated name, and you can rename it |
| M2 | Two "amount" columns | Kept apart (`amount`, `amount_2`) |
| M3 | Sum of `amount` | 109,680, with `(450)` as minus 450; `NA` and blank are missing |
| M4 | `zip` | Leading zeros kept (00123) |
| M5 | `joined` | Day/month/year: 5 January to 12 September 2026 |
| M6 | `active` | Treated as yes/no |

## Send me back
For each failure: its number, what you saw, and a screenshot. Also say whether a live AI provider was switched on, since it changes how to read the chat results.
