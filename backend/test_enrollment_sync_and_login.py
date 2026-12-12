import unittest
from fastapi.testclient import TestClient
from main import app
from database import SessionLocal
import models
import auth


class TestEnrollmentSyncAndLogin(unittest.TestCase):
    CREATED_ROLLS = ["24GEO881", "24GEO882", "24GEO883", "24GEO884", "FAC_SYNC_1", "FAC_SYNC_2"]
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
            targets = db.query(models.User).filter(
                (models.User.roll_no.in_(rolls)) | (models.User.id.in_(cls.FIXTURE_IDS))
            ).all()
            for u in targets:
                auth.scrub_user_references(db, u.id)
                db.delete(u)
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

    def test_05_update_profile_role_squad_and_team_propagation(self):
        # 1. Faculty updates student's name, role, squad, department, year via /api/auth/set-role
        upd = self.client.post(
            "/api/auth/set-role",
            headers={"Authorization": f"Bearer {self.faculty_token}"},
            json={
                "user_id": "24GEO881",
                "name": "Updated Scholar Name",
                "role": "documentation",
                "post": "Documentation Lead",
                "team": "Documentation",
                "department": "Civil Engineering",
                "year_of_study": "3rd Year",
            },
        )
        self.assertEqual(upd.status_code, 200, upd.text)
        upd_user = upd.json()["user"]
        self.assertEqual(upd_user["name"], "Updated Scholar Name")
        self.assertEqual(upd_user["role"], "documentation")
        self.assertEqual(upd_user["team"], "Documentation")
        self.assertEqual(upd_user["department"], "Civil Engineering")

        # Documentation team roster must include this user ID
        teams = self.client.get("/api/teams").json()
        doc_team = next((t for t in teams if t["name"] == "Documentation"), None)
        self.assertIsNotNone(doc_team)
        self.assertIn(upd_user["id"], doc_team["member_user_ids"])

        # Target user's fresh login immediately reflects new role & team
        with TestClient(app) as stu_device:
            stu_login = self._login("24GEO881", "geohub", client=stu_device)
            self.assertEqual(stu_login["user"]["role"], "documentation")
            self.assertEqual(stu_login["user"]["team"], "Documentation")
            self.assertEqual(stu_login["user"]["name"], "Updated Scholar Name")

        # 2. SuperAdmin updates via PUT /api/admin/users/{roll_no} -> move to Promotion & disable then restore
        sa_upd = self.client.put(
            "/api/admin/users/24GEO881",
            headers={"Authorization": f"Bearer {self.super_token}"},
            json={
                "name": "Promoted By SuperAdmin",
                "role": "promotion",
                "post": "Promotion Lead",
                "team": "Promotion",
                "status": "disabled",
            },
        )
        self.assertEqual(sa_upd.status_code, 200, sa_upd.text)

        # Disabled user cannot log in (403)
        disabled_login = self.client.post(
            "/api/auth/login",
            json={"roll_no": "24GEO881", "password": "geohub"},
        )
        self.assertEqual(disabled_login.status_code, 403)

        # Documentation team no longer holds the moved user; Promotion team now does
        teams_after = self.client.get("/api/teams").json()
        doc_after = next(t for t in teams_after if t["name"] == "Documentation")
        promo_after = next(t for t in teams_after if t["name"] == "Promotion")
        self.assertNotIn(upd_user["id"], doc_after["member_user_ids"])
        self.assertIn(upd_user["id"], promo_after["member_user_ids"])

        # Re-enable and verify coordinator/faculty directory visibility
        self.client.put(
            "/api/admin/users/24GEO881",
            headers={"Authorization": f"Bearer {self.super_token}"},
            json={"status": "active"},
        )
        all_users = self.client.get(
            "/api/auth/users",
            headers={"Authorization": f"Bearer {self.faculty_token}"},
        ).json()
        matched = next(u for u in all_users if u["roll_no"] == "24GEO881")
        self.assertEqual(matched["role"], "promotion")
        self.assertEqual(matched["name"], "Promoted By SuperAdmin")

    def test_06_superadmin_create_and_scrub_delete_with_relations(self):
        create_resp = self.client.post(
            "/api/admin/users",
            headers={"Authorization": f"Bearer {self.super_token}"},
            json={
                "roll_no": "24GEO884",
                "name": "SuperAdmin Added Scholar",
                "email": "",
                "role": "student",
                "team": "Management",
                "department": "Geoinformatics",
                "year_of_study": "1st Year",
            },
        )
        self.assertEqual(create_resp.status_code, 200, create_resp.text)
        created = create_resp.json()
        self.assertEqual(created["email"], "24geo884@geohub.edu")

        # Logs in with default student password 'geohub'
        with TestClient(app) as stu_phone:
            self._login("24GEO884", "geohub", client=stu_phone)

        # Attach dependent notification row to ensure clean scrub on delete
        db = SessionLocal()
        try:
            db.add(models.Notification(user_id=created["id"], title="Welcome", message="Test"))
            db.commit()
        finally:
            db.close()

        del_resp = self.client.delete(
            f"/api/admin/users/{created['id']}",
            headers={"Authorization": f"Bearer {self.super_token}"},
        )
        self.assertEqual(del_resp.status_code, 200, del_resp.text)

        # Removed from teams & /api/auth/users & notifications
        teams = self.client.get("/api/teams").json()
        mgmt = next(t for t in teams if t["name"] == "Management")
        self.assertNotIn(created["id"], mgmt["member_user_ids"])

        users_after = self.client.get("/api/auth/users").json()
        self.assertFalse(any(u["roll_no"] == "24GEO884" for u in users_after))

        db = SessionLocal()
        try:
            rem_notif = db.query(models.Notification).filter(models.Notification.user_id == created["id"]).count()
            self.assertEqual(rem_notif, 0)
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
