import unittest
from datetime import datetime
from fastapi.testclient import TestClient
from main import app
from database import SessionLocal
import models
import auth


class TestOtpRegistrationGate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client_ctx = TestClient(app)
        cls.client = cls.client_ctx.__enter__()

        db = SessionLocal()
        try:
            cls.staff_id = "u_otp_staff_test"
            cls.reg_student_id = "u_otp_reg_test"
            cls.unreg_student_id = "u_otp_unreg_test"
            cls.event_id = "evt_otp_gate_test"

            def ensure_user(uid: str, roll: str, email: str, name: str, role: str):
                existing = db.query(models.User).filter(models.User.id == uid).first()
                if not existing:
                    db.add(
                        models.User(
                            id=uid,
                            roll_no=roll,
                            name=name,
                            email=email,
                            hashed_password=auth.get_password_hash("TestPass123!"),
                            role=role,
                            status="active",
                        )
                    )

            ensure_user(cls.staff_id, "FAC_OTP1", "staff_otp@college.edu", "Staff OTP Host", "coordinator")
            ensure_user(cls.reg_student_id, "24GEO_R1", "reg_otp@college.edu", "Registered Student", "student")
            ensure_user(cls.unreg_student_id, "24GEO_U1", "unreg_otp@college.edu", "Unregistered Student", "student")

            ev = db.query(models.Event).filter(models.Event.id == cls.event_id).first()
            if not ev:
                db.add(
                    models.Event(
                        id=cls.event_id,
                        title="Smart Drone Field Gate Event",
                        type="Technical",
                        date_time=datetime.utcnow(),
                        venue="Main Quadrangle",
                        description="Test event for OTP registration gating",
                        status="live",
                        created_by=cls.staff_id,
                    )
                )
            db.commit()

            # Register ONLY reg_student_id for cls.event_id
            reg_id = f"{cls.event_id}_{cls.reg_student_id}"
            if not db.query(models.EventRegistration).filter(models.EventRegistration.id == reg_id).first():
                db.add(
                    models.EventRegistration(
                        id=reg_id,
                        event_id=cls.event_id,
                        user_id=cls.reg_student_id,
                        user_name="Registered Student",
                        user_email="reg_otp@college.edu",
                    )
                )
            # Clean any leftover attendance/unreg registration
            unreg_id = f"{cls.event_id}_{cls.unreg_student_id}"
            db.query(models.EventRegistration).filter(models.EventRegistration.id == unreg_id).delete()
            db.query(models.Attendance).filter(models.Attendance.event_id == cls.event_id).delete()
            db.commit()

            cls.staff_token = auth.create_access_token({"sub": cls.staff_id, "role": "coordinator", "token_version": 0})
            cls.reg_token = auth.create_access_token({"sub": cls.reg_student_id, "role": "student", "token_version": 0})
            cls.unreg_token = auth.create_access_token({"sub": cls.unreg_student_id, "role": "student", "token_version": 0})
        finally:
            db.close()

    @classmethod
    def tearDownClass(cls):
        db = SessionLocal()
        try:
            db.query(models.Attendance).filter(models.Attendance.event_id == cls.event_id).delete()
            db.query(models.EventRegistration).filter(models.EventRegistration.event_id == cls.event_id).delete()
            db.query(models.Event).filter(models.Event.id == cls.event_id).delete()
            db.query(models.User).filter(
                models.User.id.in_([cls.staff_id, cls.reg_student_id, cls.unreg_student_id])
            ).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()
        cls.client_ctx.__exit__(None, None, None)

    def test_01_public_event_includes_registered_ids_without_leaking_otp(self):
        staff_hdr = {"Authorization": f"Bearer {self.staff_token}"}
        gen_resp = self.client.post(
            f"/api/events/{self.event_id}/otp",
            json={"otp": "741852", "phase": "entry", "ttl_seconds": 60},
            headers=staff_hdr,
        )
        self.assertEqual(gen_resp.status_code, 200, gen_resp.text)
        self.assertEqual(gen_resp.json()["entry_otp"], "741852")

        ev_resp = self.client.get(f"/api/events/{self.event_id}")
        self.assertEqual(ev_resp.status_code, 200, ev_resp.text)
        payload = ev_resp.json()
        self.assertIn(self.reg_student_id, payload["registered_user_ids"])
        self.assertNotIn(self.unreg_student_id, payload["registered_user_ids"])
        self.assertNotIn("entry_otp", payload)

    def test_02_unregistered_student_rejected_and_not_marked_present(self):
        staff_hdr = {"Authorization": f"Bearer {self.staff_token}"}
        self.client.post(
            f"/api/events/{self.event_id}/otp",
            json={"otp": "741852", "phase": "entry", "ttl_seconds": 60},
            headers=staff_hdr,
        )

        unreg_hdr = {"Authorization": f"Bearer {self.unreg_token}"}
        resp = self.client.post(
            "/api/events/check-in-otp",
            json={"otp": "741852"},
            headers=unreg_hdr,
        )
        self.assertEqual(resp.status_code, 403, resp.text)
        self.assertIn("not registered", resp.json()["detail"].lower())

        db = SessionLocal()
        try:
            att = db.query(models.Attendance).filter(
                models.Attendance.event_id == self.event_id,
                models.Attendance.user_id == self.unreg_student_id,
            ).first()
            self.assertIsNone(att)
        finally:
            db.close()

    def test_03_registered_student_checked_in_present_and_duplicate_blocked(self):
        staff_hdr = {"Authorization": f"Bearer {self.staff_token}"}
        self.client.post(
            f"/api/events/{self.event_id}/otp",
            json={"otp": "852963", "phase": "entry", "ttl_seconds": 60},
            headers=staff_hdr,
        )

        reg_hdr = {"Authorization": f"Bearer {self.reg_token}"}
        ok_resp = self.client.post(
            "/api/events/check-in-otp",
            json={"otp": "852963"},
            headers=reg_hdr,
        )
        self.assertEqual(ok_resp.status_code, 200, ok_resp.text)
        data = ok_resp.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["event_id"], self.event_id)
        self.assertEqual(data["status"], "Completed")

        # Grace window check: rotate OTP to 111333, verify invalid/wrong code fails
        self.client.post(
            f"/api/events/{self.event_id}/otp",
            json={"otp": "111333", "phase": "entry", "ttl_seconds": 60},
            headers=staff_hdr,
        )
        bad_resp = self.client.post(
            "/api/events/check-in-otp",
            json={"otp": "000999"},
            headers=reg_hdr,
        )
        self.assertEqual(bad_resp.status_code, 400, bad_resp.text)

        # Duplicate check-in for already-marked registered student blocked
        dup_resp = self.client.post(
            f"/api/events/{self.event_id}/check-in-otp",
            json={"otp": "111333"},
            headers=reg_hdr,
        )
        self.assertEqual(dup_resp.status_code, 400, dup_resp.text)
        self.assertIn("already marked", dup_resp.json()["detail"].lower())


if __name__ == "__main__":
    unittest.main()
