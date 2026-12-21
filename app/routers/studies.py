import json
import re
import threading
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session, joinedload

from app import models
from app.database import get_db
from app.models_studies import StudyBlocker, StudyCard

router = APIRouter(prefix="/api", tags=["Studies"])

_SCHEMA_LOCK = threading.Lock()
_STUDIES_SCHEMA_CHECKED = False

VALID_COLORS = {"violet", "sage", "sky", "rose", "coral", "amber", "neutral"}
VALID_TOPIC_STATUS = {"a_estudar", "estudando", "revisar", "dominado"}
VALID_PRIORITIES = {"baixa", "media", "alta"}
VALID_RESOURCE_STATUS = {"fila", "ativo", "concluido"}
VALID_BLOCKER_STATUS = {"aberto", "destravado"}

STUDY_IMPORT_TEMPLATE = {
    "name": "Python Backend",
    "area": "Programação",
    "color": "violet",
    "description": "Fundamentos, estruturas de dados, orientação a objetos e FastAPI.",
    "target_minutes_per_week": 0,
    "is_pinned": True,
    "topics": [
        {
            "title": "List Comprehension e Geradores",
            "module_name": "Estruturas de Dados",
            "status": "estudando",
            "priority": "alta",
            "notes": "Praticar quando usar generator expression vs lista."
        }
    ],
    "cards": [
        {
            "front": "Qual a diferença prática entre list comprehension e generator expression em Python?",
            "back": "List comprehension cria toda a lista imediatamente em memória; generator expression calcula cada item sob demanda (lazy), economizando memória.",
            "example": "Lista: [x*2 for x in range(1000)] | Gerador: (x*2 for x in range(1000))",
            "tag": "Estruturas de Dados"
        }
    ],
    "blockers": [
        {
            "title": "Mutação acidental ao usar lista como valor padrão de parâmetro",
            "symptom": "def add(item, lista=[]): os itens ficam acumulando entre chamadas.",
            "resolution": "Usar None como padrão e inicializar dentro da função: lista = [] if lista is None else lista.",
            "status": "aberto"
        }
    ],
    "resources": [
        {
            "title": "Documentação Oficial do Python",
            "resource_type": "Documentação",
            "url": "https://docs.python.org/pt-br/3/",
            "status": "ativo",
            "notes": "Referência principal"
        }
    ]
}

STUDY_IMPORT_FIELD_DOCS = {
    "color (matéria)": ["violet", "sage", "sky", "rose", "coral", "amber", "neutral"],
    "topics[].status": ["a_estudar", "estudando", "revisar", "dominado"],
    "topics[].priority": ["baixa", "media", "alta"],
    "cards[]": "front (pergunta/conceito), back (resposta), example (opcional), tag (opcional)",
    "blockers[].status": ["aberto", "destravado"],
    "resources[].status": ["fila", "ativo", "concluido"],
    "obs": "Se a matéria já existir (mesmo nome ou selecionada no destino), importa apenas tópicos, flashcards, travas e materiais novos sem duplicar.",
}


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
        StudyCard.__table__.create(bind=engine, checkfirst=True)
        StudyBlocker.__table__.create(bind=engine, checkfirst=True)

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


def _slugify(val: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", (val or "").strip().lower()).strip("_")
    return slug or "estudo"


def _clean_choice(val: Any, allowed: set[str], default: str) -> str:
    if not val:
        return default
    norm = str(val).strip().lower()
    return norm if norm in allowed else default


def _compute_streak(study_dates: set[date], today: date) -> int:
    if not study_dates:
        return 0
    cursor = today if today in study_dates else (today - timedelta(days=1))
    if cursor not in study_dates:
        return 0
    streak = 0
    while cursor in study_dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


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


class StudyCardCreate(BaseModel):
    front: str = Field(..., min_length=1)
    back: str = Field(..., min_length=1)
    example: Optional[str] = None
    tag: Optional[str] = Field(default=None, max_length=80)


class StudyCardUpdate(BaseModel):
    front: Optional[str] = Field(default=None, min_length=1)
    back: Optional[str] = Field(default=None, min_length=1)
    example: Optional[str] = None
    tag: Optional[str] = Field(default=None, max_length=80)
    next_review_date: Optional[date] = None


class StudyCardReviewIn(BaseModel):
    rating: Literal["again", "hard", "good", "easy"]


class StudyCardResponse(BaseModel):
    id: int
    subject_id: int
    subject_name: Optional[str] = None
    subject_color: Optional[str] = None
    front: str
    back: str
    example: Optional[str] = None
    tag: Optional[str] = None
    ease_factor: float
    interval_days: int
    repetitions: int
    lapses: int
    next_review_date: date
    last_reviewed_at: Optional[datetime] = None
    is_due: bool = False
    created_at: datetime


class StudyBlockerCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    symptom: Optional[str] = None
    resolution: Optional[str] = None
    status: Literal["aberto", "destravado"] = "aberto"


class StudyBlockerUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    symptom: Optional[str] = None
    resolution: Optional[str] = None
    status: Optional[Literal["aberto", "destravado"]] = None


class StudyBlockerResponse(BaseModel):
    id: int
    subject_id: int
    title: str
    symptom: Optional[str] = None
    resolution: Optional[str] = None
    status: str
    resolved_at: Optional[datetime] = None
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
    cards_total: int = 0
    due_cards_count: int = 0
    open_blockers_count: int = 0
    topics: List[StudyTopicResponse] = Field(default_factory=list)
    cards: List[StudyCardResponse] = Field(default_factory=list)
    blockers: List[StudyBlockerResponse] = Field(default_factory=list)
    resources: List[StudyResourceResponse] = Field(default_factory=list)


class StudiesSummaryResponse(BaseModel):
    total_minutes: int
    minutes_today: int
    minutes_7d: int
    minutes_30d: int
    days_studied_30d: int
    streak_days: int
    total_sessions: int
    total_topics: int
    mastered_topics: int
    review_topics: int
    total_cards: int
    due_cards_count: int
    open_blockers_count: int
    areas: List[str]
    daily_minutes: Dict[str, int]
    due_cards: List[StudyCardResponse]
    subjects: List[StudySubjectDetail]
    recent_sessions: List[StudySessionOut]


class StudyImportRequest(BaseModel):
    data: Dict[str, Any]
    target_subject_id: Optional[int] = None
    merge_by_name: bool = True


def _serialize_card(c: StudyCard, today: date, subj_map: Dict[int, models.Subject]) -> StudyCardResponse:
    subj = subj_map.get(c.subject_id)
    return StudyCardResponse(
        id=c.id,
        subject_id=c.subject_id,
        subject_name=subj.name if subj else None,
        subject_color=(subj.color or "violet") if subj else "violet",
        front=c.front,
        back=c.back,
        example=c.example,
        tag=c.tag,
        ease_factor=round(c.ease_factor or 2.5, 2),
        interval_days=c.interval_days or 0,
        repetitions=c.repetitions or 0,
        lapses=c.lapses or 0,
        next_review_date=c.next_review_date,
        last_reviewed_at=c.last_reviewed_at,
        is_due=(c.next_review_date <= today),
        created_at=c.created_at,
    )


# ==================== RESUMO COMPLETO ====================

@router.get("/studies/summary", response_model=StudiesSummaryResponse)
def get_studies_summary(db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    today = date.today()
    cut_7 = today - timedelta(days=6)
    cut_30 = today - timedelta(days=29)
    cut_heat = today - timedelta(days=98)

    subjects = (
        db.query(models.Subject)
        .options(
            joinedload(models.Subject.topics),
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
    cards = (
        db.query(StudyCard)
        .order_by(StudyCard.next_review_date.asc(), StudyCard.id.desc())
        .all()
    )
    blockers = (
        db.query(StudyBlocker)
        .order_by(StudyBlocker.status.asc(), StudyBlocker.updated_at.desc())
        .all()
    )

    subj_map = {s.id: s for s in subjects}

    cards_by_subj: Dict[int, List[StudyCardResponse]] = {}
    all_due_cards: List[StudyCardResponse] = []
    for c in cards:
        sc = _serialize_card(c, today, subj_map)
        cards_by_subj.setdefault(c.subject_id, []).append(sc)
        if sc.is_due:
            all_due_cards.append(sc)

    blockers_by_subj: Dict[int, List[StudyBlocker]] = {}
    for b in blockers:
        blockers_by_subj.setdefault(b.subject_id, []).append(b)

    total_minutes = sum(s.duration_minutes for s in sessions)
    minutes_today = sum(s.duration_minutes for s in sessions if s.study_date == today)
    minutes_7d = sum(s.duration_minutes for s in sessions if s.study_date >= cut_7)
    minutes_30d = sum(s.duration_minutes for s in sessions if s.study_date >= cut_30)
    days_studied_30d = len({s.study_date for s in sessions if s.study_date >= cut_30})
    streak_days = _compute_streak({s.study_date for s in sessions if s.duration_minutes > 0}, today)

    daily_minutes: Dict[str, int] = {}
    for s in sessions:
        if s.study_date >= cut_heat:
            iso = s.study_date.isoformat()
            daily_minutes[iso] = daily_minutes.get(iso, 0) + s.duration_minutes

    all_topics = [t for subj in subjects for t in subj.topics]
    areas = sorted({(subj.area or "Geral").strip() for subj in subjects if subj.area})

    subject_details: List[StudySubjectDetail] = []
    for subj in subjects:
        subj_sessions = [s for s in sessions if s.subject_id == subj.id]
        subj_cards = cards_by_subj.get(subj.id, [])
        subj_blockers = blockers_by_subj.get(subj.id, [])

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
                total_minutes=sum(s.duration_minutes for s in subj_sessions),
                minutes_7d=sum(s.duration_minutes for s in subj_sessions if s.study_date >= cut_7),
                minutes_30d=sum(s.duration_minutes for s in subj_sessions if s.study_date >= cut_30),
                sessions_count=len(subj_sessions),
                topics_total=len(subj.topics),
                topics_mastered=sum(1 for t in subj.topics if t.status == "dominado"),
                cards_total=len(subj_cards),
                due_cards_count=sum(1 for c in subj_cards if c.is_due),
                open_blockers_count=sum(1 for b in subj_blockers if b.status == "aberto"),
                topics=subj.topics,
                cards=subj_cards,
                blockers=subj_blockers,
                resources=subj.resources,
            )
        )

    return StudiesSummaryResponse(
        total_minutes=total_minutes,
        minutes_today=minutes_today,
        minutes_7d=minutes_7d,
        minutes_30d=minutes_30d,
        days_studied_30d=days_studied_30d,
        streak_days=streak_days,
        total_sessions=len(sessions),
        total_topics=len(all_topics),
        mastered_topics=sum(1 for t in all_topics if t.status == "dominado"),
        review_topics=sum(1 for t in all_topics if t.status == "revisar"),
        total_cards=len(cards),
        due_cards_count=len(all_due_cards),
        open_blockers_count=sum(1 for b in blockers if b.status == "aberto"),
        areas=areas,
        daily_minutes=daily_minutes,
        due_cards=all_due_cards,
        subjects=subject_details,
        recent_sessions=sessions[:120],
    )


# ==================== IMPORTAÇÃO, EXPORTAÇÃO & MODELO ====================

@router.get("/studies/template")
def get_study_import_template():
    return {
        "fields": STUDY_IMPORT_FIELD_DOCS,
        "example": STUDY_IMPORT_TEMPLATE,
    }


@router.post("/studies/import")
def import_study_json(payload: StudyImportRequest, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    raw = payload.data
    if not isinstance(raw, dict):
        raise HTTPException(status_code=400, detail="O JSON precisa ser um objeto com os dados da matéria.")

    now = datetime.now()
    today = date.today()
    subj: Optional[models.Subject] = None
    created_subject = False

    if payload.target_subject_id:
        subj = (
            db.query(models.Subject)
            .options(joinedload(models.Subject.topics), joinedload(models.Subject.resources))
            .filter(models.Subject.id == payload.target_subject_id)
            .first()
        )
        if not subj:
            raise HTTPException(status_code=404, detail="Matéria de destino não encontrada.")
    else:
        name = str(raw.get("name") or "").strip()[:120]
        if not name:
            raise HTTPException(status_code=400, detail="O campo obrigatório 'name' está vazio no JSON.")
        if payload.merge_by_name:
            subj = (
                db.query(models.Subject)
                .options(joinedload(models.Subject.topics), joinedload(models.Subject.resources))
                .filter(models.Subject.name.ilike(name))
                .first()
            )
        if not subj:
            subj = models.Subject(
                name=name,
                area=(str(raw.get("area") or "Geral").strip()[:80] or "Geral"),
                color=_clean_choice(raw.get("color"), VALID_COLORS, "violet"),
                description=(str(raw["description"]).strip()[:300] if raw.get("description") else None),
                target_minutes_per_week=max(0, int(raw.get("target_minutes_per_week") or 0)),
                is_pinned=bool(raw.get("is_pinned", False)),
                created_at=now,
            )
            db.add(subj)
            db.flush()
            created_subject = True

    existing_topics = {t.title.strip().lower() for t in (subj.topics or [])}
    existing_resources = {(r.title or "").strip().lower() for r in (subj.resources or [])}
    existing_cards = {
        c.front.strip().lower()
        for c in db.query(StudyCard.front).filter(StudyCard.subject_id == subj.id).all()
    }
    existing_blockers = {
        b.title.strip().lower()
        for b in db.query(StudyBlocker.title).filter(StudyBlocker.subject_id == subj.id).all()
    }

    added_topics = 0
    for tp in raw.get("topics") or []:
        if not isinstance(tp, dict):
            continue
        title = str(tp.get("title") or "").strip()[:200]
        if not title or title.lower() in existing_topics:
            continue
        db.add(
            models.StudyTopic(
                subject_id=subj.id,
                title=title,
                module_name=(str(tp["module_name"]).strip()[:100] if tp.get("module_name") else None),
                status=_clean_choice(tp.get("status"), VALID_TOPIC_STATUS, "a_estudar"),
                priority=_clean_choice(tp.get("priority"), VALID_PRIORITIES, "media"),
                notes=(str(tp["notes"]).strip() if tp.get("notes") else None),
                order_index=int(tp.get("order_index") or 0),
                created_at=now,
                updated_at=now,
            )
        )
        existing_topics.add(title.lower())
        added_topics += 1

    added_cards = 0
    for cd in raw.get("cards") or []:
        if not isinstance(cd, dict):
            continue
        front = str(cd.get("front") or "").strip()
        back = str(cd.get("back") or "").strip()
        if not front or not back or front.lower() in existing_cards:
            continue
        db.add(
            StudyCard(
                subject_id=subj.id,
                front=front,
                back=back,
                example=(str(cd["example"]).strip() if cd.get("example") else None),
                tag=(str(cd["tag"]).strip()[:80] if cd.get("tag") else None),
                next_review_date=today,
                created_at=now,
            )
        )
        existing_cards.add(front.lower())
        added_cards += 1

    added_blockers = 0
    for bl in raw.get("blockers") or []:
        if not isinstance(bl, dict):
            continue
        title = str(bl.get("title") or "").strip()[:200]
        if not title or title.lower() in existing_blockers:
            continue
        st = _clean_choice(bl.get("status"), VALID_BLOCKER_STATUS, "aberto")
        db.add(
            StudyBlocker(
                subject_id=subj.id,
                title=title,
                symptom=(str(bl["symptom"]).strip() if bl.get("symptom") else None),
                resolution=(str(bl["resolution"]).strip() if bl.get("resolution") else None),
                status=st,
                resolved_at=(now if st == "destravado" else None),
                created_at=now,
                updated_at=now,
            )
        )
        existing_blockers.add(title.lower())
        added_blockers += 1

    added_resources = 0
    for rs in raw.get("resources") or []:
        if not isinstance(rs, dict):
            continue
        title = str(rs.get("title") or "").strip()[:180]
        if not title or title.lower() in existing_resources:
            continue
        db.add(
            models.StudyResource(
                subject_id=subj.id,
                title=title,
                resource_type=(str(rs.get("resource_type") or "Link").strip()[:40] or "Link"),
                url=(str(rs["url"]).strip()[:500] if rs.get("url") else None),
                status=_clean_choice(rs.get("status"), VALID_RESOURCE_STATUS, "ativo"),
                notes=(str(rs["notes"]).strip()[:300] if rs.get("notes") else None),
                created_at=now,
            )
        )
        existing_resources.add(title.lower())
        added_resources += 1

    db.commit()
    return {
        "ok": True,
        "subject_id": subj.id,
        "subject_name": subj.name,
        "created_subject": created_subject,
        "added_topics": added_topics,
        "added_cards": added_cards,
        "added_blockers": added_blockers,
        "added_resources": added_resources,
    }


@router.get("/subjects/{subject_id}/export")
def export_subject(
    subject_id: int,
    fmt: Literal["json", "md"] = Query(default="json"),
    db: Session = Depends(get_db),
):
    _ensure_studies_schema(db)
    subj = (
        db.query(models.Subject)
        .options(joinedload(models.Subject.topics), joinedload(models.Subject.resources))
        .filter(models.Subject.id == subject_id)
        .first()
    )
    if not subj:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    cards = db.query(StudyCard).filter(StudyCard.subject_id == subject_id).order_by(StudyCard.id.asc()).all()
    blockers = db.query(StudyBlocker).filter(StudyBlocker.subject_id == subject_id).order_by(StudyBlocker.id.asc()).all()
    slug = _slugify(subj.name)

    if fmt == "json":
        data = {
            "name": subj.name,
            "area": subj.area or "Geral",
            "color": subj.color or "violet",
            "description": subj.description,
            "target_minutes_per_week": subj.target_minutes_per_week or 0,
            "is_pinned": bool(subj.is_pinned),
            "exported_at": datetime.now().isoformat(timespec="seconds"),
            "topics": [
                {
                    "title": t.title,
                    "module_name": t.module_name,
                    "status": t.status,
                    "priority": t.priority,
                    "notes": t.notes,
                }
                for t in subj.topics
            ],
            "cards": [
                {
                    "front": c.front,
                    "back": c.back,
                    "example": c.example,
                    "tag": c.tag,
                }
                for c in cards
            ],
            "blockers": [
                {
                    "title": b.title,
                    "symptom": b.symptom,
                    "resolution": b.resolution,
                    "status": b.status,
                }
                for b in blockers
            ],
            "resources": [
                {
                    "title": r.title,
                    "resource_type": r.resource_type,
                    "url": r.url,
                    "status": r.status,
                    "notes": r.notes,
                }
                for r in subj.resources
            ],
        }
        return Response(
            content=json.dumps(data, ensure_ascii=False, indent=2),
            media_type="application/json; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="estudo_{slug}.json"'},
        )

    lines = [
        f"# {subj.name}",
        "",
        f"- **Área:** {subj.area or 'Geral'}",
    ]
    if subj.description:
        lines.extend(["", subj.description])

    lines.extend(["", "## Trilha de Tópicos", ""])
    if subj.topics:
        for t in subj.topics:
            chk = "x" if t.status == "dominado" else " "
            mod = f"[{t.module_name}] " if t.module_name else ""
            lines.append(f"- [{chk}] {mod}**{t.title}** ({t.status})")
            if t.notes:
                lines.append(f"  - {t.notes}")
    else:
        lines.append("_Nenhum tópico registrado._")

    lines.extend(["", "## Cards de Revisão Ativa", ""])
    if cards:
        for idx, c in enumerate(cards, 1):
            tag = f" `[{c.tag}]`" if c.tag else ""
            lines.append(f"### {idx}. {c.front}{tag}")
            lines.append(f"**Resposta:** {c.back}")
            if c.example:
                lines.append(f"**Exemplo:** {c.example}")
            lines.append("")
    else:
        lines.append("_Nenhum card registrado._")

    lines.extend(["", "## Erros & Travas", ""])
    if blockers:
        for b in blockers:
            chk = "x" if b.status == "destravado" else " "
            lines.append(f"- [{chk}] **{b.title}**")
            if b.symptom:
                lines.append(f"  - Travou em: {b.symptom}")
            if b.resolution:
                lines.append(f"  - Solução: {b.resolution}")
    else:
        lines.append("_Nenhuma trava registrada._")

    lines.extend(["", "## Materiais", ""])
    if subj.resources:
        for r in subj.resources:
            lnk = f" — {r.url}" if r.url else ""
            lines.append(f"- **[{r.resource_type}] {r.title}** ({r.status}){lnk}")
    else:
        lines.append("_Nenhum material registrado._")

    return Response(
        content="\n".join(lines),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="estudo_{slug}.md"'},
    )


# ==================== MATÉRIAS ====================

@router.post("/subjects", response_model=StudySubjectOut, status_code=status.HTTP_201_CREATED)
def create_subject(payload: StudySubjectCreate, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    existing = (
        db.query(models.Subject)
        .filter(models.Subject.name.ilike(payload.name.strip()))
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Já existe uma matéria com esse nome.")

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
def update_subject(subject_id: int, payload: StudySubjectUpdate, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    subject = db.query(models.Subject).filter(models.Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    for field, value in payload.model_dump(exclude_unset=True).items():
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

    db.query(StudyCard).filter(StudyCard.subject_id == subject_id).delete()
    db.query(StudyBlocker).filter(StudyBlocker.subject_id == subject_id).delete()
    db.delete(subject)
    db.commit()


# ==================== FLASHCARDS (REVISÃO ATIVA) ====================

@router.post("/subjects/{subject_id}/cards", response_model=StudyCardResponse, status_code=status.HTTP_201_CREATED)
def create_study_card(subject_id: int, payload: StudyCardCreate, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    subj = db.query(models.Subject).filter(models.Subject.id == subject_id).first()
    if not subj:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    today = date.today()
    card = StudyCard(
        subject_id=subject_id,
        front=payload.front.strip(),
        back=payload.back.strip(),
        example=payload.example.strip() if payload.example else None,
        tag=payload.tag.strip()[:80] if payload.tag else None,
        next_review_date=today,
        created_at=datetime.now(),
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return _serialize_card(card, today, {subj.id: subj})


@router.patch("/studies/cards/{card_id}", response_model=StudyCardResponse)
def update_study_card(card_id: int, payload: StudyCardUpdate, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    card = db.query(StudyCard).filter(StudyCard.id == card_id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Card não encontrado.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        if isinstance(value, str):
            value = value.strip() or None
        setattr(card, field, value)

    db.commit()
    db.refresh(card)
    subj = db.query(models.Subject).filter(models.Subject.id == card.subject_id).first()
    return _serialize_card(card, date.today(), {subj.id: subj} if subj else {})


@router.post("/studies/cards/{card_id}/review", response_model=StudyCardResponse)
def review_study_card(card_id: int, payload: StudyCardReviewIn, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    card = db.query(StudyCard).filter(StudyCard.id == card_id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Card não encontrado.")

    today = date.today()
    ease = float(card.ease_factor or 2.5)
    interval = int(card.interval_days or 0)
    reps = int(card.repetitions or 0)

    if payload.rating == "again":
        card.repetitions = 0
        card.interval_days = 1
        card.lapses = int(card.lapses or 0) + 1
        card.ease_factor = round(max(1.3, ease - 0.2), 2)
        card.next_review_date = today + timedelta(days=1)
    elif payload.rating == "hard":
        next_int = 2 if interval <= 1 else max(interval + 1, round(interval * 1.2))
        card.repetitions = max(1, reps + 1)
        card.interval_days = next_int
        card.ease_factor = round(max(1.3, ease - 0.15), 2)
        card.next_review_date = today + timedelta(days=next_int)
    elif payload.rating == "good":
        if reps == 0:
            next_int = 3
        elif reps == 1:
            next_int = 7
        else:
            next_int = max(interval + 1, round(interval * ease))
        card.repetitions = reps + 1
        card.interval_days = next_int
        card.ease_factor = round(ease, 2)
        card.next_review_date = today + timedelta(days=next_int)
    else:  # easy
        if reps == 0:
            next_int = 7
        elif reps == 1:
            next_int = 14
        else:
            next_int = max(interval + 2, round(interval * ease * 1.3))
        card.repetitions = reps + 1
        card.interval_days = next_int
        card.ease_factor = round(min(3.0, ease + 0.15), 2)
        card.next_review_date = today + timedelta(days=next_int)

    card.last_reviewed_at = datetime.now()
    db.commit()
    db.refresh(card)
    subj = db.query(models.Subject).filter(models.Subject.id == card.subject_id).first()
    return _serialize_card(card, today, {subj.id: subj} if subj else {})


@router.delete("/studies/cards/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_study_card(card_id: int, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    card = db.query(StudyCard).filter(StudyCard.id == card_id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Card não encontrado.")
    db.delete(card)
    db.commit()


# ==================== BANCO DE ERROS & TRAVAS ====================

@router.post("/subjects/{subject_id}/blockers", response_model=StudyBlockerResponse, status_code=status.HTTP_201_CREATED)
def create_study_blocker(subject_id: int, payload: StudyBlockerCreate, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    if not db.query(models.Subject).filter(models.Subject.id == subject_id).first():
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    now = datetime.now()
    blocker = StudyBlocker(
        subject_id=subject_id,
        title=payload.title.strip(),
        symptom=payload.symptom.strip() if payload.symptom else None,
        resolution=payload.resolution.strip() if payload.resolution else None,
        status=payload.status,
        resolved_at=(now if payload.status == "destravado" else None),
        created_at=now,
        updated_at=now,
    )
    db.add(blocker)
    db.commit()
    db.refresh(blocker)
    return blocker


@router.patch("/studies/blockers/{blocker_id}", response_model=StudyBlockerResponse)
def update_study_blocker(blocker_id: int, payload: StudyBlockerUpdate, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    blocker = db.query(StudyBlocker).filter(StudyBlocker.id == blocker_id).first()
    if not blocker:
        raise HTTPException(status_code=404, detail="Trava não encontrada.")

    now = datetime.now()
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        if isinstance(value, str) and field != "status":
            value = value.strip() or None
        setattr(blocker, field, value)

    if "status" in data:
        blocker.resolved_at = now if data["status"] == "destravado" else None
    blocker.updated_at = now

    db.commit()
    db.refresh(blocker)
    return blocker


@router.delete("/studies/blockers/{blocker_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_study_blocker(blocker_id: int, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    blocker = db.query(StudyBlocker).filter(StudyBlocker.id == blocker_id).first()
    if not blocker:
        raise HTTPException(status_code=404, detail="Trava não encontrada.")
    db.delete(blocker)
    db.commit()


# ==================== TÓPICOS / ASSUNTOS ====================

@router.post("/subjects/{subject_id}/topics", response_model=StudyTopicResponse, status_code=status.HTTP_201_CREATED)
def create_study_topic(subject_id: int, payload: StudyTopicCreate, db: Session = Depends(get_db)):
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
def update_study_topic(topic_id: int, payload: StudyTopicUpdate, db: Session = Depends(get_db)):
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


# ==================== MATERIAIS & LINKS ====================

@router.post("/subjects/{subject_id}/resources", response_model=StudyResourceResponse, status_code=status.HTTP_201_CREATED)
def create_study_resource(subject_id: int, payload: StudyResourceCreate, db: Session = Depends(get_db)):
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
def update_study_resource(resource_id: int, payload: StudyResourceUpdate, db: Session = Depends(get_db)):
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

@router.post("/sessions", response_model=StudySessionOut, status_code=status.HTTP_201_CREATED)
def create_study_session(payload: StudySessionCreateIn, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    subject = db.query(models.Subject).filter(models.Subject.id == payload.subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Matéria não encontrada.")

    session = models.StudySession(**payload.model_dump())
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.get("/sessions", response_model=List[StudySessionOut])
def list_study_sessions(subject_id: Optional[int] = None, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    query = db.query(models.StudySession).options(joinedload(models.StudySession.subject))
    if subject_id is not None:
        query = query.filter(models.StudySession.subject_id == subject_id)
    return query.order_by(models.StudySession.study_date.desc(), models.StudySession.id.desc()).all()


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_study_session(session_id: int, db: Session = Depends(get_db)):
    _ensure_studies_schema(db)
    session = db.query(models.StudySession).filter(models.StudySession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sessão não encontrada.")
    db.delete(session)
    db.commit()
