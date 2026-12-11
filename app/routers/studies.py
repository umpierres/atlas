import threading
from datetime import date, datetime, timedelta
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session, joinedload

from app import models
from app.database import get_db

router = APIRouter(prefix="/api", tags=["Studies"])

_SCHEMA_LOCK = threading.Lock()
_STUDIES_SCHEMA_CHECKED = False


def _ensure_studies_schema(db: Session) -> None:
    global _STUDIES_SCHEMA_CHECKED
    if _STUDIES_SCHEMA_CHECKED:
        return

    with _SCHEMA_LOCK:
        if _STUDIES_SCHEMA_CHECKED:
            return

        engine = db.get_bind()
        is_postgres = engine.dialect.name == "postgresql"
        bool_false = "false" if is_postgres else "0"
        bool_col = "BOOLEAN" if is_postgres else "INTEGER"

        models.StudyTopic.__table__.create(bind=engine, checkfirst=True)
        models.StudyNote.__table__.create(bind=engine, checkfirst=True)
        models.StudyResource.__table__.create(bind=engine, checkfirst=True)

        with engine.begin() as conn:
            inspector = inspect(conn)
            tables = set(inspector.get_table_names())

            if "subjects" in tables:
                cols = {c["name"] for c in inspector.get_columns("subjects")}
                if "area" not in cols:
                    conn.execute(text("ALTER TABLE subjects ADD COLUMN area VARCHAR(80) NOT NULL DEFAULT 'Geral'"))
                if "color" not in cols:
                    conn.execute(text("ALTER TABLE subjects ADD COLUMN color VARCHAR(20) NOT NULL DEFAULT 'violet'"))
                if "is_pinned" not in cols:
                    conn.execute(text(f"ALTER TABLE subjects ADD COLUMN is_pinned {bool_col} NOT NULL DEFAULT {bool_false}"))

            if "study_sessions" in tables:
                scols = {c["name"] for c in inspector.get_columns("study_sessions")}
                if "topic_id" not in scols:
                    conn.execute(text("ALTER TABLE study_sessions ADD COLUMN topic_id INTEGER"))
                if "mode" not in scols:
                    conn.execute(text("ALTER TABLE study_sessions ADD COLUMN mode VARCHAR(20) NOT NULL DEFAULT 'manual'"))

        _STUDIES_SCHEMA_CHECKED = True


# ==================== SCHEMAS ====================

class StudySubjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    area: str = Field(default="Geral", min_length=1, max_length=80)
    description: Optional[str] = Field(default=None, max_length=300)
    color: Literal["violet", "sage", "sky", "rose", "coral", "amber", "neutral"] = "violet"
    target_minutes_per_week: int = Field(default=0, ge=0)
    is_pinned: bool = False


class StudySubjectUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    area: Optional[str] = Field(default=None, min_length=1, max_length=80)
    description: Optional[str] = Field(default=None, max_length=300)
    color: Optional[Literal["violet", "sage", "sky", "rose", "coral", "amber", "neutral"]] = None
    target_minutes_per_week: Optional[int] = Field(default=None, ge=0)
    is_pinned: Optional[bool] = None


class StudyTopicCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    module_name: Optional[str] = Field(default=None, max_length=100)
    status: Literal["a_estudar", "estudando", "revisar", "dominado"] = "a_estudar"
    priority: Literal["baixa", "media", "alta"] = "media"
    notes: Optional[str] = None
    order_index: int = 0


class StudyTopicUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    module_name: Optional[str] = Field(default=None, max_length=100)
    status: Optional[Literal["a_estudar", "estudando", "revisar", "dominado"]] = None
    priority: Optional[Literal["baixa", "media", "alta"]] = None
    notes: Optional[str] = None
    order_index: Optional[int] = None


class StudyTopicResponse(BaseModel):
    id: int
    subject_id: int
    title: str
    module_name: Optional[str] = None
    status: str
    priority: str
    notes: Optional[str] = None
    order_index: int
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudyNoteCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    category: str = Field(default="Conceito", min_length=1, max_length=80)
    content: str = ""
    is_pinned: bool = False


class StudyNoteUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    category: Optional[str] = Field(default=None, min_length=1, max_length=80)
    content: Optional[str] = None
    is_pinned: Optional[bool] = None


class StudyNoteResponse(BaseModel):
    id: int
    subject_id: int
    title: str
    category: str
    content: str
    is_pinned: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudyResourceCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    resource_type: str = Field(default="Link", min_length=1, max_length=40)
    url: Optional[str] = Field(default=None, max_length=500)
    status: Literal["fila", "ativo", "concluido"] = "ativo"
    notes: Optional[str] = Field(default=None, max_length=300)


class StudyResourceUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    resource_type: Optional[str] = Field(default=None, min_length=1, max_length=40)
    url: Optional[str] = Field(default=None, max_length=500)
    status: Optional[Literal["fila", "ativo", "concluido"]] = None
    notes: Optional[str] = Field(default=None, max_length=300)


class StudyResourceResponse(BaseModel):
    id: int
    subject_id: int
    title: str
    resource_type: str
    url: Optional[str] = None
    status: str
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudySessionCreateIn(BaseModel):
    subject_id: int
    topic_id: Optional[int] = None
    study_date: date = Field(default_factory=date.today)
    duration_minutes: int = Field(..., gt=0, le=1440)
    topic_studied: str = Field(..., min_length=1, max_length=200)
    mode: Literal["manual", "timer", "stopwatch"] = "manual"
    notes: Optional[str] = None


class StudySessionOut(BaseModel):
    id: int
    subject_id: int
    subject_name: str
    topic_id: Optional[int] = None
    study_date: date
    duration_minutes: int
    topic_studied: str
    mode: str = "manual"
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class StudySubjectOut(BaseModel):
    id: int
    name: str
    area: str = "Geral"
    description: Optional[str] = None
    color: str = "violet"
    target_minutes_per_week: int = 0
    is_pinned: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudySubjectDetail(StudySubjectOut):
    total_minutes: int = 0
    minutes_7d: int = 0
    minutes_30d: int = 0
    sessions_count: int = 0
    topics_total: int = 0
    topics_mastered: int = 0
    topics: List[StudyTopicResponse] = Field(default_factory=list)
    study_notes: List[StudyNoteResponse] = Field(default_factory=list)
    resources: List[StudyResourceResponse] = Field(default_factory=list)


class StudiesSummaryResponse(BaseModel):
    total_minutes: int
    minutes_today: int
    minutes_7d: int
    minutes_30d: int
    days_studied_30d: int
    total_sessions: int
    total_topics: int
    mastered_topics: int
    review_topics: int
    areas: List[str]
    subjects: List[StudySubjectDetail]
    recent_sessions: List[StudySessionOut]


# ==================== RESUMO COMPLETO ====================

@router.get("/studies/summary", response_model=StudiesSummaryResponse)
def get_studies_summary(db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    today = date.today()
    cut_7 = today - timedelta(days=6)
    cut_30 = today - timedelta(days=29)

    subjects = (
        db.query(models.Subject)
        .options(
            joinedload(models.Subject.topics),
            joinedload(models.Subject.study_notes),
            joinedload(models.Subject.resources),
        )
        .order_by(models.Subject.is_pinned.desc(), models.Subject.name.asc())
        .all()
    )
    sessions = (
        db.query(models.StudySession)
        .options(joinedload(models.StudySession.subject))
        .order_by(models.StudySession.study_date.desc(), models.StudySession.id.desc())
        .all()
    )

    total_minutes = sum(s.duration_minutes for s in sessions)
    minutes_today = sum(s.duration_minutes for s in sessions if s.study_date == today)
    minutes_7d = sum(s.duration_minutes for s in sessions if s.study_date >= cut_7)
    minutes_30d = sum(s.duration_minutes for s in sessions if s.study_date >= cut_30)
    days_studied_30d = len({s.study_date for s in sessions if s.study_date >= cut_30})

    all_topics = [t for subj in subjects for t in subj.topics]
    areas = sorted({(subj.area or "Geral").strip() for subj in subjects if subj.area})

    subject_details: List[StudySubjectDetail] = []
    for subj in subjects:
        subj_sessions = [s for s in sessions if s.subject_id == subj.id]
        subj_total = sum(s.duration_minutes for s in subj_sessions)
        subj_7d = sum(s.duration_minutes for s in subj_sessions if s.study_date >= cut_7)
        subj_30d = sum(s.duration_minutes for s in subj_sessions if s.study_date >= cut_30)
        topics_mastered = sum(1 for t in subj.topics if t.status == "dominado")

        subject_details.append(
            StudySubjectDetail(
                id=subj.id,
                name=subj.name,
                area=subj.area or "Geral",
                description=subj.description,
                color=subj.color or "violet",
                target_minutes_per_week=subj.target_minutes_per_week or 0,
                is_pinned=bool(subj.is_pinned),
                created_at=subj.created_at,
                total_minutes=subj_total,
                minutes_7d=subj_7d,
                minutes_30d=subj_30d,
                sessions_count=len(subj_sessions),
                topics_total=len(subj.topics),
                topics_mastered=topics_mastered,
                topics=subj.topics,
                study_notes=subj.study_notes,
                resources=subj.resources,
            )
        )

    return StudiesSummaryResponse(
        total_minutes=total_minutes,
        minutes_today=minutes_today,
        minutes_7d=minutes_7d,
        minutes_30d=minutes_30d,
        days_studied_30d=days_studied_30d,
        total_sessions=len(sessions),
        total_topics=len(all_topics),
        mastered_topics=sum(1 for t in all_topics if t.status == "dominado"),
        review_topics=sum(1 for t in all_topics if t.status == "revisar"),
        areas=areas,
        subjects=subject_details,
        recent_sessions=sessions[:100],
    )


# ==================== MATÉRIAS ====================

@router.post(
    "/subjects",
    response_model=StudySubjectOut,
    status_code=status.HTTP_201_CREATED,
)
def create_subject(payload: StudySubjectCreate, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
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

    data = payload.model_dump()
    data["name"] = data["name"].strip()
    data["area"] = (data.get("area") or "Geral").strip()
    subject = models.Subject(**data)
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return subject


@router.get("/subjects", response_model=List[StudySubjectOut])
def list_subjects(db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    return (
        db.query(models.Subject)
        .order_by(models.Subject.is_pinned.desc(), models.Subject.name.asc())
        .all()
    )


@router.put("/subjects/{subject_id}", response_model=StudySubjectOut)
@router.patch("/subjects/{subject_id}", response_model=StudySubjectOut)
def update_subject(
    subject_id: int,
    payload: StudySubjectUpdate,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    subject = db.query(models.Subject).filter(models.Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if field in {"name", "area"} and isinstance(value, str):
            value = value.strip()
        setattr(subject, field, value)

    db.commit()
    db.refresh(subject)
    return subject


@router.delete("/subjects/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(subject_id: int, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    subject = db.query(models.Subject).filter(models.Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    db.delete(subject)
    db.commit()


# ==================== TÓPICOS / ASSUNTOS ====================

@router.post(
    "/subjects/{subject_id}/topics",
    response_model=StudyTopicResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_study_topic(
    subject_id: int,
    payload: StudyTopicCreate,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    if not db.query(models.Subject).filter(models.Subject.id == subject_id).first():
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    now = datetime.now()
    topic = models.StudyTopic(
        subject_id=subject_id,
        **payload.model_dump(),
        created_at=now,
        updated_at=now,
    )
    db.add(topic)
    db.commit()
    db.refresh(topic)
    return topic


@router.patch("/studies/topics/{topic_id}", response_model=StudyTopicResponse)
def update_study_topic(
    topic_id: int,
    payload: StudyTopicUpdate,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    topic = db.query(models.StudyTopic).filter(models.StudyTopic.id == topic_id).first()
    if not topic:
        raise HTTPException(status_code=404, detail="Tópico não encontrado.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(topic, field, value)
    topic.updated_at = datetime.now()
    db.commit()
    db.refresh(topic)
    return topic


@router.delete("/studies/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_study_topic(topic_id: int, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    topic = db.query(models.StudyTopic).filter(models.StudyTopic.id == topic_id).first()
    if not topic:
        raise HTTPException(status_code=404, detail="Tópico não encontrado.")
    db.delete(topic)
    db.commit()


# ==================== CADERNO / RESUMOS ====================

@router.post(
    "/subjects/{subject_id}/notes",
    response_model=StudyNoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_study_note(
    subject_id: int,
    payload: StudyNoteCreate,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    if not db.query(models.Subject).filter(models.Subject.id == subject_id).first():
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    now = datetime.now()
    note = models.StudyNote(
        subject_id=subject_id,
        **payload.model_dump(),
        created_at=now,
        updated_at=now,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@router.patch("/studies/notes/{note_id}", response_model=StudyNoteResponse)
def update_study_note(
    note_id: int,
    payload: StudyNoteUpdate,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    note = db.query(models.StudyNote).filter(models.StudyNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Resumo não encontrado.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(note, field, value)
    note.updated_at = datetime.now()
    db.commit()
    db.refresh(note)
    return note


@router.delete("/studies/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_study_note(note_id: int, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    note = db.query(models.StudyNote).filter(models.StudyNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Resumo não encontrado.")
    db.delete(note)
    db.commit()


# ==================== MATERIAIS & LINKS ====================

@router.post(
    "/subjects/{subject_id}/resources",
    response_model=StudyResourceResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_study_resource(
    subject_id: int,
    payload: StudyResourceCreate,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    if not db.query(models.Subject).filter(models.Subject.id == subject_id).first():
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    res = models.StudyResource(
        subject_id=subject_id,
        **payload.model_dump(),
        created_at=datetime.now(),
    )
    db.add(res)
    db.commit()
    db.refresh(res)
    return res


@router.patch("/studies/resources/{resource_id}", response_model=StudyResourceResponse)
def update_study_resource(
    resource_id: int,
    payload: StudyResourceUpdate,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    res = db.query(models.StudyResource).filter(models.StudyResource.id == resource_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Material não encontrado.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(res, field, value)
    db.commit()
    db.refresh(res)
    return res


@router.delete("/studies/resources/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_study_resource(resource_id: int, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    res = db.query(models.StudyResource).filter(models.StudyResource.id == resource_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Material não encontrado.")
    db.delete(res)
    db.commit()


# ==================== SESSÕES DE ESTUDO ====================

@router.post(
    "/sessions",
    response_model=StudySessionOut,
    status_code=status.HTTP_201_CREATED,
)
def create_study_session(
    payload: StudySessionCreateIn,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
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


@router.get("/sessions", response_model=List[StudySessionOut])
def list_study_sessions(
    subject_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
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
    _ensure_studies_schema(db)
    session = (
        db.query(models.StudySession)
        .filter(models.StudySession.id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Sessão não encontrada.")

    db.delete(session)
    db.commit()