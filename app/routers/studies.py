from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api", tags=["Studies"])


@router.post(
    "/subjects",
    response_model=schemas.SubjectResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_subject(payload: schemas.SubjectCreate, db: Session = Depends(get_db)):
    existing = (
        db.query(models.Subject)
        .filter(models.Subject.name.ilike(payload.name.strip()))
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Já existe uma matéria com esse nome.",
        )

    subject = models.Subject(**payload.model_dump())
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return subject


@router.get("/subjects", response_model=List[schemas.SubjectResponse])
def list_subjects(db: Session = Depends(get_db)):
    return db.query(models.Subject).order_by(models.Subject.name.asc()).all()


@router.put("/subjects/{subject_id}", response_model=schemas.SubjectResponse)
def update_subject(
    subject_id: int,
    payload: schemas.SubjectUpdate,
    db: Session = Depends(get_db),
):
    subject = db.query(models.Subject).filter(models.Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(subject, field, value)

    db.commit()
    db.refresh(subject)
    return subject


@router.delete("/subjects/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(subject_id: int, db: Session = Depends(get_db)):
    subject = db.query(models.Subject).filter(models.Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    db.delete(subject)
    db.commit()


@router.post(
    "/sessions",
    response_model=schemas.StudySessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_study_session(
    payload: schemas.StudySessionCreate,
    db: Session = Depends(get_db),
):
    subject = (
        db.query(models.Subject)
        .filter(models.Subject.id == payload.subject_id)
        .first()
    )
    if not subject:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    session = models.StudySession(**payload.model_dump())
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.get("/sessions", response_model=List[schemas.StudySessionResponse])
def list_study_sessions(
    subject_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    query = db.query(models.StudySession).options(
        joinedload(models.StudySession.subject)
    )
    if subject_id is not None:
        query = query.filter(models.StudySession.subject_id == subject_id)

    return query.order_by(
        models.StudySession.study_date.desc(),
        models.StudySession.id.desc(),
    ).all()


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_study_session(session_id: int, db: Session = Depends(get_db)):
    session = (
        db.query(models.StudySession)
        .filter(models.StudySession.id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Sessão não encontrada.")

    db.delete(session)
    db.commit()