import logging
from typing import List, Optional, Tuple
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, RobustScaler, StandardScaler

logger = logging.getLogger(__name__)


def build_numeric_pipeline(
    scale: bool = True,
    robust_scaling: bool = False,
    add_indicator: bool = False
) -> Pipeline:
    """
    Builds a leakage-safe numeric preprocessing pipeline:
    - Median imputation (resistant to extreme outliers)
    - Optional missingness indicator
    - Optional feature scaling (StandardScaler or RobustScaler)
    """
    steps = [
        ("imputer", SimpleImputer(strategy="median", add_indicator=add_indicator))
    ]

    if scale:
        scaler = RobustScaler() if robust_scaling else StandardScaler()
        steps.append(("scaler", scaler))

    return Pipeline(steps=steps)


def build_categorical_pipeline(
    max_categories: int = 20,
    fill_value: str = "__MISSING__"
) -> Pipeline:
    """
    Builds a leakage-safe categorical preprocessing pipeline:
    - Constant missing-category imputation
    - Bounded one-hot encoding with automatic grouping of infrequent classes
    - Robust handling of novel/unseen categories at inference time
    """
    return Pipeline(steps=[
        ("imputer", SimpleImputer(strategy="constant", fill_value=fill_value)),
        ("encoder", OneHotEncoder(
            handle_unknown="ignore",
            sparse_output=False,
            max_categories=max_categories
        ))
    ])


def create_prediction_preprocessor(
    numeric_features: Optional[List[str]] = None,
    categorical_features: Optional[List[str]] = None,
    scale_numeric: bool = True,
    robust_scaling: bool = False,
    max_categories: int = 20
) -> ColumnTransformer:
    """
    Creates an encapsulated, leakage-safe scikit-learn ColumnTransformer.
    
    CRITICAL LEAKAGE REQUIREMENT:
    This transformer must be fitted STRICTLY on the training partition:
        X_train_trans = preprocessor.fit_transform(X_train)
        X_test_trans = preprocessor.transform(X_test)
    
    Never fit this transformer on the entire unpartitioned dataset.
    """
    num_cols = list(numeric_features or [])
    cat_cols = list(categorical_features or [])

    transformers = []

    if num_cols:
        transformers.append((
            "numeric",
            build_numeric_pipeline(scale=scale_numeric, robust_scaling=robust_scaling),
            num_cols
        ))

    if cat_cols:
        transformers.append((
            "categorical",
            build_categorical_pipeline(max_categories=max_categories),
            cat_cols
        ))

    if not transformers:
        # Fallback identity passthrough for empty feature sets
        return ColumnTransformer(transformers=[("passthrough", "passthrough", [])], remainder="drop")

    return ColumnTransformer(
        transformers=transformers,
        remainder="drop",
        verbose_feature_names_out=False
    )


def fit_and_transform_splits(
    X_train: pd.DataFrame,
    X_test: pd.DataFrame,
    numeric_features: Optional[List[str]] = None,
    categorical_features: Optional[List[str]] = None,
    scale_numeric: bool = True
) -> Tuple[np.ndarray, np.ndarray, ColumnTransformer, List[str]]:
    """
    Applies strict leakage-safe transformation across train and test splits:
    1. Fits imputer and encoder statistics STRICTLY on X_train.
    2. Transforms X_train using fitted statistics.
    3. Transforms X_test using training-fitted statistics without refitting.
    
    Returns:
        (X_train_transformed, X_test_transformed, fitted_preprocessor, output_feature_names)
    """
    preprocessor = create_prediction_preprocessor(
        numeric_features=numeric_features,
        categorical_features=categorical_features,
        scale_numeric=scale_numeric
    )

    # Strictly fit on train
    X_train_proc = preprocessor.fit_transform(X_train)
    # Strictly transform on test
    X_test_proc = preprocessor.transform(X_test)

    # Extract feature names safely
    try:
        feature_names = list(preprocessor.get_feature_names_out())
    except Exception:
        feature_names = [f"feat_{i}" for i in range(X_train_proc.shape[1])]

    return X_train_proc, X_test_proc, preprocessor, feature_names

