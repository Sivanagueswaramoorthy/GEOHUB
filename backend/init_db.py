import json
import os
import secrets
from datetime import datetime, timedelta
from database import engine, SessionLocal, Base
import models
import auth

def init_database():
    print("[Init DB] Creating all relational database tables...")
    Base.metadata.create_all(bind=engine)

    # Ensure SQLite & MySQL/TiDB schemas are up to date with models
    from sqlalchemy import text, inspect as sa_inspect
    inspector = sa_inspect(engine)
    if engine.url.drivername.startswith("sqlite"):
        with engine.connect() as conn:
            existing_cols = [r[1] for r in conn.execute(text("PRAGMA table_info(users)")).fetchall()]
            cols_to_add = [
                ("roll_no", "VARCHAR(32)"),
                ("post", "VARCHAR(64)"),
                ("department", "VARCHAR(128)"),
                ("year_of_study", "VARCHAR(64)"),
                ("phone", "VARCHAR(32)"),
                ("tenure_end", "DATETIME"),
                ("squad_memberships", "TEXT"),
                ("is_volunteer", "BOOLEAN"),
                ("status", "VARCHAR(32)"),
                ("last_login_at", "DATETIME"),
                ("last_seen_at", "DATETIME"),
                ("last_platform", "VARCHAR(32)"),
                ("last_app_version", "VARCHAR(32)"),
                ("token_version", "INTEGER"),
                ("must_change_password", "BOOLEAN DEFAULT 0"),
            ]
            for col_name, col_type in cols_to_add:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}"))
            conn.commit()

    table_patches = [
        ("users", [("must_change_password", "BOOLEAN DEFAULT 0")]),
        ("events", [
            ("entry_otp", "VARCHAR(16)"),
            ("exit_otp", "VARCHAR(16)"),
            ("otp_expires_at", "DATETIME"),
            ("prev_entry_otp", "VARCHAR(16)"),
            ("prev_otp_expires_at", "DATETIME"),
            ("event_scope", "VARCHAR(16) DEFAULT 'internal'"),
            ("return_reason", "TEXT"),
        ]),
        ("qr_sessions", [("phase", "VARCHAR(16) DEFAULT 'entry'")]),
        ("attendance", [
            ("entry_time", "DATETIME"),
            ("exit_time", "DATETIME"),
            ("exit_scanned_by", "VARCHAR(64)"),
        ]),
        ("budget_requests", [
            ("event_id", "VARCHAR(64)"),
            ("checked_by", "VARCHAR(64)"),
            ("checked_at", "DATETIME"),
        ]),
        ("social_posts", [
            ("reviewed_by", "VARCHAR(64)"),
            ("review_reason", "TEXT"),
        ]),
    ]
    for tbl, cols in table_patches:
        try:
            existing = {c["name"] for c in inspector.get_columns(tbl)}
            with engine.connect() as conn:
                for col_name, col_type in cols:
                    if col_name not in existing:
                        conn.execute(text(f"ALTER TABLE {tbl} ADD COLUMN {col_name} {col_type}"))
                conn.commit()
        except Exception as e:
            print(f"[Init DB Warning] {tbl} column check skipped: {e}")

    # Normalize legacy event status 'done' -> 'completed'
    try:
        with engine.connect() as conn:
            conn.execute(text("UPDATE events SET status = 'completed' WHERE status = 'done'"))
            conn.commit()
    except Exception as e:
        print(f"[Init DB Warning] event status normalization skipped: {e}")

    print("[Init DB] Tables verified successfully.")

    db = SessionLocal()
    try:
        # 1. Seed Teams / Squads (Clean Containers)
        squads = [
            ("Management", "Responsible for club planning, coordination, and administrative operations."),
            ("Promotion", "Responsible for social media outreach, campaigns, posters, and campus engagement."),
            ("Documentation", "Responsible for event photography, videography, report compilation, and archival."),
            ("Entertainment", "Responsible for cultural activities, stage hosting, sound, and audience activities."),
        ]
        for name, desc in squads:
            existing_team = db.query(models.Team).filter(models.Team.name == name).first()
            if not existing_team:
                team = models.Team(
                    id=name,
                    name=name,
                    description=desc,
                    admin_user_ids="[]",
                    member_user_ids="[]",
                )
                db.add(team)
                print(f"[Init DB] Created squad: {name}")

        # 2. Seed Exclusively the System SuperAdmin Account (no hardcoded default password in source)
        initial_sa_pwd = os.getenv("SUPERADMIN_INITIAL_PASSWORD", "").strip()
        generated_sa_pwd = False
        if not initial_sa_pwd:
            initial_sa_pwd = secrets.token_urlsafe(16)
            generated_sa_pwd = True
        default_pwd = auth.get_password_hash(initial_sa_pwd)

        demo_roll_nos = ["21GEO001", "21GEO010", "22GEO019", "22GEO014", "22GEO018", "23GEO042", "23GEO088", "21GEO000", "21GEO002", "21GEO003", "21GEO004", "21GEO006", "21GEO666", "21GEO777", "21GEO888", "21GEO999", "FAC999"]
        stale_users = db.query(models.User).filter(
            (models.User.roll_no.in_(demo_roll_nos)) | 
            (models.User.email.in_(["president@college.edu", "treasurer@college.edu", "doc@college.edu", "promo@college.edu", "student@college.edu", "faculty@college.edu"]))
        ).all()
        if stale_users:
            for su in stale_users:
                db.delete(su)
            db.commit()
            print(f"[Init DB] Purged {len(stale_users)} legacy demo accounts from database.")

        superadmin_user = {
            "id": "u_super_admin_sa01",
            "roll_no": "SA01",
            "name": "System SuperAdmin",
            "email": "superadmin@college.edu",
            "role": "super_admin",
            "post": "System Administrator",
            "department": "Platform Governance & IT",
            "year_of_study": "Executive Staff",
            "phone": "+91 94420 18800",
            "team": "Platform Governance",
            "team_role": "Master Admin",
            "is_volunteer": False,
            "status": "active",
            "squad_memberships": json.dumps([{"squad": "Platform Governance", "isLead": True}]),
        }

        existing_sa = db.query(models.User).filter(
            (models.User.email == superadmin_user["email"]) | (models.User.roll_no == superadmin_user["roll_no"])
        ).first()

        if not existing_sa:
            user = models.User(
                id=superadmin_user["id"],
                roll_no=superadmin_user["roll_no"],
                name=superadmin_user["name"],
                email=superadmin_user["email"],
                hashed_password=default_pwd,
                role=superadmin_user["role"],
                post=superadmin_user["post"],
                department=superadmin_user["department"],
                year_of_study=superadmin_user["year_of_study"],
                phone=superadmin_user["phone"],
                team=superadmin_user["team"],
                team_role=superadmin_user["team_role"],
                squad_memberships=superadmin_user["squad_memberships"],
                is_volunteer=superadmin_user["is_volunteer"],
                status=superadmin_user["status"],
            )
            db.add(user)
            print(f"[Init DB] Seeded sole SuperAdmin: {superadmin_user['name']} ({superadmin_user['roll_no']})")
            if generated_sa_pwd:
                print(f"[Init DB] Generated one-time SuperAdmin password (store securely, will not repeat): {initial_sa_pwd}")

        db.commit()
        print("[Init DB] Database initialized cleanly with sole System SuperAdmin!")
    except Exception as e:
        db.rollback()
        print(f"[Init DB Error] {e}")
        raise
    finally:
        db.close()

if __name__ == "__main__":
    init_database()
