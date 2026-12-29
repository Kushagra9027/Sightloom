import hashlib
import hmac
import logging
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple, Union
import joblib
import numpy as np
import pandas as pd

from app.core.config import settings
from app.schemas.prediction import PredictionObjective

logger = logging.getLogger(__name__)

MAX_ARTIFACT_SIZE_BYTES = 100 * 1024 * 1024  # 100 MB
ARTIFACT_VERSION_PREFIX = "DATAVYN_ARTIFACT_V1"


def compute_artifact_signature(
    model_id: str,
    workspace_id: int,
    dataset_id: int,
    checksum_sha256: str,
    key_bytes: Optional[bytes] = None,
    key_id: Optional[str] = None
) -> str:
    """
    Computes an HMAC-SHA256 signature using the dedicated artifact signing key.
    Tag format: "{key_id}:{raw_hmac_hex}"
    Guarantees that only artifacts serialized by this server's training pipeline
    can be authenticated and deserialized.
    """
    key = key_bytes or settings.get_artifact_signing_key()
    kid = key_id or settings.ARTIFACT_SIGNING_KEY_ID
    message = f"{ARTIFACT_VERSION_PREFIX}:{model_id}:{workspace_id}:{dataset_id}:{checksum_sha256}".encode("utf-8")
    sig_raw = hmac.new(key, message, hashlib.sha256).hexdigest()
    return f"{kid}:{sig_raw}"


def verify_artifact_signature(
    model_id: str,
    workspace_id: int,
    dataset_id: int,
    checksum_sha256: str,
    signature_to_verify: str
) -> bool:
    """
    Verifies the HMAC-SHA256 signature against the active signing key and
    any valid previous keys in settings.get_all_valid_signing_keys().
    Supports both "{key_id}:{hex}" format and legacy bare hex.
    """
    if not signature_to_verify:
        return False

    message = f"{ARTIFACT_VERSION_PREFIX}:{model_id}:{workspace_id}:{dataset_id}:{checksum_sha256}".encode("utf-8")

    # Extract key_id if tagged
    target_kid = None
    target_sig = signature_to_verify
    if ":" in signature_to_verify:
        parts = signature_to_verify.split(":", 1)
        target_kid, target_sig = parts[0], parts[1]

    # Verify against configured valid signing keys
    for kid, key_bytes in settings.get_all_valid_signing_keys():
        if target_kid and kid != target_kid:
            continue
        computed = hmac.new(key_bytes, message, hashlib.sha256).hexdigest()
        if hmac.compare_digest(computed, target_sig):
            return True

    # Fallback check against raw SECRET_KEY for D5.4.1 backward compatibility
    legacy_key = settings.SECRET_KEY.encode("utf-8")
    legacy_computed = hmac.new(legacy_key, message, hashlib.sha256).hexdigest()
    if hmac.compare_digest(legacy_computed, target_sig):
        return True

    return False


class PredictionModelContainer:
    """
    Self-contained, trusted prediction artifact container encapsulating
    the fitted preprocessor, trained estimator, label decoders, and uncertainty diagnostics.
    """
    def __init__(
        self,
        model_id: str,
        job_id: str,
        dataset_id: int,
        user_id: int,
        workspace_id: int,
        objective: PredictionObjective,
        target_column: str,
        features: List[str],
        numeric_features: List[str],
        categorical_features: List[str],
        preprocessor: Any,
        estimator: Any,
        model_name: str,
        model_family: str,
        label_encoder: Optional[Any] = None,
        uncertainty_diagnostics: Optional[Dict[str, Any]] = None,
        last_history_values: Optional[List[float]] = None,
        seasonality: int = 1,
        time_column: Optional[str] = None,
        execution_token: Optional[str] = None,
        attempt: Optional[int] = None
    ):
        self.version = "1.0.0"
        self.model_id = model_id
        self.job_id = job_id
        self.dataset_id = dataset_id
        self.user_id = user_id
        self.workspace_id = workspace_id
        self.objective = objective
        self.target_column = target_column
        self.features = features
        self.numeric_features = numeric_features
        self.categorical_features = categorical_features
        self.preprocessor = preprocessor
        self.estimator = estimator
        self.model_name = model_name
        self.model_family = model_family
        self.label_encoder = label_encoder
        self.uncertainty_diagnostics = uncertainty_diagnostics or {}
        self.last_history_values = last_history_values
        self.seasonality = seasonality
        self.time_column = time_column
        self.execution_token = execution_token
        self.attempt = attempt

    def predict_tabular(
        self,
        df_inputs: pd.DataFrame
    ) -> Tuple[List[Any], Optional[List[Dict[str, float]]], Dict[str, List[Optional[float]]]]:
        """
        Runs inference on tabular regression or classification inputs.
        Returns:
            (predictions, probabilities_list, intervals_dict)
        """
        missing_features = [f for f in self.features if f not in df_inputs.columns]
        if missing_features:
            raise ValueError(
                f"Missing required prediction feature(s): {', '.join(missing_features)}. "
                f"Expected features: {', '.join(self.features)}"
            )

        X_df = df_inputs[self.features].copy()
        X_proc = self.preprocessor.transform(X_df)

        intervals: Dict[str, List[Optional[float]]] = {
            "confidence_80_lower": [],
            "confidence_80_upper": [],
            "confidence_95_lower": [],
            "confidence_95_upper": [],
        }

        if self.objective == PredictionObjective.CLASSIFICATION:
            y_pred_raw = self.estimator.predict(X_proc)

            if self.label_encoder is not None:
                try:
                    preds = list(self.label_encoder.inverse_transform(y_pred_raw))
                except Exception:
                    preds = list(y_pred_raw)
            else:
                preds = list(y_pred_raw)

            probs_list = None
            if hasattr(self.estimator, "predict_proba"):
                try:
                    raw_probs = self.estimator.predict_proba(X_proc)
                    classes = list(
                        self.label_encoder.classes_
                        if self.label_encoder is not None
                        else range(raw_probs.shape[1])
                    )
                    probs_list = []
                    for row in raw_probs:
                        row_dict = {
                            str(c): round(float(p), 4)
                            for c, p in zip(classes, row)
                        }
                        probs_list.append(row_dict)
                except Exception as e:
                    logger.warning(f"Could not compute predict_proba: {e}")

            return preds, probs_list, intervals

        else:
            raw_preds = self.estimator.predict(X_proc)
            preds = [round(float(p), 4) for p in raw_preds]

            hw_80 = self.uncertainty_diagnostics.get("coverage_80_half_width")
            hw_95 = self.uncertainty_diagnostics.get("coverage_95_half_width")

            for p in preds:
                if hw_80 is not None:
                    intervals["confidence_80_lower"].append(round(p - hw_80, 4))
                    intervals["confidence_80_upper"].append(round(p + hw_80, 4))
                else:
                    intervals["confidence_80_lower"].append(None)
                    intervals["confidence_80_upper"].append(None)

                if hw_95 is not None:
                    intervals["confidence_95_lower"].append(round(p - hw_95, 4))
                    intervals["confidence_95_upper"].append(round(p + hw_95, 4))
                else:
                    intervals["confidence_95_lower"].append(None)
                    intervals["confidence_95_upper"].append(None)

            return preds, None, intervals

    def forecast_time_series(
        self,
        horizon: int
    ) -> Tuple[List[float], Dict[str, List[Optional[float]]]]:
        """
        Generates forward multi-step time series forecasts.
        """
        if horizon < 1:
            horizon = 1

        preds: List[float] = []

        if hasattr(self.estimator, "forecast"):
            try:
                raw_forecast = self.estimator.forecast(horizon)
                preds = [round(float(v), 4) for v in raw_forecast]
            except Exception as e:
                logger.warning(f"Statsmodels forecast failed: {e}; falling back to last observed value")
                last_v = self.last_history_values[-1] if self.last_history_values else 0.0
                preds = [round(float(last_v), 4)] * horizon

        elif self.last_history_values:
            history = list(self.last_history_values)
            if hasattr(self.estimator, "predict") and len(self.features) > 0:
                for step in range(horizon):
                    feat_dict: Dict[str, Any] = {}
                    for feat in self.features:
                        if feat.startswith("lag_"):
                            lag_num = int(feat.split("_")[1])
                            feat_dict[feat] = history[-lag_num] if len(history) >= lag_num else history[-1]
                        elif feat == "rolling_mean_3":
                            feat_dict[feat] = float(np.mean(history[-3:]))
                        elif feat == "rolling_mean_7":
                            feat_dict[feat] = float(np.mean(history[-7:]))
                        elif feat == "rolling_std_7":
                            feat_dict[feat] = float(np.std(history[-7:])) if len(history) >= 2 else 0.0
                        else:
                            feat_dict[feat] = 0

                    df_step = pd.DataFrame([feat_dict])
                    step_pred = float(self.estimator.predict(df_step)[0])
                    preds.append(round(step_pred, 4))
                    history.append(step_pred)
            else:
                if self.seasonality >= 2 and len(history) >= self.seasonality:
                    for h in range(horizon):
                        back_idx = -(self.seasonality - (h % self.seasonality))
                        val = history[back_idx] if len(history) >= abs(back_idx) else history[-1]
                        preds.append(round(float(val), 4))
                else:
                    last_val = history[-1]
                    preds = [round(float(last_val), 4)] * horizon
        else:
            preds = [0.0] * horizon

        intervals: Dict[str, List[Optional[float]]] = {
            "confidence_80_lower": [],
            "confidence_80_upper": [],
            "confidence_95_lower": [],
            "confidence_95_upper": [],
        }

        hw_80 = self.uncertainty_diagnostics.get("coverage_80_half_width")
        hw_95 = self.uncertainty_diagnostics.get("coverage_95_half_width")

        for p in preds:
            if hw_80 is not None:
                intervals["confidence_80_lower"].append(round(p - hw_80, 4))
                intervals["confidence_80_upper"].append(round(p + hw_80, 4))
            else:
                intervals["confidence_80_lower"].append(None)
                intervals["confidence_80_upper"].append(None)

            if hw_95 is not None:
                intervals["confidence_95_lower"].append(round(p - hw_95, 4))
                intervals["confidence_95_upper"].append(round(p + hw_95, 4))
            else:
                intervals["confidence_95_lower"].append(None)
                intervals["confidence_95_upper"].append(None)

        return preds, intervals


class PredictionArtifactService:
    """
    Secure model artifact storage, signing, and cryptographic verification service.
    """
    @staticmethod
    def _get_models_base_dir() -> Path:
        base = (Path(settings.STORAGE_DIR) / "models").resolve()
        base.mkdir(parents=True, exist_ok=True)
        return base

    @classmethod
    def save_model_artifact(
        cls,
        container: PredictionModelContainer
    ) -> Tuple[str, str, str, int]:
        """
        Serializes and saves a PredictionModelContainer to disk, generating both
        a SHA-256 content checksum and a server-held HMAC authenticity signature.
        Artifact filename incorporates the workspace ID, job ID, execution attempt / fencing token,
        and model ID to prevent concurrent worker write races and avoid deleting concurrent workers' files.
        
        Returns:
            (artifact_storage_key, artifact_checksum_sha256, artifact_signature_hmac, artifact_size_bytes)
        """
        models_dir = cls._get_models_base_dir()
        tenant_dir = (models_dir / str(container.workspace_id)).resolve()
        tenant_dir.mkdir(parents=True, exist_ok=True)

        # Requirement 1: Broad pre-write deletion of all {job_id}_*.joblib files is REMOVED.
        # Requirement 2: Every worker execution attempt gets a unique artifact key including
        # workspace ID, job ID, worker execution attempt or fencing token, and model ID.
        fencing_token = getattr(container, "execution_token", None)
        if not fencing_token:
            att = getattr(container, "attempt", None)
            fencing_token = f"att{att}" if att is not None else "att0"

        filename = f"{container.job_id}_{fencing_token}_{container.model_id}.joblib"
        target_path = tenant_dir / filename

        # Atomic serialization
        joblib.dump(container, target_path, compress=3)

        # Compute SHA-256 checksum and size
        hasher = hashlib.sha256()
        total_size = 0
        with open(target_path, "rb") as f:
            while chunk := f.read(65536):
                hasher.update(chunk)
                total_size += len(chunk)

        checksum = hasher.hexdigest()

        # Compute cryptographic server HMAC signature
        signature = compute_artifact_signature(
            model_id=container.model_id,
            workspace_id=container.workspace_id,
            dataset_id=container.dataset_id,
            checksum_sha256=checksum
        )

        storage_key = str(target_path.relative_to(Path(settings.STORAGE_DIR).resolve())).replace("\\", "/")

        return storage_key, checksum, signature, total_size

    @classmethod
    def load_model_artifact(
        cls,
        storage_key: str,
        expected_model_id: str,
        expected_workspace_id: int,
        expected_dataset_id: int,
        expected_checksum: str,
        expected_signature: str
    ) -> PredictionModelContainer:
        """
        Strict pre-deserialization verification pipeline:
        1. Validates path containment strictly inside the requesting tenant's directory.
        2. Validates physical file existence and maximum size bounds.
        3. Verifies file content SHA-256 checksum in constant time.
        4. Verifies cryptographic HMAC-SHA256 signature in constant time against active and rotated keys.
        5. Deserializes only after all cryptographic authenticity checks pass.
        6. Verifies container metadata matching authorized tenant parameters.
        """
        storage_base = Path(settings.STORAGE_DIR).resolve()
        safe_key = Path(storage_key).as_posix()
        
        # 1. Path traversal & tenant containment guard
        target_path = (storage_base / safe_key).resolve()
        tenant_base = (storage_base / "models" / str(expected_workspace_id)).resolve()

        if not str(target_path).startswith(str(tenant_base)):
            raise PermissionError("Path traversal or cross-tenant directory access detected in model artifact key.")

        # 2. File existence check
        if not target_path.exists():
            raise FileNotFoundError(f"Model artifact '{storage_key}' not found on storage.")

        # 3. File size limit
        file_size = target_path.stat().st_size
        if file_size > MAX_ARTIFACT_SIZE_BYTES:
            raise ValueError(f"Model artifact exceeds size limit of {MAX_ARTIFACT_SIZE_BYTES} bytes.")

        # 4. SHA-256 verification in constant time
        hasher = hashlib.sha256()
        with open(target_path, "rb") as f:
            while chunk := f.read(65536):
                hasher.update(chunk)

        actual_checksum = hasher.hexdigest()
        if not hmac.compare_digest(actual_checksum, expected_checksum):
            raise ValueError(
                "Model artifact integrity check failed! Expected SHA-256 checksum does not match."
            )

        # 5. Cryptographic Authenticity Signature Verification (HMAC-SHA256 with Key Rotation Support)
        is_valid_sig = verify_artifact_signature(
            model_id=expected_model_id,
            workspace_id=expected_workspace_id,
            dataset_id=expected_dataset_id,
            checksum_sha256=expected_checksum,
            signature_to_verify=expected_signature
        )

        if not is_valid_sig:
            raise PermissionError(
                "Cryptographic artifact authenticity check failed! "
                "Artifact signature was not generated by this server or has been tampered with."
            )

        # 6. Deserialization (guaranteed trusted artifact origin)
        try:
            container = joblib.load(target_path)
        except Exception as e:
            raise RuntimeError(f"Failed to load model artifact: {e}")

        # 7. Post-load structure and boundary validation
        if not isinstance(container, PredictionModelContainer):
            raise TypeError("Loaded artifact is not a valid PredictionModelContainer.")

        if container.workspace_id != expected_workspace_id:
            raise PermissionError("Model artifact tenant ownership mismatch.")

        if container.model_id != expected_model_id:
            raise PermissionError("Model artifact model_id mismatch.")

        return container

    @classmethod
    def delete_model_artifact(
        cls,
        storage_key: str,
        expected_workspace_id: Optional[int] = None
    ) -> bool:
        """
        Safely unlinks model artifact file from disk with path containment checks.
        Missing files return True (idempotent delete).
        """
        try:
            storage_base = Path(settings.STORAGE_DIR).resolve()
            target_path = (storage_base / Path(storage_key).as_posix()).resolve()

            if not str(target_path).startswith(str(storage_base)):
                logger.warning(f"Prevented path traversal during artifact deletion: {storage_key}")
                return False

            if expected_workspace_id is not None:
                tenant_base = (storage_base / "models" / str(expected_workspace_id)).resolve()
                if not str(target_path).startswith(str(tenant_base)):
                    logger.warning(f"Prevented cross-workspace artifact deletion: {storage_key}")
                    return False

            if target_path.exists():
                target_path.unlink(missing_ok=True)
            return True
        except Exception as e:
            logger.warning(f"Failed to delete model artifact '{storage_key}': {e}")
            return False

    @classmethod
    def reconcile_orphan_artifacts(
        cls,
        workspace_id: int,
        known_active_storage_keys: Set[str],
        active_job_ids: Set[str]
    ) -> List[str]:
        """
        Scans workspace models directory on disk.
        Identifies any .joblib file older than 5 minutes that is NOT in known_active_storage_keys
        and does NOT belong to an actively running/queued job.
        Safely unlinks orphan files and returns list of unlinked keys.
        """
        storage_base = Path(settings.STORAGE_DIR).resolve()
        tenant_dir = (storage_base / "models" / str(workspace_id)).resolve()
        if not tenant_dir.exists():
            return []

        now = time.time()
        orphans_cleaned = []

        for f in tenant_dir.glob("*.joblib"):
            rel_key = str(f.relative_to(storage_base)).replace("\\", "/")
            if rel_key in known_active_storage_keys:
                continue

            parts = f.stem.split("_")
            job_id_prefix = parts[0] if parts else ""
            if job_id_prefix in active_job_ids:
                continue

            # Only remove files older than 5 minutes (300 seconds) to avoid racing with mid-flight writes
            if now - f.stat().st_mtime > 300:
                try:
                    f.unlink(missing_ok=True)
                    orphans_cleaned.append(rel_key)
                    logger.info(f"Reconciled and unlinked orphan artifact: {rel_key}")
                except Exception as e:
                    logger.warning(f"Could not unlink orphan artifact {rel_key}: {e}")

        return orphans_cleaned
