"""Manual diagnostic script for trend queries (not part of automated pytest suite)."""
from pathlib import Path
import sys

CSV_PATH = Path("backend/storage/datasets/424cf42df64447b78009f609ec2e61bc.csv")


def main() -> None:
    if not CSV_PATH.exists():
        print(f"Skipping manual trend investigation: {CSV_PATH} not found.")
        return

    sys.path.insert(0, "backend")
    import pandas as pd
    from app.analytics.exploration_engine import execute_trend_query
    from app.schemas.exploration import ExploreQueryRequest

    df = pd.read_csv(CSV_PATH)
    print("Dataset shape:", df.shape)
    for gran in ["month", "year", "day"]:
        for agg in ["mean", "count"]:
            req = ExploreQueryRequest(
                query_type="trend",
                x_column="date",
                metric_column="batting_team_strength",
                time_granularity=gran,
                aggregation=agg,
            )
            res = execute_trend_query(df, req)
            pts = res["data_points"][:5]
            print(f"=== {gran} / {agg}: total {len(res['data_points'])} pts ===")
            for p in pts:
                print("  ", p)


if __name__ == "__main__":
    main()
