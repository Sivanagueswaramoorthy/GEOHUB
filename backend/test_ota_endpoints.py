import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("SUPERADMIN_INITIAL_PASSWORD", "OtaTestSuperAdmin!2026")
from fastapi.testclient import TestClient
from main import app
from init_db import init_database

init_database()
client = TestClient(app)


def _get_superadmin_headers():
    res = client.post("/api/auth/login", json={"roll_no": "SA01", "password": os.environ["SUPERADMIN_INITIAL_PASSWORD"]})
    assert res.status_code == 200, f"SuperAdmin login failed: {res.text}"
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_ota_version():
    res = client.get("/api/app/version")
    assert res.status_code == 200, f"Expected 200, got {res.status_code}"
    data = res.json()
    assert "version" in data
    assert "download_url" in data
    print("✓ GET /api/app/version passed:", data["version"])


def test_device_telemetry_and_audit():
    # 1. Register Device (public telemetry endpoint)
    reg_res = client.post("/api/app/device-register", json={
        "device_id": "test_device_phone_001",
        "user_id": "21GEO001",
        "device_name": "Google Pixel 8",
        "os_version": "Android 14",
        "app_version": "1.5.0",
    })
    assert reg_res.status_code == 200, f"Expected 200, got {reg_res.status_code}"
    print("✓ POST /api/app/device-register passed")

    # 2. Unauthenticated GET /api/app/devices must be rejected
    unauth_res = client.get("/api/app/devices")
    assert unauth_res.status_code == 401, f"Expected 401, got {unauth_res.status_code}"

    # 3. Authenticated SuperAdmin GET /api/app/devices succeeds
    dev_res = client.get("/api/app/devices", headers=_get_superadmin_headers())
    assert dev_res.status_code == 200, f"Expected 200, got {dev_res.status_code}"
    audit_data = dev_res.json()
    assert "total_devices" in audit_data
    assert "adoption_percentage" in audit_data
    assert audit_data["total_devices"] >= 1
    print("✓ GET /api/app/devices passed (401 unauth, 200 super_admin). Total devices:", audit_data["total_devices"])


def test_broadcast_update():
    # Unauthenticated broadcast must be rejected
    unauth_b = client.post("/api/app/broadcast-update", json={
        "version": "1.5.0",
        "message": "Unauthorized broadcast"
    })
    assert unauth_b.status_code == 401, f"Expected 401, got {unauth_b.status_code}"

    # Authenticated SuperAdmin broadcast succeeds
    b_res = client.post(
        "/api/app/broadcast-update",
        headers=_get_superadmin_headers(),
        json={"version": "1.5.0", "message": "Test broadcast notification alert"},
    )
    assert b_res.status_code == 200, f"Expected 200, got {b_res.status_code}"
    res_data = b_res.json()
    assert res_data["status"] == "success"
    print("✓ POST /api/app/broadcast-update passed (401 unauth, 200 super_admin)")

if __name__ == "__main__":
    test_ota_version()
    test_device_telemetry_and_audit()
    test_broadcast_update()
    print("\nAll OTA backend endpoints passed with flying colors!")

