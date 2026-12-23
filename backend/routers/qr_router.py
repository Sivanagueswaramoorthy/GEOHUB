import secrets
import math
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
import json
from database import get_db
import models, schemas, auth

router = APIRouter(prefix="/qr", tags=["Smart QR Attendance"])


def calculate_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Haversine formula to calculate geodesic distance between two lat/lng coordinates in meters."""
    R = 6371000  # Radius of earth in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = math.sin(delta_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


@router.post("/generate", response_model=schemas.QrGenerateResponse)
def generate_event_qr(
    req: schemas.QrGenerateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    """Server-side QR Token Generation:
    Token is strictly bound server-side to JWT current_user.id + eventId + phase + 60s TTL.
    Client never supplies user_id and only displays the server-issued token.
    """
    event = db.query(models.Event).filter(models.Event.id == req.event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    phase = (req.phase or "entry").lower().strip()
    if phase not in ("entry", "exit"):
        raise HTTPException(status_code=400, detail="Phase must be 'entry' or 'exit'.")

    event_scope = (getattr(event, "event_scope", None) or "internal").lower().strip()
    if phase == "exit" and event_scope != "external":
        raise HTTPException(status_code=400, detail="Exit QR is only required for external events.")

    # Verify user is registered for the event (or organizer)
    reg_id = f"{req.event_id}_{current_user.id}"
    norm_role = auth.normalize_role(current_user.role)
    is_organizer = norm_role in ["faculty", "coordinator"]
    reg = db.query(models.EventRegistration).filter(models.EventRegistration.id == reg_id).first()

    if not reg and not is_organizer:
        raise HTTPException(
            status_code=400,
            detail="You must register for this event before generating attendance QR."
        )

    # Invalidate previous unused tokens for this user, event, and phase
    db.query(models.QrSession).filter(
        models.QrSession.event_id == req.event_id,
        models.QrSession.user_id == current_user.id,
        models.QrSession.phase == phase,
        models.QrSession.used == False,
    ).update({"used": True})

    # Generate 60-second single-use token
    token = f"GEO-{secrets.token_hex(6).upper()}"
    expires_at = datetime.utcnow() + timedelta(seconds=60)

    session = models.QrSession(
        event_id=req.event_id,
        user_id=current_user.id,
        token=token,
        expires_at=expires_at,
        phase=phase,
        used=False,
    )
    db.add(session)
    db.commit()

    return schemas.QrGenerateResponse(
        token=token,
        expires_at=expires_at,
        phase=phase,
    )


@router.post("/verify", response_model=schemas.QrVerifyResponse)
def verify_attendance_qr(
    req: schemas.QrVerifyRequest,
    db: Session = Depends(get_db),
    scanner: models.User = Depends(auth.get_current_active_user)
):
    """Server-Side Verification:
    (a) Scanner is explicitly assigned to THIS event (Layer 3 resource-level check)
    (b) Attendee is registered for it
    (c) Token is valid, unexpired, and unused (atomic conditional UPDATE prevents double-scan race)
    (d) Optional Haversine geofence check
    (e) Internal events allow entry only; external events support entry + exit
    """
    event = db.query(models.Event).filter(models.Event.id == req.event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    # (a) Verify scanner assignment for THIS event
    assigned_scanners = json.loads(event.assigned_scanner_user_ids or "[]")
    if scanner.id not in assigned_scanners:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not assigned as an attendance scanner for this event."
        )

    # (d) Optional geofence check
    if event.geofence_enabled and event.latitude is not None and event.longitude is not None:
        if req.scanner_latitude is not None and req.scanner_longitude is not None:
            distance = calculate_distance_meters(
                event.latitude, event.longitude,
                req.scanner_latitude, req.scanner_longitude
            )
            max_radius = event.geofence_radius_meters or 100.0
            if distance > max_radius:
                raise HTTPException(
                    status_code=400,
                    detail=f"Geofence violation: Scanner is {distance:.1f}m away from event venue (allowed radius: {max_radius}m)."
                )

    # (c) Find QR session & validate metadata
    clean_token = req.token.strip()
    qr = db.query(models.QrSession).filter(
        models.QrSession.event_id == req.event_id,
        models.QrSession.token == clean_token,
    ).first()

    if not qr:
        raise HTTPException(status_code=400, detail="Invalid QR code: Token not recognized for this event.")

    if qr.used:
        raise HTTPException(status_code=400, detail="Duplicate scan: This QR code has already been scanned.")

    if datetime.utcnow() > qr.expires_at:
        raise HTTPException(status_code=400, detail="QR code expired: The 60-second validity window has lapsed.")

    phase = (getattr(qr, "phase", None) or req.phase or "entry").lower().strip()
    event_scope = (getattr(event, "event_scope", None) or "internal").lower().strip()
    if phase == "exit" and event_scope != "external":
        raise HTTPException(status_code=400, detail="Exit scan is only supported for external events.")

    # (b) Verify attendee registration
    reg_id = f"{req.event_id}_{qr.user_id}"
    reg = db.query(models.EventRegistration).filter(models.EventRegistration.id == reg_id).first()
    if not reg:
        raise HTTPException(
            status_code=403,
            detail=f'Not registered for this event: Attendee is not registered for "{event.title}".'
        )

    attendee = db.query(models.User).filter(models.User.id == qr.user_id).first()
    attendee_name = attendee.name if attendee else "Student"
    now = datetime.utcnow()
    att_id = f"{req.event_id}_{qr.user_id}"
    existing_att = db.query(models.Attendance).filter(models.Attendance.id == att_id).first()

    if phase == "exit":
        if not existing_att:
            raise HTTPException(status_code=400, detail=f"Cannot record exit for {attendee_name}: Entry has not been recorded yet.")
        if existing_att.exit_time is not None:
            raise HTTPException(status_code=400, detail=f"Duplicate exit scan: {attendee_name} has already exited.")
    else:
        if existing_att:
            raise HTTPException(status_code=400, detail=f"Attendee {attendee_name} is already checked in.")

    # Atomic compare-and-swap on QrSession.used prevents concurrent double-scan races
    claimed = db.query(models.QrSession).filter(
        models.QrSession.id == qr.id,
        models.QrSession.used == False,
    ).update({"used": True}, synchronize_session=False)
    if claimed != 1:
        db.rollback()
        raise HTTPException(status_code=400, detail="Duplicate scan: This QR code has already been scanned.")

    if phase == "exit":
        existing_att.exit_time = now
        existing_att.exit_scanned_by = scanner.id
        ts = now
    else:
        attendance = models.Attendance(
            id=att_id,
            event_id=req.event_id,
            user_id=qr.user_id,
            user_name=attendee_name,
            scanned_by=scanner.id,
            check_in_time=now,
            entry_time=now,
            method="qr",
        )
        db.add(attendance)
        event.attendance_count = (event.attendance_count or 0) + 1
        ts = now

    db.commit()

    auth.log_audit(
        db=db,
        actor=scanner,
        action="attendance_exit_verified" if phase == "exit" else "attendance_scan_verified",
        target_type="attendance",
        target_id=att_id,
        target_name=attendee_name,
        details=f"Verified {phase} check-in for {attendee_name} at event {event.title} ({event_scope})"
    )

    try:
        from routers.sync_router import broadcast_sync_event
        broadcast_sync_event("ATTENDANCE_MARKED", {
            "id": att_id,
            "event_id": event.id,
            "event_title": event.title,
            "attendee_id": qr.user_id,
            "attendee_name": attendee_name,
            "phase": phase,
            "check_in_time": ts.isoformat(),
            "attendance_count": event.attendance_count,
        })
    except Exception:
        pass

    return schemas.QrVerifyResponse(
        success=True,
        message=f"Attendance {phase} confirmed for {attendee_name}",
        attendee_name=attendee_name,
        attendee_id=qr.user_id,
        check_in_time=ts,
        phase=phase,
    )
