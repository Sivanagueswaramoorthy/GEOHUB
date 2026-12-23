import json
import secrets
from typing import List, Optional, Dict
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from database import get_db
import models, schemas, auth

router = APIRouter(prefix="/events", tags=["Events"])


def _serialize_event(e: models.Event, registered_ids: Optional[List[str]] = None) -> schemas.EventResponse:
    return schemas.EventResponse(
        id=e.id,
        title=e.title,
        type=e.type,
        date_time=e.date_time,
        venue=e.venue,
        description=e.description,
        budget=e.budget,
        poster_url=e.poster_url,
        status="completed" if (e.status or "").lower() == "done" else e.status,
        event_scope=getattr(e, "event_scope", None) or "internal",
        return_reason=getattr(e, "return_reason", None),
        cancellation_reason=e.cancellation_reason,
        academic_year=e.academic_year,
        volunteer_user_ids=json.loads(e.volunteer_user_ids or "[]"),
        assigned_scanner_user_ids=json.loads(e.assigned_scanner_user_ids or "[]"),
        geofence_enabled=e.geofence_enabled or False,
        latitude=e.latitude,
        longitude=e.longitude,
        geofence_radius_meters=e.geofence_radius_meters or 100.0,
        created_by=e.created_by,
        created_at=e.created_at,
        attendance_count=e.attendance_count,
        registered_user_ids=registered_ids or [],
    )


def _perform_otp_checkin(
    db: Session,
    current_user: models.User,
    otp: str,
    event_id: Optional[str] = None,
    phase: str = "entry",
) -> schemas.OtpCheckInResponse:
    clean_otp = (otp or "").strip()
    if len(clean_otp) < 6:
        raise HTTPException(status_code=400, detail="Please enter a valid 6-digit OTP.")

    now = datetime.utcnow()
    target_event: Optional[models.Event] = None

    def _matches_event_otp(ev: models.Event) -> bool:
        if phase == "exit":
            if ev.exit_otp and ev.exit_otp == clean_otp:
                if not ev.otp_expires_at or now <= ev.otp_expires_at:
                    return True
            return False

        if ev.entry_otp and ev.entry_otp == clean_otp:
            if not ev.otp_expires_at or now <= ev.otp_expires_at:
                return True
        if ev.prev_entry_otp and ev.prev_entry_otp == clean_otp:
            if ev.prev_otp_expires_at and now <= ev.prev_otp_expires_at:
                return True
        return False

    if event_id:
        ev = db.query(models.Event).filter(models.Event.id == event_id).first()
        if not ev:
            raise HTTPException(status_code=404, detail="Event not found.")
        if not _matches_event_otp(ev):
            raise HTTPException(status_code=400, detail="Invalid or expired OTP for this event.")
        target_event = ev
    else:
        candidates = db.query(models.Event).filter(
            (models.Event.entry_otp == clean_otp)
            | (models.Event.prev_entry_otp == clean_otp)
            | (models.Event.exit_otp == clean_otp)
        ).all()
        for ev in candidates:
            if _matches_event_otp(ev):
                target_event = ev
                break
        if not target_event:
            raise HTTPException(status_code=400, detail="Invalid or expired OTP.")

    # Strict registration check for the respective event
    reg_id = f"{target_event.id}_{current_user.id}"
    reg = db.query(models.EventRegistration).filter(
        (models.EventRegistration.id == reg_id)
        | (
            (models.EventRegistration.event_id == target_event.id)
            & (models.EventRegistration.user_id == current_user.id)
        )
    ).first()
    if not reg:
        raise HTTPException(
            status_code=403,
            detail=f'Not registered for this event: You are not registered for "{target_event.title}". Please register first.'
        )

    att_id = f"{target_event.id}_{current_user.id}"
    existing_att = db.query(models.Attendance).filter(models.Attendance.id == att_id).first()
    if existing_att:
        raise HTTPException(status_code=400, detail=f"Attendance already marked for {target_event.title}.")

    attendance = models.Attendance(
        id=att_id,
        event_id=target_event.id,
        user_id=current_user.id,
        user_name=current_user.name,
        scanned_by=current_user.id,
        check_in_time=now,
        method="otp_qr"
    )
    db.add(attendance)
    target_event.attendance_count = (target_event.attendance_count or 0) + 1
    db.commit()

    auth.log_audit(
        db=db,
        actor=current_user,
        action="attendance_otp_verified",
        target_type="attendance",
        target_id=att_id,
        target_name=current_user.name,
        details=f"Verified attendance check-in via OTP/QR for {current_user.name} at event {target_event.title}"
    )

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("ATTENDANCE_MARKED", {
            "id": att_id,
            "event_id": target_event.id,
            "event_title": target_event.title,
            "attendee_id": current_user.id,
            "attendee_name": current_user.name,
            "check_in_time": attendance.check_in_time.isoformat() if hasattr(attendance.check_in_time, 'isoformat') else str(attendance.check_in_time),
            "attendance_count": target_event.attendance_count,
        })
    except Exception:
        pass

    return schemas.OtpCheckInResponse(
        success=True,
        message=f"Present verified for {target_event.title}",
        event_id=target_event.id,
        event_title=target_event.title,
        attendee_name=current_user.name,
        status="Completed",
        check_in_time=attendance.check_in_time,
    )

# Allowed sequential transitions (merged done -> completed; added submitted -> draft return)
ALLOWED_TRANSITIONS = {
    "draft": ["submitted", "cancelled"],
    "submitted": ["draft", "approved", "cancelled"],
    "approved": ["live", "cancelled"],
    "live": ["completed", "cancelled"],
    "completed": ["archived"],
    "archived": [],
    "cancelled": []
}

@router.get("", response_model=List[schemas.EventResponse])
def get_events(
    status: Optional[str] = None,
    type: Optional[str] = None,
    academic_year: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(auth.get_optional_user)
):
    query = db.query(models.Event)
    # Unauthenticated callers default to least-privilege student visibility (public statuses only)
    norm_role = auth.normalize_role(current_user.role) if current_user else "student"

    # Regular students only see approved, live, completed
    if norm_role == "student":
        query = query.filter(models.Event.status.in_(["approved", "live", "completed", "done"]))
    elif status:
        norm_status = "completed" if status.lower().strip() == "done" else status.lower().strip()
        query = query.filter(models.Event.status == norm_status)

    if type:
        query = query.filter(models.Event.type == type)
    if academic_year:
        query = query.filter(models.Event.academic_year == academic_year)

    events = query.order_by(models.Event.date_time.desc()).all()
    reg_map: Dict[str, List[str]] = {}
    if events:
        event_ids = [e.id for e in events]
        regs = db.query(models.EventRegistration).filter(models.EventRegistration.event_id.in_(event_ids)).all()
        for r in regs:
            reg_map.setdefault(r.event_id, []).append(r.user_id)

    return [_serialize_event(e, reg_map.get(e.id, [])) for e in events]

@router.post("/check-in-otp", response_model=schemas.OtpCheckInResponse)
def check_in_with_event_otp(
    req: schemas.OtpCheckInRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"otp:{client_ip}:{current_user.id}"
    if auth.otp_rate_limiter.is_blocked(rate_key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed OTP attempts. Please wait 5 minutes or use QR pass."
        )
    try:
        res = _perform_otp_checkin(
            db=db,
            current_user=current_user,
            otp=req.otp,
            event_id=req.event_id,
            phase=req.phase or "entry",
        )
        auth.otp_rate_limiter.reset(rate_key)
        return res
    except HTTPException as exc:
        if exc.status_code == 400:
            auth.otp_rate_limiter.record_failure(rate_key)
        raise

@router.get("/{event_id}", response_model=schemas.EventResponse)
def get_event(event_id: str, db: Session = Depends(get_db)):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    reg_ids = [
        r.user_id
        for r in db.query(models.EventRegistration).filter(models.EventRegistration.event_id == event_id).all()
    ]
    return _serialize_event(event, reg_ids)

@router.post("", response_model=schemas.EventResponse)
def create_event(
    event_in: schemas.EventCreate,
    db: Session = Depends(get_db),
    creator: models.User = Depends(auth.require_permission("canCreateEditEvents"))
):
    creator_id = creator.id

    # Coordinator creates events in 'draft' or 'submitted'
    new_event = models.Event(
        title=event_in.title,
        type=event_in.type,
        date_time=event_in.date_time,
        venue=event_in.venue,
        description=event_in.description or "",
        budget=event_in.budget or 0.0,
        poster_url=event_in.poster_url,
        academic_year=event_in.academic_year or "2025-26",
        status=event_in.status if event_in.status in ["draft", "submitted", "approved", "live"] else "approved",
        event_scope="external" if (event_in.event_scope or "").lower().strip() == "external" else "internal",
        assigned_scanner_user_ids="[]",
        volunteer_user_ids="[]",
        geofence_enabled=event_in.geofence_enabled or False,
        latitude=event_in.latitude,
        longitude=event_in.longitude,
        geofence_radius_meters=event_in.geofence_radius_meters or 100.0,
        created_by=creator_id,
    )
    db.add(new_event)
    db.commit()
    db.refresh(new_event)

    auth.log_audit(
        db=db,
        actor=creator,
        action="event_created",
        target_type="event",
        target_id=new_event.id,
        target_name=new_event.title,
        after_state="draft",
        details="Event created in draft status"
    )

    resp = schemas.EventResponse(
        id=new_event.id,
        title=new_event.title,
        type=new_event.type,
        date_time=new_event.date_time,
        venue=new_event.venue,
        description=new_event.description,
        budget=new_event.budget,
        poster_url=new_event.poster_url,
        status=new_event.status,
        event_scope=new_event.event_scope or "internal",
        return_reason=new_event.return_reason,
        cancellation_reason=new_event.cancellation_reason,
        academic_year=new_event.academic_year,
        volunteer_user_ids=[],
        assigned_scanner_user_ids=[],
        geofence_enabled=new_event.geofence_enabled,
        latitude=new_event.latitude,
        longitude=new_event.longitude,
        geofence_radius_meters=new_event.geofence_radius_meters,
        created_by=new_event.created_by,
        created_at=new_event.created_at,
        attendance_count=0
    )

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("EVENT_CREATED", {
            "id": resp.id,
            "title": resp.title,
            "type": resp.type,
            "date_time": resp.date_time.isoformat() if hasattr(resp.date_time, 'isoformat') else str(resp.date_time),
            "venue": resp.venue,
            "description": resp.description,
            "budget": resp.budget,
            "poster_url": resp.poster_url,
            "status": resp.status,
            "cancellation_reason": resp.cancellation_reason,
            "academic_year": resp.academic_year,
            "volunteer_user_ids": resp.volunteer_user_ids,
            "assigned_scanner_user_ids": resp.assigned_scanner_user_ids,
            "geofence_enabled": resp.geofence_enabled,
            "created_by": resp.created_by,
            "created_at": resp.created_at.isoformat() if hasattr(resp.created_at, 'isoformat') else str(resp.created_at),
            "attendance_count": resp.attendance_count,
        })
    except Exception:
        pass

    return resp

@router.patch("/{event_id}/status")
def update_event_status(
    event_id: str,
    status_in: str,
    reason: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: models.User = Depends(auth.get_current_active_user)
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    target_status = status_in.lower().strip()
    if target_status == "done":
        target_status = "completed"
    current_status = "completed" if event.status.lower() == "done" else event.status.lower()

    # Lifecycle State Machine: check allowed transitions
    allowed = ALLOWED_TRANSITIONS.get(current_status, [])
    if target_status not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid lifecycle transition: Cannot move event from '{current_status}' to '{target_status}'. Allowed transitions: {allowed}"
        )

    # Permission enforcement per transition
    if target_status == "draft" and current_status == "submitted":
        if not auth.has_permission(actor, "canApproveEvents"):
            raise HTTPException(status_code=403, detail="Permission denied: Approver role required to return an event to draft.")
        clean_reason = (reason or "").strip()
        if not clean_reason:
            raise HTTPException(status_code=400, detail="A mandatory non-empty reason is required to return a submitted event to draft.")
        event.return_reason = clean_reason

    elif target_status == "submitted":
        if not auth.has_permission(actor, "canCreateEditEvents"):
            raise HTTPException(status_code=403, detail="Permission denied: Coordinator role required to submit events.")

    elif target_status == "approved":
        # Only approvers can approve events! Coordinator CAN NEVER approve their own events.
        if not auth.has_permission(actor, "canApproveEvents"):
            raise HTTPException(status_code=403, detail="Permission denied: Approver role required to approve events.")

    elif target_status == "archived":
        if not auth.has_permission(actor, "canArchiveEvents"):
            raise HTTPException(status_code=403, detail="Permission denied: Only Faculty can archive events.")

    elif target_status == "cancelled":
        raise HTTPException(
            status_code=400,
            detail="To cancel an event, use the cancellation endpoint with a mandatory reason: PATCH /events/{id}/cancel"
        )

    elif target_status in ["live", "completed"]:
        norm_role = auth.normalize_role(actor.role)
        if norm_role not in ["faculty", "coordinator", "super_admin"]:
            raise HTTPException(status_code=403, detail="Permission denied: Faculty or Coordinator role required.")

    before_state = event.status
    event.status = target_status
    db.commit()

    auth.log_audit(
        db=db,
        actor=actor,
        action="event_status_change",
        target_type="event",
        target_id=event.id,
        target_name=event.title,
        before_state=before_state,
        after_state=target_status,
        details=f"Status transitioned from {before_state} to {target_status}"
    )

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("EVENT_UPDATED", {
            "id": event.id,
            "title": event.title,
            "status": target_status,
            "before_status": before_state,
        })
    except Exception:
        pass

    return {"success": True, "event_id": event.id, "status": target_status}

@router.patch("/{event_id}/cancel")
@router.post("/{event_id}/cancel")
def cancel_event(
    event_id: str,
    req: schemas.EventCancelRequest,
    db: Session = Depends(get_db),
    actor: models.User = Depends(auth.require_permission("canCancelEvents"))
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    if event.status in ["archived", "cancelled"]:
        raise HTTPException(status_code=400, detail=f"Cannot cancel an event that is already {event.status}.")

    clean_reason = req.reason.strip()
    if not clean_reason:
        raise HTTPException(status_code=400, detail="A mandatory, non-empty cancellation reason is required.")

    before_state = event.status
    event.status = "cancelled"
    event.cancellation_reason = clean_reason
    db.commit()

    auth.log_audit(
        db=db,
        actor=actor,
        action="event_cancellation",
        target_type="event",
        target_id=event.id,
        target_name=event.title,
        before_state=before_state,
        after_state="cancelled",
        details=f"Event cancelled. Reason: {clean_reason}"
    )

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("EVENT_CANCELLED", {
            "id": event.id,
            "title": event.title,
            "status": "cancelled",
            "cancellation_reason": clean_reason,
        })
    except Exception:
        pass

    return {"success": True, "event_id": event.id, "status": "cancelled", "reason": clean_reason}

@router.post("/{event_id}/scanners")
def assign_event_scanners(
    event_id: str,
    req: schemas.ScannerAssignRequest,
    db: Session = Depends(get_db),
    organizer: models.User = Depends(auth.get_current_active_user)
):
    """Organizers (coordinator or faculty) assign users authorized to scan for this event."""
    norm_role = auth.normalize_role(organizer.role)
    if norm_role not in ["faculty", "coordinator", "super_admin"]:
        raise HTTPException(status_code=403, detail="Only Coordinators, Faculty, or SuperAdmin organizers can assign scanners.")

    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    before_scanners = event.assigned_scanner_user_ids
    event.assigned_scanner_user_ids = json.dumps(req.scanner_user_ids)
    db.commit()

    auth.log_audit(
        db=db,
        actor=organizer,
        action="scanner_assignment_change",
        target_type="event",
        target_id=event.id,
        target_name=event.title,
        before_state=before_scanners,
        after_state=json.dumps(req.scanner_user_ids),
        details=f"Assigned scanners updated to: {req.scanner_user_ids}"
    )

    return {"success": True, "assigned_scanner_user_ids": req.scanner_user_ids}

@router.post("/{event_id}/register")
def register_for_event(
    event_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    reg_id = f"{event_id}_{current_user.id}"
    existing = db.query(models.EventRegistration).filter(models.EventRegistration.id == reg_id).first()
    if existing:
        return {"success": True, "message": "Already registered"}

    reg = models.EventRegistration(
        id=reg_id,
        event_id=event_id,
        user_id=current_user.id,
        user_name=current_user.name,
        user_email=current_user.email,
    )
    db.add(reg)
    db.commit()

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("EVENT_REGISTERED", {
            "event_id": event_id,
            "user_id": current_user.id,
            "user_name": current_user.name,
        })
    except Exception:
        pass

    return {"success": True, "message": "Registration successful"}

@router.post("/{event_id}/otp", response_model=schemas.EventOtpGenerateResponse)
def generate_or_publish_event_otp(
    event_id: str,
    req: schemas.EventOtpGenerateRequest,
    db: Session = Depends(get_db),
    actor: models.User = Depends(auth.get_current_active_user)
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    norm_role = auth.normalize_role(actor.role)
    assigned_scanners = json.loads(event.assigned_scanner_user_ids or "[]")
    is_staff = norm_role in ["faculty", "coordinator", "super_admin", "management", "admin", "documentation", "promotion", "treasurer", "team_admin"]
    if not is_staff and actor.id not in assigned_scanners:
        raise HTTPException(status_code=403, detail="Only authorized staff or assigned scanners can generate event OTPs.")

    now = datetime.utcnow()
    # Cap fallback OTP lifetime to 60 seconds
    ttl = max(15, min(60, int(req.ttl_seconds or 20)))
    expires_at = now + timedelta(seconds=ttl)

    raw_otp = (req.otp or "").strip()
    if len(raw_otp) == 6 and raw_otp.isdigit():
        next_otp = raw_otp
    else:
        next_otp = f"{100000 + secrets.randbelow(900000)}"

    phase = (req.phase or "entry").lower().strip()
    if phase == "exit":
        event.exit_otp = next_otp
        event.otp_expires_at = expires_at
    else:
        if event.entry_otp and event.entry_otp != next_otp:
            event.prev_entry_otp = event.entry_otp
            event.prev_otp_expires_at = now + timedelta(seconds=15)
        event.entry_otp = next_otp
        event.otp_expires_at = expires_at

    db.commit()
    db.refresh(event)

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("EVENT_OTP_UPDATED", {
            "event_id": event.id,
            "expires_at": expires_at.isoformat(),
        })
    except Exception:
        pass

    return schemas.EventOtpGenerateResponse(
        event_id=event.id,
        entry_otp=event.entry_otp or next_otp,
        exit_otp=event.exit_otp,
        expires_at=expires_at,
    )

@router.post("/{event_id}/check-in-otp", response_model=schemas.OtpCheckInResponse)
def check_in_specific_event_otp(
    event_id: str,
    req: schemas.OtpCheckInRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"otp:{client_ip}:{current_user.id}:{event_id}"
    if auth.otp_rate_limiter.is_blocked(rate_key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed OTP attempts. Please wait 5 minutes or use QR pass."
        )
    try:
        res = _perform_otp_checkin(
            db=db,
            current_user=current_user,
            otp=req.otp,
            event_id=event_id,
            phase=req.phase or "entry",
        )
        auth.otp_rate_limiter.reset(rate_key)
        return res
    except HTTPException as exc:
        if exc.status_code == 400:
            auth.otp_rate_limiter.record_failure(rate_key)
        raise

@router.get("/{event_id}/is-registered")
def is_registered(
    event_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    reg_id = f"{event_id}_{current_user.id}"
    existing = db.query(models.EventRegistration).filter(models.EventRegistration.id == reg_id).first()
    return {"is_registered": existing is not None}

@router.put("/{event_id}", response_model=schemas.EventResponse)
def update_event(
    event_id: str,
    event_in: schemas.EventUpdate,
    db: Session = Depends(get_db),
    actor: models.User = Depends(auth.get_current_active_user)
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    if not auth.has_permission(actor, "canCreateEditEvents") and auth.normalize_role(actor.role) != "super_admin":
        raise HTTPException(status_code=403, detail="Permission denied to modify event.")

    if event_in.title is not None:
        event.title = event_in.title
    if event_in.type is not None:
        event.type = event_in.type
    if event_in.date_time is not None:
        event.date_time = event_in.date_time
    if event_in.venue is not None:
        event.venue = event_in.venue
    if event_in.description is not None:
        event.description = event_in.description
    if event_in.budget is not None:
        event.budget = event_in.budget
    if event_in.poster_url is not None:
        event.poster_url = event_in.poster_url
    if event_in.status is not None and event_in.status.lower().strip() != (event.status or "").lower():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event status cannot be changed directly via PUT /events/{id}. Use PATCH /events/{id}/status or /cancel."
        )
    if event_in.academic_year is not None:
        event.academic_year = event_in.academic_year
    if event_in.event_scope is not None:
        event.event_scope = "external" if event_in.event_scope.lower().strip() == "external" else "internal"

    db.commit()
    db.refresh(event)

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("EVENT_UPDATED", {"id": event.id, "title": event.title, "status": event.status})
    except Exception:
        pass

    return schemas.EventResponse(
        id=event.id,
        title=event.title,
        type=event.type,
        date_time=event.date_time,
        venue=event.venue,
        description=event.description,
        budget=event.budget,
        poster_url=event.poster_url,
        status=event.status,
        cancellation_reason=event.cancellation_reason,
        academic_year=event.academic_year,
        volunteer_user_ids=json.loads(event.volunteer_user_ids or "[]"),
        assigned_scanner_user_ids=json.loads(event.assigned_scanner_user_ids or "[]"),
        geofence_enabled=event.geofence_enabled or False,
        latitude=event.latitude,
        longitude=event.longitude,
        geofence_radius_meters=event.geofence_radius_meters or 100.0,
        created_by=event.created_by,
        created_at=event.created_at,
        attendance_count=event.attendance_count
    )

@router.delete("/{event_id}")
def delete_event(
    event_id: str,
    db: Session = Depends(get_db),
    actor: models.User = Depends(auth.get_current_active_user)
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    if not auth.has_permission(actor, "canCancelEvents") and auth.normalize_role(actor.role) != "super_admin":
        raise HTTPException(status_code=403, detail="Permission denied to delete event.")

    # Delete registrations
    db.query(models.EventRegistration).filter(models.EventRegistration.event_id == event_id).delete()
    db.delete(event)
    db.commit()

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("EVENT_DELETED", {"id": event_id})
    except Exception:
        pass

    return {"status": "success", "message": f"Event '{event_id}' successfully deleted."}
