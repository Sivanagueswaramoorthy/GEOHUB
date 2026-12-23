"""
Persistent GeoHub Security & Workflow Regression Suite (PDF Section 8).
MUST always be run against an isolated SQLite DB via DATABASE_URL.
"""

import io
import os
import sys
import tempfile

# Force isolated SQLite DB if caller did not explicitly set one
if not os.getenv("DATABASE_URL"):
    _tmp = os.path.join(tempfile.gettempdir(), "geohub_security_regression.db")
    if os.path.exists(_tmp):
        os.remove(_tmp)
    os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.replace(os.sep, '/')}"
os.environ.setdefault("SECRET_KEY", "isolated-regression-secret-key")
os.environ.setdefault("SUPERADMIN_INITIAL_PASSWORD", "RegressionSuperAdmin!2026")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import auth  # noqa: E402
import config  # noqa: E402
import models  # noqa: E402
from database import SessionLocal, engine  # noqa: E402
from init_db import init_database  # noqa: E402
from main import app  # noqa: E402


def _hdr(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def run_all() -> None:
    assert "tidb" not in str(engine.url).lower(), f"Refusing to run regression tests on TiDB: {engine.url}"
    auth.login_rate_limiter.clear_all()
    auth.otp_rate_limiter.clear_all()
    init_database()
    client = TestClient(app)

    # Seed distinct test personas
    db = SessionLocal()
    sa_pwd = os.environ["SUPERADMIN_INITIAL_PASSWORD"]
    users_seed = [
        ("u_reg_fac", "24FAC01", "Faculty Reg", "facreg@college.edu", "faculty", "FacPass!1234", False),
        ("u_reg_coord", "24CRD01", "Coord Reg", "coordreg@college.edu", "coordinator", "CoordPass!1234", False),
        ("u_reg_mgmt", "24MGM01", "Mgmt Reg", "mgmtreg@college.edu", "management", "MgmtPass!1234", False),
        ("u_reg_tres", "24TRS01", "Tres Reg", "tresreg@college.edu", "treasurer", "TresPass!1234", False),
        ("u_reg_promo", "24PRM01", "Promo Reg", "promoreg@college.edu", "promotion", "PromoPass!1234", False),
        ("u_reg_stu", "24STU01", "Student Reg", "stureg@college.edu", "student", "StuPass!1234", True),
        ("u_reg_scan", "24SCN01", "Scanner Reg", "scanreg@college.edu", "student", "ScanPass!1234", True),
    ]
    for uid, roll, name, email, role, pwd, is_vol in users_seed:
        if not db.query(models.User).filter(models.User.id == uid).first():
            db.add(models.User(
                id=uid, roll_no=roll, name=name, email=email,
                hashed_password=auth.get_password_hash(pwd),
                role=role, status="active", is_volunteer=is_vol,
            ))
    db.commit()
    db.close()

    def login(roll: str, pwd: str) -> str:
        r = client.post("/api/auth/login", json={"roll_no": roll, "password": pwd})
        assert r.status_code == 200, f"Login failed for {roll}: {r.status_code} {r.text}"
        return r.json()["access_token"]

    sa_h = _hdr(login("SA01", sa_pwd))
    fac_h = _hdr(login("24FAC01", "FacPass!1234"))
    coord_h = _hdr(login("24CRD01", "CoordPass!1234"))
    mgmt_h = _hdr(login("24MGM01", "MgmtPass!1234"))
    tres_h = _hdr(login("24TRS01", "TresPass!1234"))
    promo_h = _hdr(login("24PRM01", "PromoPass!1234"))
    stu_h = _hdr(login("24STU01", "StuPass!1234"))
    scan_h = _hdr(login("24SCN01", "ScanPass!1234"))

    # 1. Master passwords rejected
    for pwd in ["geohub", "GeoHub2026!", "admin123", "SecretPass2026!"]:
        assert client.post("/api/auth/login", json={"roll_no": "24STU01", "password": pwd}).status_code == 400
    print("PASS 1: Master passwords rejected")

    # 2. demo-token rejected
    assert client.get("/api/auth/me", headers=_hdr("demo-token")).status_code == 401
    print("PASS 2: demo-token returns 401")

    # 3. SA01 self-heal disabled at login
    db = SessionLocal()
    sa = db.query(models.User).filter(models.User.roll_no == "SA01").first()
    db.delete(sa)
    db.commit()
    r_missing = client.post("/api/auth/login", json={"roll_no": "SA101", "password": sa_pwd})
    assert r_missing.status_code == 400, f"SA101 self-heal still active: {r_missing.status_code}"
    # Re-seed SA01 cleanly for rest of suite
    init_database()
    sa_h = _hdr(login("SA01", sa_pwd))
    db.close()
    print("PASS 3: SA01/SA101 auto-provisioning at login removed")

    # 4. Unauth admin purge & user list -> 401; student purge -> 403
    assert client.post("/api/admin/purge-data").status_code == 401
    assert client.post("/api/admin/purge-data", headers=stu_h).status_code == 403
    assert client.get("/api/users").status_code == 401
    assert client.get("/api/auth/users").status_code == 401
    users_payload = client.get("/api/users", headers=stu_h).json()
    assert all("hashed_password" not in u for u in users_payload)
    print("PASS 4: Admin purge (401/403) and sanitized user list (401/no hashes)")

    # 5. Module pause works server-side (403) and /me/modules reflects false
    assert client.post("/api/admin/modules", headers=sa_h, json={"events": False}).status_code == 200
    assert client.get("/api/me/modules", headers=stu_h).json()["events"] is False
    db = SessionLocal()
    stu_obj = db.query(models.User).filter(models.User.id == "u_reg_stu").first()
    try:
        auth.require_module("events")(current_user=stu_obj, db=db)
        raise AssertionError("require_module did not raise 403!")
    except HTTPException as exc:
        assert exc.status_code == 403
    finally:
        db.close()
    assert client.post("/api/admin/modules", headers=sa_h, json={"events": True}).status_code == 200
    print("PASS 5: Module pause returns false in /me/modules and 403 in require_module()")

    # 6. Event lifecycle: submitted -> draft (reason required), done merged to completed, PUT bypass blocked
    ev = client.post("/api/events", headers=coord_h, json={
        "title": "External Geo Summit", "type": "Workshop", "event_scope": "external",
        "date_time": "2026-12-30T10:00:00", "venue": "Main Hall", "status": "draft",
    })
    assert ev.status_code == 200, ev.text
    ev_id = ev.json()["id"]
    assert ev.json()["event_scope"] == "external"
    # Unauth GET hides drafts
    assert all(e["id"] != ev_id for e in client.get("/api/events").json())
    # PUT bypass rejected
    assert client.put(f"/api/events/{ev_id}", headers=coord_h, json={"status": "approved"}).status_code == 400
    # Submit
    assert client.patch(f"/api/events/{ev_id}/status?status_in=submitted", headers=coord_h).status_code == 200
    # Return to draft without reason -> 400; with reason -> 200
    assert client.patch(f"/api/events/{ev_id}/status?status_in=draft", headers=fac_h).status_code == 400
    assert client.patch(f"/api/events/{ev_id}/status?status_in=draft&reason=Add+venue+map", headers=fac_h).status_code == 200
    # Re-submit -> approve -> live -> done (auto-normalized to completed)
    assert client.patch(f"/api/events/{ev_id}/status?status_in=submitted", headers=coord_h).status_code == 200
    assert client.patch(f"/api/events/{ev_id}/status?status_in=approved", headers=fac_h).status_code == 200
    assert client.patch(f"/api/events/{ev_id}/status?status_in=live", headers=coord_h).status_code == 200
    done_res = client.patch(f"/api/events/{ev_id}/status?status_in=done", headers=coord_h)
    assert done_res.status_code == 200 and done_res.json()["status"] == "completed"
    print("PASS 6: Event lifecycle (draft return with reason, PUT bypass blocked, done->completed)")

    # 7. QR primary flow: unassigned scanner 403, double-scan rejected, external entry -> exit
    assert client.post(f"/api/events/{ev_id}/register", headers=stu_h).status_code == 200
    assert client.post(f"/api/events/{ev_id}/scanners", headers=coord_h, json={"scanner_user_ids": ["u_reg_scan"]}).status_code == 200

    entry_qr = client.post("/api/qr/generate", headers=stu_h, json={"event_id": ev_id, "phase": "entry"})
    assert entry_qr.status_code == 200, entry_qr.text
    entry_tok = entry_qr.json()["token"]
    # Unassigned scanner rejected (403)
    assert client.post("/api/qr/verify", headers=stu_h, json={"event_id": ev_id, "token": entry_tok, "phase": "entry"}).status_code == 403
    # Exit before entry rejected (400)
    exit_qr_early = client.post("/api/qr/generate", headers=stu_h, json={"event_id": ev_id, "phase": "exit"}).json()["token"]
    assert client.post("/api/qr/verify", headers=scan_h, json={"event_id": ev_id, "token": exit_qr_early, "phase": "exit"}).status_code == 400
    # Valid entry -> 200; replay -> 400
    assert client.post("/api/qr/verify", headers=scan_h, json={"event_id": ev_id, "token": entry_tok, "phase": "entry"}).status_code == 200
    assert client.post("/api/qr/verify", headers=scan_h, json={"event_id": ev_id, "token": entry_tok, "phase": "entry"}).status_code == 400
    # Valid exit -> 200
    exit_qr = client.post("/api/qr/generate", headers=stu_h, json={"event_id": ev_id, "phase": "exit"}).json()["token"]
    exit_res = client.post("/api/qr/verify", headers=scan_h, json={"event_id": ev_id, "token": exit_qr, "phase": "exit"})
    assert exit_res.status_code == 200 and exit_res.json()["phase"] == "exit"
    print("PASS 7: QR-primary attendance (unassigned 403, double-scan 400, external entry->exit)")

    # 8. Budget pipeline: Treasurer check required, SuperAdmin explicitly blocked from approving
    b_sub = client.post("/api/finance/budget-requests", headers=tres_h, json={
        "event_id": ev_id, "team_name": "Management", "requested_amount": 5000, "reason": "Stage"
    })
    assert b_sub.status_code == 200, b_sub.text
    b_id = b_sub.json()["id"]
    # Approve before check -> 400
    assert client.post(f"/api/finance/budget-requests/{b_id}/approve", headers=coord_h).status_code == 400
    # SuperAdmin and Faculty blocked -> 403 (President/Coordinator gives final budget approval)
    assert client.post(f"/api/finance/budget-requests/{b_id}/approve", headers=sa_h).status_code == 403
    assert client.post(f"/api/finance/budget-requests/{b_id}/approve", headers=fac_h).status_code == 403
    # Treasurer check -> Coordinator approve
    assert client.post(f"/api/finance/budget-requests/{b_id}/check", headers=tres_h).status_code == 200
    assert client.post(f"/api/finance/budget-requests/{b_id}/approve", headers=fac_h).status_code == 403
    assert client.post(f"/api/finance/budget-requests/{b_id}/approve", headers=coord_h).status_code == 200
    print("PASS 8: Budget check->approve workflow; SuperAdmin & Faculty blocked from final approval")

    # 9. Poster approval pipeline: Management lead approves, SuperAdmin blocked, publish gated
    p_res = client.post("/api/posts", headers=promo_h, json={"title": "Event Poster", "content": "Join us"})
    assert p_res.status_code == 200, p_res.text
    p_id = p_res.json()["id"]
    assert client.put(f"/api/posts/{p_id}", headers=promo_h, json={"status": "published"}).status_code == 400
    assert client.post(f"/api/posts/{p_id}/submit", headers=promo_h).status_code == 200
    assert client.post(f"/api/posts/{p_id}/approve", headers=sa_h).status_code == 403
    assert client.post(f"/api/posts/{p_id}/approve", headers=mgmt_h).status_code == 200
    assert client.put(f"/api/posts/{p_id}", headers=promo_h, json={"status": "published"}).status_code == 200
    print("PASS 9: Poster submit->Management approve->publish workflow & SuperAdmin blocked")

    # 10. Pending registration -> volunteer default -> approve -> role change revokes old JWT
    reg = client.post("/api/auth/register", json={"name": "New Vol", "email": "newvol@college.edu", "password": "VolPass!1234"})
    assert reg.status_code == 200
    new_uid = reg.json()["user"]["id"]
    old_tok = reg.json()["access_token"]
    assert reg.json()["user"]["status"] == "pending" and reg.json()["user"]["is_volunteer"] is True
    assert client.post(f"/api/auth/users/{new_uid}/approve", headers=fac_h).status_code == 200
    assert client.post("/api/auth/set-role", headers=fac_h, json={"user_id": new_uid, "role": "promotion", "team": "Promotion"}).status_code == 200
    assert client.get("/api/auth/me", headers=_hdr(old_tok)).status_code == 401
    print("PASS 10: Registration pending+volunteer default, approve, and role-change revokes old JWT")

    # 11. Upload type validation rejects executable files
    bad_up = client.post(
        "/api/gallery/upload", headers=fac_h,
        data={"event_id": ev_id, "category": "photos"},
        files={"file": ("malware.exe", io.BytesIO(b"MZ"), "application/octet-stream")},
    )
    assert bad_up.status_code == 400
    print("PASS 11: Gallery upload rejects disallowed file extensions & MIME types")

    # 12. Login rate limiter returns 429 on 6th attempt
    auth.login_rate_limiter.clear_all()
    for _ in range(5):
        assert client.post("/api/auth/login", json={"roll_no": "24STU01", "password": "WrongPassword!"}).status_code == 400
    assert client.post("/api/auth/login", json={"roll_no": "24STU01", "password": "WrongPassword!"}).status_code == 429
    print("PASS 12: Login rate limiting enforces 429 after 5 failed attempts")

    # 13. CORS blocks untrusted origins & production SECRET_KEY fails fast
    cors = client.options("/api/auth/login", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert cors.headers.get("access-control-allow-origin") not in ("*", "https://evil.example")
    orig_key = os.environ.pop("SECRET_KEY", None)
    os.environ["RENDER"] = "1"
    try:
        config._resolve_secret_key()
        raise AssertionError("Expected RuntimeError when SECRET_KEY unset on Render")
    except RuntimeError:
        pass
    finally:
        os.environ.pop("RENDER", None)
        if orig_key:
            os.environ["SECRET_KEY"] = orig_key
    print("PASS 13: CORS allowlist & production SECRET_KEY fail-fast verified")

    print("\nALL 13 SECURITY & WORKFLOW REGRESSION SUITES PASSED!")


if __name__ == "__main__":
    run_all()
