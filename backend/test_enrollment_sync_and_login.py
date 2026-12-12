import unittest
from fastapi.testclient import TestClient
from main import app
from database import SessionLocal
import models
import auth


class TestEnrollmentSyncAndLogin(unittest.TestCase):
    CREATED_ROLLS = ["24GEO881", "24GEO882", "24GEO883", "FAC_SYNC_1", "FAC_SYNC_2"]
    FIXTURE_IDS = ["u_sync_faculty", "u_sync_super", "u_sync_student"]

    @classmethod
    def setUpClass(cls):
        cls.client_ctx = TestClient(app)
        cls.client = cls.client_ctx.__enter__()
        cls._cleanup_rows()

        db = SessionLocal()
        try:
            def seed_user(uid: str, roll: str, email: str, name: str, role: str, pwd: str):
                db.add(
                    models.User(
                        id=uid,
                        roll_no=roll,
                        name=name,
                        email=email,
                        hashed_password=auth.get_password_hash(pwd),
                        role=role,
                        status="active",
                    )
                )

            seed_user("u_sync_faculty", "FAC_SYNC_HOST", "fac_sync_host@geohub.edu", "Host Faculty", "faculty", "HostPass123!")
            seed_user("u_sync_super", "SA_SYNC_HOST", "sa_sync_host@geohub.edu", "Host SuperAdmin", "super_admin", "SuperPass123!")
            seed_user("u_sync_student", "24GEO_SYNC_S", "stu_sync@geohub.edu", "Host Student", "student", "StuPass123!")
            db.commit()
        finally:
            db.close()

        cls.faculty_token = cls._login("FAC_SYNC_HOST", "HostPass123!")["access_token"]
        cls.super_token = cls._login("SA_SYNC_HOST", "SuperPass123!")["access_token"]
        cls.student_token = cls._login("24GEO_SYNC_S", "StuPass123!")["access_token"]

    @classmethod
    def _cleanup_rows(cls):
        db = SessionLocal()
        try:
            rolls = cls.CREATED_ROLLS + ["FAC_SYNC_HOST", "SA_SYNC_HOST", "24GEO_SYNC_S"]
            db.query(models.User).filter(models.User.roll_no.in_(rolls)).delete(synchronize_session=False)
            db.query(models.User).filter(models.User.id.in_(cls.FIXTURE_IDS)).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()

    @classmethod
    def tearDownClass(cls):
        cls._cleanup_rows()
        cls.client_ctx.__exit__(None, None, None)

    @classmethod
    def _login(cls, roll_no: str, password: str, client=None):
        c = client or cls.client
        resp = c.post("/api/auth/login", json={"roll_no": roll_no, "password": password})
        if resp.status_code != 200:
            raise AssertionError(f"Expected 200 login for {roll_no}, got {resp.status_code}: {resp.text}")
        return resp.json()

    def test_01_faculty_enrolls_student_and_cross_device_login_works(self):
        resp = self.client.post(
            "/api/auth/users",
            headers={"Authorization": f"Bearer {self.faculty_token}"},
            json={
                "roll_no": "24geo881",
                "name": "Cross Device Scholar",
                "email": "24geo881@geohub.edu",
                "role": "student",
                "post": "Member",
                "team": "No Squad",
                "department": "Geoinformatics",
                "year_of_study": "2nd Year",
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        created = resp.json()
        self.assertEqual(created["roll_no"], "24GEO881")
        self.assertEqual(created["role"], "student")

        # Separate fresh TestClient simulates friend's mobile phone with zero localStorage cache
        with TestClient(app) as friend_phone:
            login_data = self._login(" 24geo881 ", "geohub", client=friend_phone)
            self.assertEqual(login_data["user"]["roll_no"], "24GEO881")
            self.assertEqual(login_data["user"]["role"], "student")
            self.assertEqual(login_data["user"]["department"], "Geoinformatics")

        # Duplicate roll number must be rejected loudly rather than faked locally
        dup_resp = self.client.post(
            "/api/auth/users",
            headers={"Authorization": f"Bearer {self.faculty_token}"},
            json={
                "roll_no": "24GEO881",
                "name": "Duplicate Scholar",
                "email": "dup24geo881@geohub.edu",
                "role": "student",
            },
        )
        self.assertEqual(dup_resp.status_code, 400, dup_resp.text)

    def test_02_faculty_bulk_enroll_persists_all_new_scholars(self):
        resp = self.client.post(
            "/api/auth/users/batch",
            headers={"Authorization": f"Bearer {self.faculty_token}"},
            json={
                "users": [
                    {"roll_no": "24GEO881", "name": "Existing 881", "email": "24geo881@geohub.edu", "role": "student"},
                    {"roll_no": "24GEO882", "name": "Batch 882", "email": "24geo882@geohub.edu", "role": "student"},
                    {"roll_no": "24GEO883", "name": "Batch 883", "email": "24geo883@geohub.edu", "role": "student"},
                ]
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        body = resp.json()
        self.assertEqual(len(body["created"]), 2)
        self.assertIn("24GEO881", body["skipped_roll_nos"])

        with TestClient(app) as second_device:
            login_882 = self._login("24GEO882", "geohub", client=second_device)
            login_883 = self._login("24GEO883", "geohub", client=second_device)
            self.assertEqual(login_882["user"]["roll_no"], "24GEO882")
            self.assertEqual(login_883["user"]["roll_no"], "24GEO883")

    def test_03_faculty_and_superadmin_sync_provisioned_faculty(self):
        # Faculty adds another Faculty advisor
        fac_resp = self.client.post(
            "/api/auth/users",
            headers={"Authorization": f"Bearer {self.faculty_token}"},
            json={
                "roll_no": "FAC_SYNC_1",
                "name": "Dr. Sync Faculty",
                "email": "fac_sync_1@geohub.edu",
                "role": "faculty",
                "post": "Faculty Advisor",
                "team": "No Squad",
                "department": "Geoinformatics",
            },
        )
        self.assertEqual(fac_resp.status_code, 200, fac_resp.text)
        self.assertEqual(fac_resp.json()["role"], "faculty")

        # SuperAdmin sees newly added Faculty immediately in /api/admin/faculty
        admin_list = self.client.get(
            "/api/admin/faculty",
            headers={"Authorization": f"Bearer {self.super_token}"},
        )
        self.assertEqual(admin_list.status_code, 200, admin_list.text)
        rolls = [f["roll_no"] for f in admin_list.json()]
        self.assertIn("FAC_SYNC_1", rolls)

        # Newly provisioned faculty can log in with default faculty password on another device
        with TestClient(app) as fac_device:
            fac_login = self._login("FAC_SYNC_1", "GeoHub2026!", client=fac_device)
            self.assertEqual(fac_login["user"]["role"], "faculty")

        # Student cannot provision users
        denied = self.client.post(
            "/api/auth/users",
            headers={"Authorization": f"Bearer {self.student_token}"},
            json={"roll_no": "FAC_SYNC_2", "name": "Unauthorized", "email": "unauth@geohub.edu", "role": "faculty"},
        )
        self.assertEqual(denied.status_code, 403)

    def test_04_delete_by_roll_no_revokes_login(self):
        del_resp = self.client.delete(
            "/api/admin/users/24GEO882",
            headers={"Authorization": f"Bearer {self.super_token}"},
        )
        self.assertEqual(del_resp.status_code, 200, del_resp.text)

        login_after = self.client.post(
            "/api/auth/login",
            json={"roll_no": "24GEO882", "password": "geohub"},
        )
        self.assertEqual(login_after.status_code, 400)


if __name__ == "__main__":
    unittest.main()
