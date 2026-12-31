"""Generate supplementary deterministic fixtures for Sightloom's upgrade/quality suite.

Never touches or overwrites `sightloom_test.csv` or `sightloom_messy.csv`
(the committed source-of-truth fixtures in this directory).
Only generates:
- sightloom_nodates.csv
- sightloom_wide.csv
- sightloom_empty.csv
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

FIXTURES_DIR = Path(__file__).resolve().parent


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
    data = {
        "entity_id": [f"E{i:04d}" for i in range(n)],
        "group": rng.choice(["Alpha", "Beta", "Gamma"], size=n),
    }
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
    p3 = build_sightloom_nodates_csv()
    p4 = build_sightloom_wide_csv()
    p5 = build_sightloom_empty_csv()
    print(f"Generated supplementary fixtures: {p3.name}, {p4.name}, {p5.name}")
