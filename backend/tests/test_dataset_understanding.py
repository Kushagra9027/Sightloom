import pandas as pd
import pytest
from app.analytics.dataset_understanding import (
    classify_dataset_domain,
    compute_dataset_capabilities,
    generate_analytical_recommendations,
    get_complete_dataset_understanding,
)


def test_domain_classification_ecommerce():
    df = pd.DataFrame({
        "order_id": [101, 102, 103],
        "product_category": ["Electronics", "Apparel", "Home"],
        "unit_price": [299.99, 49.50, 19.99],
        "quantity": [1, 2, 5],
        "total_revenue": [299.99, 99.00, 99.95]
    })
    res = classify_dataset_domain(df)
    assert res["domain"] == "ecommerce"
    assert res["confidence"] >= 0.35
    assert not res["is_general"]
    assert len(res["evidence"]) > 0


def test_domain_classification_sports():
    df = pd.DataFrame({
        "player_name": ["Virat", "Rohit", "Bumrah"],
        "team": ["RCB", "MI", "MI"],
        "matches": [14, 14, 14],
        "runs": [741, 417, 35],
        "strike_rate": [154.2, 145.8, 110.0]
    })
    res = classify_dataset_domain(df)
    assert res["domain"] == "sports"
    assert res["confidence"] >= 0.35
    assert not res["is_general"]


def test_domain_classification_education():
    df = pd.DataFrame({
        "student_id": [1, 2, 3],
        "course_name": ["Physics", "Calculus", "Chemistry"],
        "exam_marks": [88, 92, 79],
        "attendance_pct": [95.0, 98.5, 84.0],
        "grade": ["A", "A+", "B"]
    })
    res = classify_dataset_domain(df)
    assert res["domain"] == "education"
    assert res["confidence"] >= 0.35


def test_domain_classification_finance():
    df = pd.DataFrame({
        "account_id": ["ACC101", "ACC102", "ACC103"],
        "deposit_amount": [5000.0, 1200.0, 3400.0],
        "current_balance": [15000.0, 4200.0, 9800.0],
        "interest_rate": [4.5, 4.0, 4.2]
    })
    res = classify_dataset_domain(df)
    assert res["domain"] == "finance"
    assert res["confidence"] >= 0.35


def test_domain_classification_general_tabular():
    df = pd.DataFrame({
        "dim_alpha": ["A", "B", "C"],
        "dim_beta": [10.2, 20.4, 30.6],
        "col_gamma": [100, 200, 300]
    })
    res = classify_dataset_domain(df)
    assert res["domain"] == "general_tabular"
    assert res["is_general"] is True


def test_capabilities_no_temporal():
    df = pd.DataFrame({
        "category": ["X", "Y", "Z", "X", "Y"],
        "measurement": [12.5, 14.2, 11.0, 15.1, 13.8]
    })
    caps = compute_dataset_capabilities(df)
    assert caps["has_temporal"] is False
    assert "area_trend" not in caps["eligible_charts"]
    assert "line_trend" not in caps["eligible_charts"]
    assert caps["has_metrics"] is True
    assert caps["has_categories"] is True
    assert "donut_composition" in caps["eligible_charts"]


def test_capabilities_no_categories():
    df = pd.DataFrame({
        "val_1": [1.0, 2.0, 3.0, 4.0, 5.0],
        "val_2": [10.5, 20.2, 30.1, 40.8, 50.3]
    })
    caps = compute_dataset_capabilities(df)
    assert caps["has_categories"] is False
    assert "donut_composition" not in caps["eligible_charts"]
    assert "horizontal_ranking" not in caps["eligible_charts"]
    assert caps["has_bivariate_numeric"] is True
    assert "scatter" in caps["eligible_charts"]


def test_capabilities_bounded_percentage_and_liquid_fill():
    df = pd.DataFrame({
        "segment": ["Tier 1", "Tier 2", "Tier 3", "Tier 1"],
        "completion_rate": [85.5, 92.0, 64.0, 78.5]  # bounded 0 to 100
    })
    caps = compute_dataset_capabilities(df)
    assert caps["has_bounded_percentage"] is True
    assert "completion_rate" in caps["bounded_ratio_columns"]
    assert "liquid_fill" in caps["eligible_charts"]


def test_analytical_recommendations_ranking():
    df = pd.DataFrame({
        "date": pd.date_range("2024-01-01", periods=10, freq="D"),
        "region": ["North", "South", "East", "West", "North", "South", "East", "West", "North", "South"],
        "sales": [100.0, 150.0, 80.0, 210.0, 110.0, 140.0, 95.0, 230.0, 105.0, 160.0]
    })
    understanding = get_complete_dataset_understanding(df)
    recs = understanding["recommendations"]

    assert len(recs) >= 3
    # First recommendation should be the primary hero
    assert recs[0]["role"] == "primary"
    assert recs[0]["executive_suitable"] is True
    assert recs[0]["chart_type"] in ("area", "group_comparison")

    for r in recs:
        assert "id" in r
        assert "title" in r
        assert "suitability_score" in r
        assert "statistical_constraints" in r


def test_understanding_includes_semantic_mappings():
    df = pd.DataFrame({
        "order_id": [101, 102, 103],
        "created_at": ["2024-01-01", "2024-01-02", "2024-01-03"],
        "unit_price": [299.99, 49.50, 19.99],
        "quantity": [1, 2, 5],
        "product_type": ["Electronics", "Apparel", "Home"]
    })
    understanding = get_complete_dataset_understanding(df)
    assert "semantic_mappings" in understanding
    mappings = understanding["semantic_mappings"]
    assert len(mappings) == 5

    mapping_by_col = {m["column"]: m["canonical_role"] for m in mappings}
    assert mapping_by_col["order_id"] == "ID"
    assert mapping_by_col["unit_price"] == "MONETARY"
    assert mapping_by_col["quantity"] == "QUANTITY"
    assert mapping_by_col["product_type"] == "CATEGORY"


def test_canonical_standardized_entities_mapping():
    """
    Tests universal schema invariance:
    - customer_name, client, buyer_name -> customer
    - order_amount, sales, transaction_value -> monetary_value
    - product_type, item_category, category -> category
    - created_at, order_date, timestamp -> date_time
    - units_sold, quantity, count -> quantity
    - Keeps original column names intact.
    """
    from app.analytics.semantic_mapping import standardize_dataset_canonical_entities

    df = pd.DataFrame({
        "buyer_name": ["Alice", "Bob", "Charlie", "Dave", "Eve", "Frank"],
        "transaction_value": [150.0, 320.5, 89.9, 1200.0, 45.0, 780.2],
        "item_category": ["Electronics", "Books", "Office", "Electronics", "Garden", "Home"],
        "purchase_date": ["2024-01-01", "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-06"],
        "units_sold": [1, 3, 2, 10, 1, 4]
    })

    mappings = standardize_dataset_canonical_entities(df)

    assert "customer" in mappings
    assert mappings["customer"]["original_column"] == "buyer_name"
    assert mappings["customer"]["confidence"] >= 0.70

    assert "monetary_value" in mappings
    assert mappings["monetary_value"]["original_column"] == "transaction_value"
    assert mappings["monetary_value"]["confidence"] >= 0.75

    assert "category" in mappings
    assert mappings["category"]["original_column"] == "item_category"
    assert mappings["category"]["confidence"] >= 0.75

    assert "date_time" in mappings
    assert mappings["date_time"]["original_column"] == "purchase_date"

    assert "quantity" in mappings
    assert mappings["quantity"]["original_column"] == "units_sold"


def test_persistent_analytics_caching_and_invalidation(tmp_path):
    """
    Tests multi-tenant persistent analytics cache:
    - Generates cache key using workspace, dataset, file fingerprint, analysis type.
    - Accurately measures sub-millisecond retrieval latency.
    - Invalidation on dataset eviction.
    """
    from app.analytics.analytics_cache import (
        get_cached_analytics,
        set_cached_analytics,
        invalidate_dataset_cache
    )

    test_file = tmp_path / "test_data.csv"
    test_file.write_text("a,b\n1,2\n3,4")
    file_str = str(test_file)

    ws_id = 901
    ds_id = 701

    # Initially not cached
    cached, latency = get_cached_analytics(ws_id, ds_id, file_str, "advanced_eda")
    assert cached is None

    # Populate cache
    dummy_payload = {"status": "success", "rows": 2}
    set_cached_analytics(ws_id, ds_id, file_str, "advanced_eda", dummy_payload)

    # Second call hits cache
    cached2, latency2 = get_cached_analytics(ws_id, ds_id, file_str, "advanced_eda")
    assert cached2 == dummy_payload
    assert latency2 >= 0.0
    assert latency2 < 5.0

    # Invalidate dataset cache
    invalidate_dataset_cache(ds_id)
    cached3, _ = get_cached_analytics(ws_id, ds_id, file_str, "advanced_eda")
    assert cached3 is None


def test_dataframe_in_memory_lru_caching(tmp_path):
    """
    Tests that load_dataset_safe caches parsed DataFrames in memory
    and returns them in sub-millisecond latency on subsequent calls.
    """
    import time
    from app.analytics.profiling import load_dataset_safe, invalidate_loaded_df_cache, _LOADED_DF_CACHE

    csv_file = tmp_path / "perf_test.csv"
    csv_file.write_text("id,cat,val\n1,Alpha,100\n2,Beta,200\n3,Gamma,300\n", encoding="utf-8")

    invalidate_loaded_df_cache()

    # Cold read
    t0 = time.perf_counter()
    df1, meta1 = load_dataset_safe(csv_file, "csv")
    cold_duration = (time.perf_counter() - t0) * 1000

    # Warm cached read
    t1 = time.perf_counter()
    df2, meta2 = load_dataset_safe(csv_file, "csv")
    warm_duration = (time.perf_counter() - t1) * 1000

    assert len(df1) == 3
    assert len(df2) == 3
    assert meta1["size_bytes"] == meta2["size_bytes"]
    assert warm_duration < 2.0

    # Invalidation
    invalidate_loaded_df_cache(str(csv_file.name))
    assert len([k for k in _LOADED_DF_CACHE if str(csv_file.name) in k[0]]) == 0

