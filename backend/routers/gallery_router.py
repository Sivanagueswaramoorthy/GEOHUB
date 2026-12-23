import os
import shutil
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from config import settings
from database import get_db
import models, schemas, auth
from routers.sync_router import broadcast_sync_event

router = APIRouter(prefix="/gallery", tags=["Gallery & Media"])

ALLOWED_UPLOAD_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".mp4", ".pdf"}
ALLOWED_UPLOAD_MIMES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "video/mp4",
    "application/pdf",
}
MAX_IMAGE_OR_DOC_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_VIDEO_BYTES = 50 * 1024 * 1024         # 50 MB

@router.get("", response_model=List[schemas.DocumentResponse])
def get_gallery_items(
    event_id: Optional[str] = None,
    category: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    query = db.query(models.Document)
    if event_id:
        query = query.filter(models.Document.event_id == event_id)
    if category:
        query = query.filter(models.Document.category == category)

    docs = query.order_by(models.Document.uploaded_at.desc()).all()
    return [schemas.DocumentResponse.from_orm(d) for d in docs]

@router.post("/upload", response_model=schemas.DocumentResponse)
async def upload_gallery_file(
    event_id: str = Form(...),
    category: str = Form("photos"),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    # Verify permission: canUploadGallery or Documentation squad
    is_doc_team = bool(current_user.team and current_user.team.lower() == "documentation")
    can_upload = auth.has_permission(current_user, "canUploadGallery") or is_doc_team

    if not can_upload:
        raise HTTPException(status_code=403, detail="Only Documentation team and authorized roles can upload media.")

    safe_event = os.path.basename(event_id).replace(" ", "_")
    safe_category = os.path.basename(category).replace(" ", "_")
    raw_name = os.path.basename(file.filename or "upload.bin").replace(" ", "_")
    _, ext = os.path.splitext(raw_name.lower())
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {sorted(ALLOWED_UPLOAD_EXTENSIONS)}"
        )
    content_type = (file.content_type or "").lower().split(";")[0].strip()
    if content_type and content_type not in ALLOWED_UPLOAD_MIMES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported content type '{content_type}'."
        )

    max_bytes = MAX_VIDEO_BYTES if ext == ".mp4" else MAX_IMAGE_OR_DOC_BYTES
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    clean_filename = f"{safe_event}_{safe_category}_{uuid.uuid4().hex[:8]}_{raw_name}"
    destination_path = os.path.join(settings.UPLOAD_DIR, clean_filename)

    total_bytes = 0
    try:
        with open(destination_path, "wb") as buffer:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds maximum allowed size ({max_bytes // (1024 * 1024)} MB)."
                    )
                buffer.write(chunk)
    except Exception:
        if os.path.exists(destination_path):
            try:
                os.remove(destination_path)
            except OSError:
                pass
        raise

    download_url = f"/uploads/{clean_filename}"

    doc = models.Document(
        event_id=event_id,
        category=category,
        storage_path=destination_path,
        download_url=download_url,
        file_name=raw_name,
        uploaded_by=current_user.id,
        team_id=current_user.team or "Documentation"
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    broadcast_sync_event("GALLERY_UPDATED", {"id": doc.id, "event_id": event_id, "category": category})
    return schemas.DocumentResponse.from_orm(doc)

@router.get("/items", response_model=List[schemas.GalleryItemResponse])
def get_gallery_item_records(
    event_id: Optional[str] = None,
    category: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user)
):
    query = db.query(models.GalleryItem)
    if event_id:
        query = query.filter(models.GalleryItem.event_id == event_id)
    if category:
        query = query.filter(models.GalleryItem.category == category)
    return query.order_by(models.GalleryItem.uploaded_at.desc()).all()

@router.post("/items", response_model=schemas.GalleryItemResponse)
def create_gallery_item_record(
    item_in: schemas.GalleryItemCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_permission("canUploadGallery"))
):
    item = models.GalleryItem(
        title=item_in.title,
        event_id=item_in.event_id,
        event_title=item_in.event_title,
        academic_year=item_in.academic_year or "2025-26",
        category=item_in.category or "photos",
        url=item_in.url,
        thumbnail_url=item_in.thumbnail_url,
        uploaded_by_name=current_user.name,
        caption=item_in.caption
    )
    db.add(item)
    db.commit()
    db.refresh(item)

    auth.log_audit(
        db=db,
        actor=current_user,
        action="gallery_item_created",
        target_type="gallery",
        target_id=item.id,
        target_name=item.title,
        details=f"Added gallery item '{item.title}'"
    )
    broadcast_sync_event("GALLERY_UPDATED", {"id": item.id, "title": item.title, "category": item.category})

    return item

@router.delete("/items/{item_id}")
def delete_gallery_item_record(
    item_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_permission("canUploadGallery"))
):
    item = db.query(models.GalleryItem).filter(models.GalleryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Gallery item not found.")

    title = item.title
    db.delete(item)
    db.commit()

    auth.log_audit(
        db=db,
        actor=current_user,
        action="gallery_item_deleted",
        target_type="gallery",
        target_id=item_id,
        target_name=title,
        details=f"Deleted gallery item '{title}'"
    )
    broadcast_sync_event("GALLERY_UPDATED", {"id": item_id, "deleted": True})

    return {"status": "success", "message": f"Gallery item '{title}' deleted."}

