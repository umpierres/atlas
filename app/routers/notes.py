from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import inspect, or_, text
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/notes", tags=["Notes"])

_NOTES_SCHEMA_CHECKED = False


def _ensure_notes_schema(db: Session) -> None:
    global _NOTES_SCHEMA_CHECKED
    if _NOTES_SCHEMA_CHECKED:
        return
    models.GeneralNote.__table__.create(bind=db.bind, checkfirst=True)
    inspector = inspect(db.bind)
    if "general_notes" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("general_notes")}
        alters = [
            ("is_pending", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("is_done", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("due_date", "DATE"),
        ]
        for col_name, col_type in alters:
            if col_name not in cols:
                db.execute(text(f"ALTER TABLE general_notes ADD COLUMN {col_name} {col_type}"))
                db.commit()
    _NOTES_SCHEMA_CHECKED = True


@router.get("", response_model=List[schemas.GeneralNoteResponse])
def list_notes(
    category: Optional[str] = None,
    pinned_only: bool = False,
    pending_only: bool = False,
    include_done: bool = True,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
):
    _ensure_notes_schema(db)
    query = db.query(models.GeneralNote)

    if category:
        query = query.filter(models.GeneralNote.category == category)
    if pinned_only:
        query = query.filter(models.GeneralNote.is_pinned.is_(True))
    if pending_only:
        query = query.filter(models.GeneralNote.is_pending.is_(True))
    if not include_done:
        query = query.filter(models.GeneralNote.is_done.is_(False))
    if q:
        pattern = f"%{q.strip()}%"
        query = query.filter(
            or_(
                models.GeneralNote.title.ilike(pattern),
                models.GeneralNote.content.ilike(pattern),
                models.GeneralNote.tags.ilike(pattern),
            )
        )

    return (
        query.order_by(
            models.GeneralNote.is_done.asc(),
            models.GeneralNote.is_pinned.desc(),
            models.GeneralNote.due_date.asc().nullslast(),
            models.GeneralNote.updated_at.desc(),
        )
        .all()
    )


@router.post("", response_model=schemas.GeneralNoteResponse, status_code=status.HTTP_201_CREATED)
def create_note(payload: schemas.GeneralNoteCreate, db: Session = Depends(get_db)):
    _ensure_notes_schema(db)
    now = datetime.now()
    note = models.GeneralNote(
        **payload.model_dump(),
        created_at=now,
        updated_at=now,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@router.patch("/{note_id}", response_model=schemas.GeneralNoteResponse)
def update_note(
    note_id: int,
    payload: schemas.GeneralNoteUpdate,
    db: Session = Depends(get_db),
):
    _ensure_notes_schema(db)
    note = db.query(models.GeneralNote).filter(models.GeneralNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Anotação não encontrada.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(note, field, value)
    note.updated_at = datetime.now()

    db.commit()
    db.refresh(note)
    return note


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(note_id: int, db: Session = Depends(get_db)):
    _ensure_notes_schema(db)
    note = db.query(models.GeneralNote).filter(models.GeneralNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Anotação não encontrada.")
    db.delete(note)
    db.commit()