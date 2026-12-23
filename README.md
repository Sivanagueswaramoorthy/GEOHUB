# GeoHub — Green Eco Organization Club Management Platform

**GeoHub** (`v1.6.84`, Android Build `103`) is a multi-tier club orchestration and smart attendance platform for student organizations, squad leads, volunteers, faculty advisors, and platform administrators.

---

## Active Architecture

- **Frontend (`frontend/`)**: React 19 + TypeScript 6 + Vite 8 SPA (`lucide-react`, `qrcode.react`, `jsqr`, `xlsx`, `zod`) with the Pine & Mint design system and 6 universal navigation tabs.
- **Android Wrapper (`android/`)**: Native Kotlin `WebViewAssetLoader` shell (`com.club.geohub`) bundling `frontend/dist/*` with `AndroidBridge` for connectivity probes and in-app APK OTA updates.
- **Backend (`backend/`)**: Python 3.10 + FastAPI + SQLAlchemy 2 with 17 routers, JWT HS256 auth (`token_version` revocation), 9-role × 32-flag RBAC (`permissions_matrix.json`), and Server-Sent Events (SSE) real-time sync (`/api/sync/stream`).
- **Database**: TiDB Cloud Serverless (MySQL-compatible, TLS) configured via environment variables, with automatic fallback to local SQLite (`backend/geohub.db`).

> **Legacy / Parallel Artifacts**: `flutter_app/` (default Flutter template with empty stubs) and Firebase files (`functions/`, `firestore.rules`, `storage.rules`) are **not** used by the active React + FastAPI app.

---

## Universal 6-Tab Navigation (`frontend/src/core/nav.ts`)

| Tab | Label | Key | Notes |
| :--- | :--- | :--- | :--- |
| 1 | **Home** | `home` | Role-dispatched cockpit (`SuperAdmin` Desktop Studio / 5-Tab Mobile + 7 role homes) |
| 2 | **Events** | `events` | Read-only for non-Faculty/non-Coordinator roles unless granted |
| 3 | **Operations** | `operations` | 18-screen Operations Hub (`ExploreActivitiesView`) |
| 4 | **Community** | `community` | Campus forum & discussions |
| 5 | **Gallery** | `gallery` | Event media & memories hub |
| 6 | **QR Scanner** | `scan_qr` | `BarcodeDetector` / `jsQR` scanner & 6-digit OTP Turnstile check-in |

---

## Roles (9 Canonical Roles × 32 Permission Flags)

Single source of truth: `backend/permissions_matrix.json` mirrored at `frontend/src/core/permissions_matrix.json`.

| Role | Scope |
| :--- | :--- |
| `super_admin` | Master governance cockpit, module switchboard, dynamic matrix overrides, user/faculty lifecycle, force logout, OTA broadcasts |
| `faculty` | Event/budget approval, archival, post assignments, audit log review |
| `coordinator` | Event creation/cancellation, squads, meetings, attendance & operations oversight |
| `management` | Logistics, duties, meetings/MoM sign-off, executive review |
| `documentation` | Doc studio, report exports, event media uploads |
| `treasurer` | Budget requests, expenses ledger, financial exports |
| `promotion` | Campaigns, social posts, daily bulletins, notifications |
| `volunteer` | Event attendance & scanner support |
| `student` | Events registration, Turnstile QR/OTP check-in, forum, gallery, tasks |

---

## Quickstart (Local Development)

### 1. Environment Variables (Backend)

Never commit real secrets. Set environment variables before running in production:

```bash
SECRET_KEY=<strong-random-secret>
ENV=production
DATABASE_URL=mysql+pymysql://<user>:<password>@<host>:3306/<database>
ALLOWED_ORIGINS=https://your-frontend.example,https://appassets.androidplatform.net
```

When `DATABASE_URL` and `TIDB_*` variables are unset locally, the backend falls back to `backend/geohub.db` (SQLite). Optional FCM/ngrok packages live in `backend/requirements-optional.txt`.

### 2. Run Backend

```powershell
cd backend
pip install -r requirements.txt
python run.py
# Swagger UI: http://127.0.0.1:8000/docs
```

### 3. Run Frontend

```powershell
cd frontend
npm install
npm run dev
# Dev server: http://localhost:5173 (proxies /api and /health to 127.0.0.1:8000)
```

### 4. Build Android APK & OTA Release

```powershell
# Quick release + debug APK build
build-apk.bat

# Optional release signing env vars (falls back to debug keystore if unset)
# GEOHUB_KEYSTORE_PATH, GEOHUB_KEYSTORE_PASSWORD, GEOHUB_KEY_ALIAS, GEOHUB_KEY_PASSWORD

# Full 8-stage version bump + Vite build + APK compile + SHA-256 manifest + broadcast
python backend/deploy_update.py --bump patch --notes "Release summary"
```

---

## Testing & Quality Gates

```powershell
# Frontend unit tests, design lint, and production build
cd frontend
npm test
npm run lint:design
npm run build

# Backend tests (always isolate against a temp SQLite DB, never live TiDB)
cd backend
$env:DATABASE_URL="sqlite:///./test_geohub.db"
python -m unittest test_auth_endpoints.py
```

---

## Security Notes

- Production `SECRET_KEY`, `DATABASE_URL`, and TiDB Cloud credentials must be configured as environment variables (`sync: false` in `render.yaml`).
- All `/api/admin/*` mutating routes require `super_admin` authentication; `/api/users` and `/api/auth/users` require active authentication and return sanitized `UserResponse` DTOs.
- Attendance check-in actively uses rotating 6-digit OTPs embedded in `GEO-PASS` QR codes (`POST /api/events/{id}/otp`, `POST /api/events/check-in-otp`). Alternative single-use 60s token endpoints with Haversine geofencing remain available at `POST /api/qr/generate` and `POST /api/qr/verify`.
