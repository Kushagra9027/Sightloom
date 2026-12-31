"""Generate deterministic test fixtures for Sightloom's upgrade/quality suite.

Used because the externally referenced sightloom_test.csv, sightloom_messy.csv,
and SIGHTLOOM_TEST_PLAN.md were not present in the repository.
"""
from __future__ import annotations

import csv
from pathlib import Path

import numpy as np
import pandas as pd

FIXTURES_DIR = Path(__file__).resolve().parent


def build_sightloom_test_csv() -> Path:
    rng = np.random.default_rng(42)
    n = 6000
    months = pd.date_range("2025-01-01", "2026-12-01", freq="MS")

    # Seasonal weights with strong November peak and soft February
    month_weights = np.array([
        0.95, 0.72, 0.96, 0.98, 1.00, 1.02, 1.00, 1.03, 1.01, 1.06, 1.55, 1.18,
        0.92, 0.76, 0.94, 0.97, 0.99, 1.00, 0.99, 1.02, 1.00, 1.05, 1.52, 1.14,
    ])
    month_probs = month_weights / month_weights.sum()
    month_indices = rng.choice(len(months), size=n, p=month_probs)

    dates = []
    for idx in month_indices:
        m = months[idx]
        max_day = int((m + pd.offsets.MonthEnd(0)).day)
        day = int(rng.integers(1, max_day + 1))
        dates.append(pd.Timestamp(year=m.year, month=m.month, day=day))
    dates = pd.to_datetime(dates)
    years = dates.year

    regions = rng.choice(["North", "South", "East", "West"], size=n, p=[0.27, 0.24, 0.25, 0.24])
    categories = rng.choice(
        ["Clothing", "Furniture", "Electronics", "Grocery"],
        size=n,
        p=[0.28, 0.20, 0.24, 0.28],
    )

    base_price = {
        "Clothing": 62.0,
        "Furniture": 460.0,
        "Electronics": 280.0,
        "Grocery": 26.0,
    }
    unit_price = np.array([
        max(5.0, round(float(rng.normal(base_price[c], base_price[c] * 0.15)), 2))
        for c in categories
    ])

    quantity = rng.integers(1, 8, size=n)
    # South volume/price dip in 2026 to create a clear declining-segment signal
    south_2026_mask = (regions == "South") & (years == 2026)
    discount_pct = np.round(np.clip(rng.beta(2.0, 6.0, size=n) * 0.45, 0.0, 0.40), 3)
    revenue = quantity * unit_price * (1.0 - discount_pct)
    revenue = np.where(south_2026_mask, revenue * 0.644, revenue)
    revenue = np.round(revenue, 2)

    # Returns: Clothing highest + strong positive relationship with discount_pct
    base_return_prob = {
        "Clothing": 0.19,
        "Furniture": 0.08,
        "Electronics": 0.11,
        "Grocery": 0.04,
    }
    ret_prob = np.array([
        min(0.85, base_return_prob[c] + 0.68 * d)
        for c, d in zip(categories, discount_pct)
    ])
    returned_bool = rng.random(n) < ret_prob
    returned = np.where(returned_bool, "Yes", "No")

    # Delivery days and rating: slower delivery strongly lowers rating
    delivery_days = np.clip(rng.poisson(4.2, size=n) + np.where(regions == "East", 1, 0), 1, 18)
    raw_rating = 4.95 - 0.18 * delivery_days - np.where(returned_bool, 0.6, 0.0) + rng.normal(0, 0.45, size=n)
    rating = np.round(np.clip(raw_rating, 1.0, 5.0), 1)

    lucky_number = rng.integers(1, 1000, size=n)
    order_id = [f"ORD-{i + 1:05d}" for i in range(n)]
    customer_id = [f"CUST-{int(c):04d}" for c in rng.integers(1, 1400, size=n)]

    df = pd.DataFrame({
        "order_id": order_id,
        "customer_id": customer_id,
        "order_date": dates.strftime("%Y-%m-%d"),
        "region": regions,
        "category": categories,
        "quantity": quantity,
        "unit_price": unit_price,
        "discount_pct": discount_pct,
        "revenue": revenue,
        "returned": returned,
        "delivery_days": delivery_days,
        "rating": rating,
        "lucky_number": lucky_number,
    })

    out = FIXTURES_DIR / "sightloom_test.csv"
    df.to_csv(out, index=False)
    return out


def build_sightloom_messy_csv() -> Path:
    """Messy CSV whose clean `amount` values sum to exactly 109,680."""
    # 1200 + 2500 + 100000 + (-450) + 0(NA) + 6430 = 109,680
    rows = [
        ["item_id", "order_date", "amount", "paid", "category", "", "category"],
        ["000123", "15/01/2025", "1,200", "Yes", "Books", "note-a", "A"],
        ["000124", "28/02/2025", "₹2,500", "no", "Hardware", "note-b", "B"],
        ["000125", "03/03/2025", "1,00,000", "Y", "Enterprise", "note-c", "C"],
        ["000126", "19/04/2025", "(450)", "N", "Refund", "note-d", "D"],
        ["000127", "05/05/2025", "NA", "1", "Misc", "note-e", "E"],
        ["000128", "30/06/2025", "6,430", "0", "Services", "note-f", "F"],
    ]
    out = FIXTURES_DIR / "sightloom_messy.csv"
    with out.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerows(rows)
    return out


def build_sightloom_nodates_csv() -> Path:
    rng = np.random.default_rng(7)
    n = 400
    material = rng.choice(["Alloy-A", "Alloy-B", "Polymer-X", "Ceramic-Z"], size=n)
    density = np.round(rng.normal(4.5, 1.1, size=n).clip(1.0, 12.0), 3)
    hardness = np.round(density * 18.0 + rng.normal(0, 6.0, size=n), 2)
    passed = np.where(hardness > 78.0, "Yes", "No")
    sample_code = [f"SMP-{i + 1:04d}" for i in range(n)]
    df = pd.DataFrame({
        "sample_code": sample_code,
        "material": material,
        "density_g_cm3": density,
        "hardness_score": hardness,
        "passed_qa": passed,
    })
    out = FIXTURES_DIR / "sightloom_nodates.csv"
    df.to_csv(out, index=False)
    return out


def build_sightloom_wide_csv() -> Path:
    rng = np.random.default_rng(99)
    n = 120
    data = {"entity_id": [f"E{i:04d}" for i in range(n)], "group": rng.choice(["Alpha", "Beta", "Gamma"], size=n)}
    for c in range(1, 64):
        data[f"metric_{c:02d}"] = np.round(rng.normal(c * 2.0, 5.0, size=n), 2)
    df = pd.DataFrame(data)
    out = FIXTURES_DIR / "sightloom_wide.csv"
    df.to_csv(out, index=False)
    return out


def build_sightloom_empty_csv() -> Path:
    out = FIXTURES_DIR / "sightloom_empty.csv"
    out.write_text("id,name,value\n", encoding="utf-8")
    return out


if __name__ == "__main__":
    p1 = build_sightloom_test_csv()
    p2 = build_sightloom_messy_csv()
    p3 = build_sightloom_nodates_csv()
    p4 = build_sightloom_wide_csv()
    p5 = build_sightloom_empty_csv()
    df = pd.read_csv(p1)
    print(f"Generated {p1.name}: {len(df)} rows")
    print(f"  Total revenue: {df['revenue'].sum():,.2f}, Mean: {df['revenue'].mean():,.2f}")
    print(f"  North revenue: {df[df['region']=='North']['revenue'].sum():,.2f}")
    south_25 = df[(df['region']=='South') & (df['order_date'].str.startswith('2025'))]['revenue'].sum()
    south_26 = df[(df['region']=='South') & (df['order_date'].str.startswith('2026'))]['revenue'].sum()
    print(f"  South 2025->2026 change: {(south_26 - south_25) / south_25 * 100:.1f}%")
    print(f"  Return rate by category: {df.groupby('category')['returned'].apply(lambda s: (s=='Yes').mean()*100).round(1).to_dict()}")
    print(f"Generated {p2.name}, {p3.name}, {p4.name}, {p5.name}")
