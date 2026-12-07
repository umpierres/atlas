from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/notes", tags=["Notes"])


@router.get("", response_model=List[schemas.GeneralNoteResponse])
def list_notes(
    search: Optional[str] = None,
    category: Optional[str] = None,
    pinned_only: bool = False,
    db: Session = Depends(get_db),
):
    query = db.query(models.GeneralNote)
    if pinned_only:
        query = query.filter(models.GeneralNote.is_pinned.is_(True))
    if category:
        query = query.filter(models.GeneralNote.category == category)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                models.GeneralNote.title.ilike(term),
                models.GeneralNote.content.ilike(term),
                models.GeneralNote.tags.ilike(term),
                models.GeneralNote.category.ilike(term),
            )
        )

    return query.order_by(
        models.GeneralNote.is_pinned.desc(),
        models.GeneralNote.updated_at.desc(),
        models.GeneralNote.id.desc(),
    ).all()


@router.post("", response_model=schemas.GeneralNoteResponse, status_code=status.HTTP_201_CREATED)
def create_note(payload: schemas.GeneralNoteCreate, db: Session = Depends(get_db)):
    now = datetime.now()
    note = models.GeneralNote(**payload.model_dump(), created_at=now, updated_at=now)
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
    note = db.query(models.GeneralNote).filter(models.GeneralNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Anotação não encontrada.")
    db.delete(note)
    db.commit()