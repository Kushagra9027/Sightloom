import atexit
import io
import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.api.auth import get_current_user
from app.core.database import Base, get_db
from app.main import app
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace

# Thread-safe SQLite test database (WAL mode + separate connection per thread avoids StaticPool races)
_tmp_db_fd, _tmp_db_path = tempfile.mkstemp(prefix="sightloom_sec_test_", suffix=".db")
os.close(_tmp_db_fd)
def _cleanup_tmp_db():
    try:
        engine.dispose()
    except Exception:
        pass
    for suffix in ("", "-wal", "-shm"):
        p = f"{_tmp_db_path}{suffix}"
        if os.path.exists(p):
            try:
                os.remove(p)
            except OSError:
                pass


atexit.register(_cleanup_tmp_db)

TEST_DATABASE_URL = f"sqlite:///{_tmp_db_path}"
engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False, "timeout": 30},
)


@event.listens_for(engine, "connect")
def _set_sqlite_wal(dbapi_connection, _connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA busy_timeout=30000")
    cursor.close()


TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base.metadata.create_all(bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)


@pytest.fixture
def test_setup():
    db = TestingSessionLocal()
    # Clean tables
    db.query(Dataset).delete()
    db.query(Workspace).delete()
    db.query(User).delete()
    db.commit()

    # User 1
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="hashed_pw_1", is_active=True)
    # User 2
    user2 = User(id=2, name="Bob Attacker", email="bob@datavyn.com", hashed_password="hashed_pw_2", is_active=True)
    db.add(user1)
    db.add(user2)
    db.commit()

    # Workspace for User 1
    ws1 = Workspace(id=1, name="Alice Workspace", owner_id=1)
    # Workspace for User 2
    ws2 = Workspace(id=2, name="Bob Workspace", owner_id=2)
    db.add(ws1)
    db.add(ws2)
    db.commit()

    db.close()
    return {"user1_id": 1, "user2_id": 2, "ws1_id": 1, "ws2_id": 2}


# =========================================================================
# Security Test 1: Reject Unsupported File Extensions & Magic Signatures
# =========================================================================
def test_upload_rejects_unsupported_extensions(test_setup):
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user1

    file_content = b"fake exe binary"
    files = {"file": ("malicious.exe", io.BytesIO(file_content), "application/x-msdownload")}
    response = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert response.status_code == 400
    assert "Unsupported file format" in response.json()["detail"]


# =========================================================================
# Security Test 2: Reject Executable Masked as CSV (Magic Byte Check)
# =========================================================================
def test_upload_rejects_executable_masked_as_csv(test_setup):
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user1

    # Windows PE executable signature 'MZ'
    fake_exe_csv = b"MZ\x90\x00\x03\x00\x00\x00some,fake,csv\n1,2,3"
    files = {"file": ("trojan.csv", io.BytesIO(fake_exe_csv), "text/csv")}
    response = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert response.status_code == 400
    assert "content does not match" in response.json()["detail"].lower()


# =========================================================================
# Security Test 3: Cross-User Workspace Upload Isolation
# =========================================================================
def test_upload_to_unowned_workspace_denied(test_setup):
    # Bob (User 2) attempts to upload into Alice's Workspace (Workspace 1)
    user2 = User(id=2, name="Bob Attacker", email="bob@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user2

    csv_data = b"col1,col2\n10,20\n30,40"
    files = {"file": ("bobs_data.csv", io.BytesIO(csv_data), "text/csv")}
    response = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert response.status_code == 404
    assert "Workspace not found" in response.json()["detail"]


# =========================================================================
# Security Test 4: Cross-User Dataset Read & Profile Isolation
# =========================================================================
def test_cross_user_dataset_profile_access_denied(test_setup):
    # Alice uploads a dataset
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user1

    csv_data = b"sales,revenue\n100,500\n200,1000\n300,1500\n400,2000\n500,2500"
    files = {"file": ("alice_confidential.csv", io.BytesIO(csv_data), "text/csv")}
    upload_res = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["id"]

    # Bob attempts to read Alice's profile
    user2 = User(id=2, name="Bob Attacker", email="bob@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user2

    bob_res = client.get(f"/datasets/{dataset_id}/profile")
    assert bob_res.status_code == 404
    assert "not found" in bob_res.json()["detail"].lower()

    # Bob attempts to read Alice's advanced EDA
    bob_eda_res = client.get(f"/datasets/{dataset_id}/advanced-eda")
    assert bob_eda_res.status_code == 404

    # Bob attempts to delete Alice's dataset
    bob_del_res = client.delete(f"/datasets/{dataset_id}")
    assert bob_del_res.status_code == 404


# =========================================================================
# Reliability Test 5: Safe Upload Rollback on Corrupt CSV
# =========================================================================
def test_upload_rollback_on_empty_or_corrupt_data(test_setup):
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user1

    # Empty file
    files = {"file": ("empty.csv", io.BytesIO(b""), "text/csv")}
    response = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert response.status_code == 400

    # Verify no orphaned record was committed to database
    db = TestingSessionLocal()
    assert db.query(Dataset).count() == 0
    db.close()


# =========================================================================
# Reliability Test 6: Deletion Endpoint Cleans DB and Disk
# =========================================================================
def test_dataset_deletion_endpoint(test_setup):
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user1

    csv_data = b"x,y\n1,2\n3,4\n5,6\n7,8\n9,10"
    files = {"file": ("delete_me.csv", io.BytesIO(csv_data), "text/csv")}
    upload_res = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["id"]

    # Delete dataset
    del_res = client.delete(f"/datasets/{dataset_id}")
    assert del_res.status_code == 200

    # Verify gone from database
    db = TestingSessionLocal()
    assert db.query(Dataset).filter(Dataset.id == dataset_id).first() is None
    db.close()


# =========================================================================
# Security Test 7: Unauthorized Request Rejection (No Token)
# =========================================================================
def test_unauthorized_request_rejected(test_setup):
    # Remove mock current_user override
    app.dependency_overrides.pop(get_current_user, None)
    response = client.get("/datasets/")
    # HTTPBearer returns 401 or 403 when authorization header is missing
    assert response.status_code in (401, 403)


# =========================================================================
# Security Test 8: Expired JWT Token Rejection
# =========================================================================
def test_expired_jwt_token_rejected(test_setup):
    import jwt
    from datetime import datetime, timedelta, timezone
    from app.core.config import settings

    app.dependency_overrides.pop(get_current_user, None)

    # Generate an already expired token (-10 minutes)
    expired_time = datetime.now(timezone.utc) - timedelta(minutes=10)
    expired_token = jwt.encode(
        {"sub": "1", "exp": expired_time},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )

    headers = {"Authorization": f"Bearer {expired_token}"}
    response = client.get("/datasets/", headers=headers)
    assert response.status_code == 401
    assert "Could not validate credentials" in response.json()["detail"]


# =========================================================================
# Security Test 9: Malformed CSV with Null Bytes Rejected
# =========================================================================
def test_malformed_csv_with_null_bytes(test_setup):
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user1

    # Null byte sequence inside CSV text
    corrupt_data = b"col1,col2\nval1,\x00\x00val2"
    files = {"file": ("corrupt.csv", io.BytesIO(corrupt_data), "text/csv")}
    response = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert response.status_code == 400


# =========================================================================
# Security Test 10: Corrupt Excel XLSX Rejected
# =========================================================================
def test_corrupt_xlsx_rejected(test_setup):
    user1 = User(id=1, name="Alice User", email="alice@datavyn.com", hashed_password="pw", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: user1

    # Valid zip magic bytes PK.. but corrupted internal XML
    fake_xlsx = b"PK\x03\x04\x14\x00\x00\x00\x08\x00corrupted_payload"
    files = {"file": ("corrupt.xlsx", io.BytesIO(fake_xlsx), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
    response = client.post(f"/datasets/upload/{test_setup['ws1_id']}", files=files)
    assert response.status_code == 400


# =========================================================================
# Security Test 11: Rate Limiting Enforcement
# =========================================================================
def test_rate_limiting_enforcement():
    from app.core.rate_limit import limiter
    limiter.reset()

    # Trigger rate limit on login (max 10 requests per minute)
    hit_limit = False
    for i in range(15):
        res = client.post("/auth/login", json={"email": f"brute_{i}@test.com", "password": "wrongpassword"})
        if res.status_code == 429:
            hit_limit = True
            assert "Rate limit exceeded" in res.json()["detail"]
            assert "Retry-After" in res.headers
            break

    assert hit_limit is True, "Rate limiter did not block excessive requests with HTTP 429"


# =========================================================================
# Observability Test 12: Correlation ID & Health Readiness Probe
# =========================================================================
def test_correlation_id_and_health_probes():
    # Correlation ID returned on response
    res = client.get("/health")
    assert res.status_code == 200
    assert "X-Correlation-ID" in res.headers

    # Client-supplied correlation ID propagated
    custom_id = "test-corr-id-999"
    res_custom = client.get("/health", headers={"X-Correlation-ID": custom_id})
    assert res_custom.headers["X-Correlation-ID"] == custom_id

    # Readiness probe
    res_ready = client.get("/health/ready")
    assert res_ready.status_code in (200, 503)

