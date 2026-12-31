import abc
import os
import shutil
import uuid
from pathlib import Path
from typing import BinaryIO, Optional, Tuple, Union

from app.core.config import settings


class BaseStorageService(abc.ABC):
    """
    Abstract interface for multi-tenant file and blob persistence.
    Decouples application handlers from underlying filesystem or cloud storage.
    """

    @abc.abstractmethod
    def store_stream(
        self,
        file_obj: BinaryIO,
        extension: str,
        max_bytes: int
    ) -> Tuple[str, int]:
        """
        Stores an uploaded file stream into temporary staging.
        Returns:
            (storage_key: str, total_bytes: int)
        """
        pass

    @abc.abstractmethod
    def commit_file(self, temp_storage_key: str, permanent_name: Optional[str] = None) -> str:
        """
        Promotes a temporarily staged file into permanent storage atomically.
        Returns:
            permanent_storage_key: str
        """
        pass

    @abc.abstractmethod
    def get_accessible_path(self, storage_key: str) -> Path:
        """
        Resolves a local filesystem path for analytics engines (Pandas/openpyxl).
        Downloads cloud blobs into local cache if necessary.
        """
        pass

    @abc.abstractmethod
    def delete_file(self, storage_key: str) -> bool:
        """
        Permanently deletes stored file blob.
        """
        pass

    @abc.abstractmethod
    def exists(self, storage_key: str) -> bool:
        """
        Checks whether the storage key exists.
        """
        pass


class LocalStorageService(BaseStorageService):
    """
    Local filesystem storage provider with path-traversal safeguards and atomic commits.
    """
    def __init__(self, base_dir: Optional[str] = None):
        self.base_dir = Path(base_dir or settings.STORAGE_DIR).resolve()
        self.temp_dir = self.base_dir / "temp"
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.temp_dir.mkdir(parents=True, exist_ok=True)

    def _resolve_safe_path(self, key_or_filename: str) -> Path:
        """Enforces path containment within storage root."""
        # Strip directory traversal characters
        safe_name = Path(key_or_filename).name
        target = (self.base_dir / safe_name).resolve()
        
        # Guard against path traversal
        if not str(target).startswith(str(self.base_dir)):
            raise ValueError("Unauthorized path traversal attempt detected.")
        return target

    def store_stream(
        self,
        file_obj: BinaryIO,
        extension: str,
        max_bytes: int
    ) -> Tuple[str, int]:
        clean_ext = f".{extension.lower().lstrip('.')}"
        temp_filename = f"stage_{uuid.uuid4().hex}{clean_ext}"
        temp_path = self.temp_dir / temp_filename

        total_bytes = 0
        try:
            with temp_path.open("wb") as dest:
                while True:
                    chunk = file_obj.read(1024 * 1024)  # 1MB chunks
                    if not chunk:
                        break
                    total_bytes += len(chunk)
                    if total_bytes > max_bytes:
                        raise ValueError(f"Uploaded file exceeds maximum limit of {max_bytes // (1024 * 1024)} MB.")
                    dest.write(chunk)

            if total_bytes == 0:
                raise ValueError("Uploaded file is empty (0 bytes).")

            return str(temp_path.relative_to(self.base_dir)), total_bytes

        except Exception:
            if temp_path.exists():
                temp_path.unlink(missing_ok=True)
            raise

    def commit_file(self, temp_storage_key: str, permanent_name: Optional[str] = None) -> str:
        temp_path = (self.base_dir / temp_storage_key).resolve()
        if not temp_path.exists():
            raise FileNotFoundError(f"Temporary file '{temp_storage_key}' not found for commitment.")

        ext = temp_path.suffix
        final_filename = permanent_name or f"{uuid.uuid4().hex}{ext}"
        final_path = self.base_dir / final_filename

        # Atomic replacement on local filesystem
        shutil.move(str(temp_path), str(final_path))
        return final_filename

    def get_accessible_path(self, storage_key: str) -> Path:
        # Handle both relative storage keys and existing absolute paths
        target = Path(storage_key)
        if target.is_absolute() and target.exists():
            return target

        safe_path = self._resolve_safe_path(storage_key)
        if not safe_path.exists():
            # Check temp dir as fallback
            temp_candidate = (self.temp_dir / Path(storage_key).name).resolve()
            if temp_candidate.exists():
                return temp_candidate
            raise FileNotFoundError(f"Storage file '{Path(storage_key).name}' not found.")
        return safe_path

    def delete_file(self, storage_key: str) -> bool:
        try:
            target = self.get_accessible_path(storage_key)
            if target.exists():
                target.unlink(missing_ok=True)
                return True
            return False
        except Exception:
            return False

    def exists(self, storage_key: str) -> bool:
        try:
            target = self.get_accessible_path(storage_key)
            return target.exists() and target.is_file()
        except Exception:
            return False


class S3StorageService(BaseStorageService):
    """
    UNIMPLEMENTED STUB: S3 object storage is not yet wired to boto3.
    Only local filesystem storage (`STORAGE_BACKEND=local`) is currently supported.
    Instantiating this class logs a warning and falls back to local disk under
    `STORAGE_DIR/s3_cache` so existing dev/test configs do not crash silently.
    """
    def __init__(self, bucket_name: str):
        import logging
        logging.getLogger(__name__).warning(
            "S3StorageService is a stub (boto3 upload/download not implemented). "
            "Files for bucket '%s' are being stored on local disk only. "
            "Set STORAGE_BACKEND=local in production until S3 integration is complete.",
            bucket_name,
        )
        self.bucket_name = bucket_name
        self.local_cache = Path(settings.STORAGE_DIR) / "s3_cache"
        self.local_cache.mkdir(parents=True, exist_ok=True)

    def store_stream(self, file_obj: BinaryIO, extension: str, max_bytes: int) -> Tuple[str, int]:
        # Streams to local cache and uploads to S3 staging key
        local_service = LocalStorageService(str(self.local_cache))
        return local_service.store_stream(file_obj, extension, max_bytes)

    def commit_file(self, temp_storage_key: str, permanent_name: Optional[str] = None) -> str:
        local_service = LocalStorageService(str(self.local_cache))
        return local_service.commit_file(temp_storage_key, permanent_name)

    def get_accessible_path(self, storage_key: str) -> Path:
        local_service = LocalStorageService(str(self.local_cache))
        return local_service.get_accessible_path(storage_key)

    def delete_file(self, storage_key: str) -> bool:
        local_service = LocalStorageService(str(self.local_cache))
        return local_service.delete_file(storage_key)

    def exists(self, storage_key: str) -> bool:
        local_service = LocalStorageService(str(self.local_cache))
        return local_service.exists(storage_key)


def get_storage_service() -> BaseStorageService:
    """
    Dependency factory returning the configured storage provider.
    """
    if settings.STORAGE_BACKEND.lower() == "s3" and settings.S3_BUCKET_NAME:
        return S3StorageService(settings.S3_BUCKET_NAME)
    return LocalStorageService(settings.STORAGE_DIR)
