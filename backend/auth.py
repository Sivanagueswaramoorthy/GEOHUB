import os
import json
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
import jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from config import settings
from database import get_db
import models

# Password hashing (10 bcrypt rounds balances strong security with ~4x faster hash/verify throughput)
pwd_context = CryptContext(schemes=["bcrypt"], bcrypt__rounds=10, deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login")

# Load central permissions matrix (Single Source of Truth)
MATRIX_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "permissions_matrix.json")
if not os.path.exists(MATRIX_FILE):
    # Try finding it in frontend
    MATRIX_FILE = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "src", "core", "permissions_matrix.json"))

MATRIX: Dict[str, Any] = {}
if os.path.exists(MATRIX_FILE):
    with open(MATRIX_FILE, "r", encoding="utf-8") as f:
        MATRIX = json.load(f)

PERMISSIONS_MATRIX = MATRIX

# In-memory dynamic permission overrides loaded from database
DYNAMIC_OVERRIDES: Dict[str, Dict[str, bool]] = {}

def get_effective_matrix() -> Dict[str, Any]:
    """Returns the effective permissions matrix factoring in dynamic overrides."""
    base_matrix = MATRIX.get("matrix", {})
    effective: Dict[str, Dict[str, bool]] = {}
    for r, flags in base_matrix.items():
        effective[r] = dict(flags)
        if r in DYNAMIC_OVERRIDES:
            effective[r].update(DYNAMIC_OVERRIDES[r])
    return {
        "roles": MATRIX.get("roles", []),
        "flags": MATRIX.get("flags", []),
        "matrix": effective,
    }

def normalize_role(role: Optional[str]) -> str:
    """Normalize legacy role strings to final role names."""
    if not role:
        return "student"
    r = role.lower().strip()
    mapping = {
        "super_admin": "super_admin",
        "faculty": "faculty",
        "admin": "coordinator",
        "coordinator": "coordinator",
        "documentation": "documentation",
        "treasurer": "treasurer",
        "social_media": "promotion",
        "promotion": "promotion",
        "management": "management",
        "volunteer": "volunteer",
        "member": "student",
        "team_admin": "student",
        "student": "student",
    }
    return mapping.get(r, "student")

# Actions explicitly blocked for SuperAdmin (separation of duties: system control only)
SYSTEM_ADMIN_BLOCKED_FLAGS = {
    "canApproveBudget",
    "canSubmitBudgetRequest",
    "canCheckBudget",
    "canApprovePosters",
}


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window limiter for failed login/OTP attempts."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 300):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._buckets: Dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque:
        dq = self._buckets[key]
        cutoff = now - self.window_seconds
        while dq and dq[0] <= cutoff:
            dq.popleft()
        return dq

    def is_blocked(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            return len(self._prune(key, now)) >= self.max_attempts

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            dq = self._prune(key, now)
            dq.append(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._buckets.pop(key, None)

    def clear_all(self) -> None:
        with self._lock:
            self._buckets.clear()


login_rate_limiter = SlidingWindowRateLimiter(max_attempts=5, window_seconds=300)
otp_rate_limiter = SlidingWindowRateLimiter(max_attempts=5, window_seconds=300)


def has_permission(user, flag: str, context: Optional[Dict[str, Any]] = None, resource: Optional[Dict[str, Any]] = None) -> bool:
    """Three-layer permission check:
    Layer 1: Role permission flag with SuperAdmin dynamic override precedence
             (except business approval actions blocked by separation of duties).
    Layer 2: Squad post authority (active tenure).
    Deny by default: missing flag or ungranted = false.
    """
    ctx = resource or context or {}
    role = user.role if hasattr(user, "role") else user.get("role")
    norm_role = normalize_role(role)

    # Separation of duties: SuperAdmin is system control only and cannot approve budgets/posters
    if norm_role == "super_admin":
        if flag in SYSTEM_ADMIN_BLOCKED_FLAGS:
            return False
        return True

    # SuperAdmin dynamic overrides precedence
    if norm_role in DYNAMIC_OVERRIDES and flag in DYNAMIC_OVERRIDES[norm_role]:
        return bool(DYNAMIC_OVERRIDES[norm_role][flag])

    role_perms = MATRIX.get("matrix", {}).get(norm_role, {})
    if role_perms.get(flag, False):
        return True

    # Layer 2: Squad-level post authority
    tenure_end = user.tenure_end if hasattr(user, "tenure_end") else user.get("tenure_end")
    if tenure_end:
        if isinstance(tenure_end, str):
            try:
                tenure_dt = datetime.fromisoformat(tenure_end.replace("Z", "+00:00"))
                now_dt = datetime.now(tenure_dt.tzinfo) if tenure_dt.tzinfo else datetime.utcnow()
                if tenure_dt < now_dt:
                    return False
            except Exception:
                pass
        elif isinstance(tenure_end, datetime):
            if tenure_end < datetime.utcnow():
                return False

    post = user.post if hasattr(user, "post") else user.get("post")
    team_role = user.team_role if hasattr(user, "team_role") else user.get("team_role")
    team = user.team if hasattr(user, "team") else user.get("team")

    is_squad_admin = (
        (post and ("admin" in post.lower() or "lead" in post.lower()))
        or (team_role and "lead" in team_role.lower())
    )
    if is_squad_admin and team and ctx.get("squad"):
        if ctx["squad"].lower() == team.lower() and flag in ["canManageSquads", "canManageMembers"]:
            return True

    return False

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not plain_password or not hashed_password:
        return False
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        return False

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    if "tv" not in to_encode:
        to_encode["tv"] = 0
    default_expire = timedelta(minutes=getattr(settings, "ACCESS_TOKEN_EXPIRE_MINUTES", 60 * 24 * 7))
    expire = datetime.utcnow() + (expires_delta or default_expire)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> models.User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
        token_tv = payload.get("tv")
    except jwt.PyJWTError:
        raise credentials_exception

    user = db.query(models.User).filter(models.User.id == user_id).first()
    if user is None:
        raise credentials_exception

    # Check token version for instant revocation
    if token_tv is not None and user.token_version is not None:
        if token_tv != user.token_version:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has been revoked by admin. Please log in again.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    # Opportunistically update last_seen_at if older than 60 seconds
    try:
        now = datetime.utcnow()
        if not user.last_seen_at or (now - user.last_seen_at).total_seconds() > 60:
            user.last_seen_at = now
            db.commit()
    except Exception:
        db.rollback()

    return user

def get_current_active_user(current_user: models.User = Depends(get_current_user)) -> models.User:
    if current_user.status == "disabled":
        raise HTTPException(status_code=403, detail="Account is disabled.")
    return current_user

oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login", auto_error=False)

def get_optional_user(token: Optional[str] = Depends(oauth2_scheme_optional), db: Session = Depends(get_db)) -> Optional[models.User]:
    if not token:
        return None
    try:
        return get_current_user(token=token, db=db)
    except Exception:
        return None

def require_permission(flag: str):
    """FastAPI route dependency checking permission flag on the active user."""
    def dependency(current_user: models.User = Depends(get_current_active_user)) -> models.User:
        if not has_permission(current_user, flag):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: Missing '{flag}' permission."
            )
        return current_user
    return dependency

def require_any_permission(flags: Any):
    """FastAPI route dependency checking that active user has at least one of the specified flags."""
    def dependency(current_user: models.User = Depends(get_current_active_user)) -> models.User:
        if not any(has_permission(current_user, flag) for flag in flags):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: Requires at least one of {flags} permissions."
            )
        return current_user
    return dependency

def require_admin(current_user: models.User = Depends(get_current_active_user)) -> models.User:
    """Dependency requiring coordinator or faculty role."""
    if normalize_role(current_user.role) not in ["coordinator", "faculty", "super_admin", "admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Admin or Coordinator clearance required."
        )
    return current_user

require_coordinator = require_admin

def require_superadmin(current_user: models.User = Depends(get_current_active_user)) -> models.User:
    """Dependency requiring master super_admin role."""
    if normalize_role(current_user.role) != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: SuperAdmin master clearance required."
        )
    return current_user

def require_faculty(current_user: models.User = Depends(get_current_active_user)) -> models.User:
    """Dependency requiring faculty role."""
    if normalize_role(current_user.role) not in ["faculty", "super_admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Faculty clearance required."
        )
    return current_user

def require_module(module_key: str):
    """Route dependency ensuring module is enabled globally and for user's role (403 if paused)."""
    def dependency(
        current_user: models.User = Depends(get_current_active_user),
        db: Session = Depends(get_db),
    ) -> models.User:
        norm_role = normalize_role(current_user.role)
        if norm_role == "super_admin":
            return current_user

        # 1. Check Global Platform Switchboard
        override = db.query(models.RolePermissionOverride).filter(
            models.RolePermissionOverride.role == "platform_modules"
        ).first()
        if override and override.overrides_json:
            mods: Dict[str, Any] = {}
            try:
                parsed = json.loads(override.overrides_json)
                if isinstance(parsed, dict):
                    mods = parsed
            except (ValueError, TypeError):
                mods = {}
            if mods.get(module_key) is False:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Module '{module_key}' is currently paused by administrator."
                )

        # 2. Check Role-Specific Override
        rma = db.query(models.RoleModuleAccess).filter(
            models.RoleModuleAccess.role == norm_role,
            models.RoleModuleAccess.module_key == module_key,
        ).first()
        if rma and not rma.enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Module '{module_key}' is disabled for your role."
            )
        return current_user
    return dependency

def check_event_scanner_assignment(user, event) -> bool:
    """Helper to check if user is in event's assigned scanner list."""
    user_id = user.id if hasattr(user, "id") else (user.get("id") if isinstance(user, dict) else str(user))
    assigned = event.assigned_scanner_user_ids if hasattr(event, "assigned_scanner_user_ids") else event.get("assigned_scanner_user_ids")
    if isinstance(assigned, str):
        try:
            assigned = json.loads(assigned)
        except Exception:
            assigned = []
    elif not isinstance(assigned, list):
        assigned = []
    return user_id in assigned

def require_event_scanner(event_id: str, db: Session, scanner: models.User) -> models.User:
    """Resource-level Layer 3 scanner verification:
    Scanner must be explicitly assigned to the event.
    """
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    
    if not check_event_scanner_assignment(scanner, event):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not assigned as an attendance scanner for this event."
        )
    return scanner

def verify_no_self_escalation(actor, target_id: str):
    """Protection rule: A user can never change their own role or posts (except SuperAdmin / Faculty / Coordinator)."""
    actor_id = actor.id if hasattr(actor, "id") else (actor.get("id") if isinstance(actor, dict) else str(actor))
    actor_role = actor.role if hasattr(actor, "role") else (actor.get("role") if isinstance(actor, dict) else "")
    if normalize_role(actor_role) in ["super_admin", "faculty", "coordinator"]:
        return
    if actor_id == target_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Protection Rule: Self-escalation rejected. You cannot modify your own role or posts."
        )

def verify_last_faculty_protection(db: Session, target_user: models.User, new_role: str, actor: Optional[Any] = None):
    """Protection rule: The last remaining faculty account cannot be removed or demoted (unless authorized by SuperAdmin)."""
    if actor:
        actor_role = actor.role if hasattr(actor, "role") else (actor.get("role") if isinstance(actor, dict) else "")
        if normalize_role(actor_role) == "super_admin":
            return
    if normalize_role(target_user.role) == "faculty" and normalize_role(new_role) != "faculty":
        faculty_count = db.query(models.User).filter(
            models.User.role.in_(["faculty", "super_admin"]),
            models.User.status == "active"
        ).count()
        if faculty_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Protection Rule: The last remaining faculty account cannot be removed or demoted."
            )

def log_audit(
    db: Session,
    actor: models.User,
    action: str,
    target_type: str,
    target_id: str,
    target_name: Optional[str] = None,
    before_state: Optional[str] = None,
    after_state: Optional[str] = None,
    details: Optional[str] = None,
):
    """Audit logger writing an audit record to the database."""
    record = models.AuditLog(
        actor_id=actor.id,
        actor_name=actor.name,
        action=action,
        target_type=target_type,
        target_id=target_id,
        target_name=target_name or "",
        before_state=before_state,
        after_state=after_state,
        details=details,
        timestamp=datetime.utcnow()
    )
    db.add(record)
    db.commit()


def _safe_json_list(raw: Optional[str]) -> list:
    if not raw:
        return []
    if isinstance(raw, list):
        return list(raw)
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def find_user_by_identifier(db: Session, identifier: str) -> Optional[models.User]:
    """Resolve a user record by primary ID, uppercase roll_no, or lowercase email."""
    clean = (identifier or "").strip()
    if not clean:
        return None
    return db.query(models.User).filter(
        (models.User.id == clean)
        | (models.User.roll_no == clean.upper())
        | (models.User.email == clean.lower())
    ).first()


def is_lead_designation(role: Optional[str], post: Optional[str] = None) -> bool:
    norm = normalize_role(role or "student")
    p = (post or "").lower()
    return (
        norm in ("coordinator", "management", "documentation", "treasurer", "promotion", "faculty")
        or "lead" in p
        or "president" in p
        or "advisor" in p
    )


def sync_user_team_membership(
    db: Session,
    user: models.User,
    team_name: Optional[str],
    is_lead: Optional[bool] = None,
) -> None:
    """Keep User.squad_memberships and Team.member_user_ids/admin_user_ids synchronized."""
    raw_team = (team_name or "").strip()
    inactive_teams = {"", "general", "no squad", "member", "platform governance"}
    active_team = "" if raw_team.lower() in inactive_teams else raw_team
    lead_flag = is_lead_designation(user.role, user.post) if is_lead is None else bool(is_lead)

    if active_team:
        user.squad_memberships = json.dumps([{"squad": active_team, "isLead": lead_flag}])
    else:
        user.squad_memberships = "[]"

    teams = db.query(models.Team).all()
    matched_team = None
    for tm in teams:
        members = [m for m in _safe_json_list(tm.member_user_ids) if m != user.id]
        admins = [a for a in _safe_json_list(tm.admin_user_ids) if a != user.id]
        if active_team and (tm.name.lower() == active_team.lower() or tm.id.lower() == active_team.lower()):
            matched_team = tm
            members.append(user.id)
            if lead_flag:
                admins.append(user.id)
        tm.member_user_ids = json.dumps(members)
        tm.admin_user_ids = json.dumps(admins)

    if active_team and matched_team is None:
        db.add(
            models.Team(
                id=active_team,
                name=active_team,
                description=f"{active_team} Squad workspace",
                admin_user_ids=json.dumps([user.id] if lead_flag else []),
                member_user_ids=json.dumps([user.id]),
            )
        )


def scrub_user_references(db: Session, user_id: str) -> None:
    """Cleanly remove a deleted user's references from squads, events, registrations, notifications, and QR sessions."""
    for tm in db.query(models.Team).all():
        members = [m for m in _safe_json_list(tm.member_user_ids) if m != user_id]
        admins = [a for a in _safe_json_list(tm.admin_user_ids) if a != user_id]
        tm.member_user_ids = json.dumps(members)
        tm.admin_user_ids = json.dumps(admins)

    for ev in db.query(models.Event).all():
        vols = [v for v in _safe_json_list(ev.volunteer_user_ids) if v != user_id]
        scanners = [s for s in _safe_json_list(ev.assigned_scanner_user_ids) if s != user_id]
        ev.volunteer_user_ids = json.dumps(vols)
        ev.assigned_scanner_user_ids = json.dumps(scanners)

    db.query(models.EventRegistration).filter(models.EventRegistration.user_id == user_id).delete(synchronize_session=False)
    db.query(models.JoinRequest).filter(models.JoinRequest.user_id == user_id).delete(synchronize_session=False)
    db.query(models.Notification).filter(models.Notification.user_id == user_id).delete(synchronize_session=False)
    db.query(models.QrSession).filter(models.QrSession.user_id == user_id).delete(synchronize_session=False)
