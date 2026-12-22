import json
import threading
from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models_media import MediaItem

router = APIRouter(prefix="/api/media", tags=["Media"])

_SCHEMA_LOCK = threading.Lock()
_MEDIA_TABLES_READY = False

MediaType = Literal[
    "serie", "filme", "anime", "manga", "hq",
    "livro", "album", "musica", "jogo", "podcast", "outro",
]
MediaStatus = Literal[
    "quero", "andamento", "concluido", "pausado", "dropado", "revisitar",
]

VALID_TYPES = {
    "serie", "filme", "anime", "manga", "hq",
    "livro", "album", "musica", "jogo", "podcast", "outro",
}
VALID_STATUS = {
    "quero", "andamento", "concluido", "pausado", "dropado", "revisitar",
}

DEFAULT_UNIT_BY_TYPE = {
    "serie": "ep",
    "anime": "ep",
    "manga": "cap",
    "hq": "ed",
    "livro": "pag",
    "album": "faixa",
    "musica": "faixa",
    "podcast": "ep",
    "jogo": "%",
    "filme": "min",
    "outro": "un",
}

TYPE_LABELS = {
    "serie": "Série",
    "filme": "Filme",
    "anime": "Anime",
    "manga": "Mangá",
    "hq": "HQ",
    "livro": "Livro",
    "album": "Álbum",
    "musica": "Música",
    "jogo": "Jogo",
    "podcast": "Podcast",
    "outro": "Outro",
}

STATUS_LABELS = {
    "quero": "Quero ver/ler",
    "andamento": "Em andamento",
    "concluido": "Concluído",
    "pausado": "Pausado",
    "dropado": "Parei",
    "revisitar": "Revisitar",
}

MEDIA_IMPORT_TEMPLATE = {
    "items": [
        {
            "title": "Nome da Série",
            "media_type": "serie",
            "status": "andamento",
            "creator": "Criador / Showrunner",
            "release_year": 2024,
            "genre": "Drama, Sci-Fi",
            "platform": "Streaming",
            "progress_current": 4,
            "progress_total": 10,
            "progress_unit": "ep",
            "rating": 8.5,
            "is_favorite": False,
            "link": "https://exemplo.com",
            "cover_url": None,
            "started_date": "2026-12-01",
            "finished_date": None,
            "notes": "Retomar no episódio 5."
        },
        {
            "title": "Nome do Mangá",
            "media_type": "manga",
            "status": "quero",
            "creator": "Autor",
            "release_year": 2020,
            "genre": "Ação, Fantasia",
            "platform": "App / Físico",
            "progress_current": 0,
            "progress_total": 120,
            "progress_unit": "cap",
            "rating": None,
            "is_favorite": False,
            "notes": "Indicação."
        },
        {
            "title": "Nome do Álbum",
            "media_type": "album",
            "status": "concluido",
            "creator": "Artista / Banda",
            "release_year": 2023,
            "genre": "Rock",
            "platform": "Spotify",
            "progress_current": 12,
            "progress_total": 12,
            "progress_unit": "faixa",
            "rating": 9.0,
            "is_favorite": True,
            "finished_date": "2026-12-15",
            "notes": "Faixas destaque: 3 e 8."
        }
    ]
}

MEDIA_IMPORT_FIELD_DOCS = {
    "media_type": sorted(VALID_TYPES),
    "status": sorted(VALID_STATUS),
    "datas (started_date, finished_date)": "YYYY-MM-DD ou null",
    "rating": "Número de 0 a 10 (ou null)",
    "progress_unit": "Opcional (padrão automático por media_type: ep, cap, ed, pag, faixa, min, %)",
    "obs": "Itens com o mesmo par (media_type, title) já existente são ignorados na importação.",
}


def _ensure_tables(db: Session) -> None:
    global _MEDIA_TABLES_READY
    if _MEDIA_TABLES_READY:
        return
    with _SCHEMA_LOCK:
        if _MEDIA_TABLES_READY:
            return
        MediaItem.__table__.create(bind=db.get_bind(), checkfirst=True)
        _MEDIA_TABLES_READY = True


def _clean_str(val: Any, max_len: int) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    return s[:max_len] if s else None


def _parse_date(val: Any) -> Optional[date]:
    if not val:
        return None
    if isinstance(val, date) and not isinstance(val, datetime):
        return val
    try:
        return date.fromisoformat(str(val).strip()[:10])
    except ValueError:
        return None


def _parse_opt_int(val: Any, minimum: int = 1, maximum: int = 999999) -> Optional[int]:
    if val is None or val == "":
        return None
    try:
        n = int(float(val))
    except (ValueError, TypeError):
        return None
    if n < minimum:
        return None
    return min(n, maximum)


def _parse_opt_float(val: Any, minimum: float = 0.0, maximum: float = 10.0) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        n = float(str(val).replace(",", "."))
    except (ValueError, TypeError):
        return None
    return round(max(minimum, min(maximum, n)), 2)


def _clean_choice(val: Any, allowed: set[str], default: str) -> str:
    if not val:
        return default
    norm = str(val).strip().lower()
    return norm if norm in allowed else default


# ==================== SCHEMAS ====================

class MediaCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    media_type: MediaType = "serie"
    status: MediaStatus = "quero"
    creator: Optional[str] = Field(default=None, max_length=160)
    release_year: Optional[int] = Field(default=None, ge=1800, le=2100)
    genre: Optional[str] = Field(default=None, max_length=120)
    platform: Optional[str] = Field(default=None, max_length=80)
    progress_current: int = Field(default=0, ge=0, le=999999)
    progress_total: Optional[int] = Field(default=None, ge=1, le=999999)
    progress_unit: Optional[str] = Field(default=None, max_length=20)
    rating: Optional[float] = Field(default=None, ge=0, le=10)
    is_favorite: bool = False
    link: Optional[str] = Field(default=None, max_length=500)
    cover_url: Optional[str] = Field(default=None, max_length=500)
    started_date: Optional[date] = None
    finished_date: Optional[date] = None
    notes: Optional[str] = None


class MediaUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    media_type: Optional[MediaType] = None
    status: Optional[MediaStatus] = None
    creator: Optional[str] = Field(default=None, max_length=160)
    release_year: Optional[int] = Field(default=None, ge=1800, le=2100)
    genre: Optional[str] = Field(default=None, max_length=120)
    platform: Optional[str] = Field(default=None, max_length=80)
    progress_current: Optional[int] = Field(default=None, ge=0, le=999999)
    progress_total: Optional[int] = Field(default=None, ge=1, le=999999)
    progress_unit: Optional[str] = Field(default=None, max_length=20)
    rating: Optional[float] = Field(default=None, ge=0, le=10)
    is_favorite: Optional[bool] = None
    link: Optional[str] = Field(default=None, max_length=500)
    cover_url: Optional[str] = Field(default=None, max_length=500)
    started_date: Optional[date] = None
    finished_date: Optional[date] = None
    notes: Optional[str] = None


class MediaProgressIn(BaseModel):
    delta: Optional[int] = None
    value: Optional[int] = Field(default=None, ge=0, le=999999)


class MediaImportIn(BaseModel):
    data: Union[Dict[str, Any], List[Dict[str, Any]]]


class MediaResponse(BaseModel):
    id: int
    title: str
    media_type: str
    status: str
    creator: Optional[str] = None
    release_year: Optional[int] = None
    genre: Optional[str] = None
    platform: Optional[str] = None
    progress_current: int
    progress_total: Optional[int] = None
    progress_unit: str
    rating: Optional[float] = None
    is_favorite: bool
    link: Optional[str] = None
    cover_url: Optional[str] = None
    started_date: Optional[date] = None
    finished_date: Optional[date] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ==================== ROTAS: RESUMO, TEMPLATE, IMPORT/EXPORT ====================

@router.get("/summary")
def get_media_summary(db: Session = Depends(get_db)):
    _ensure_tables(db)
    items = (
        db.query(MediaItem)
        .order_by(MediaItem.is_favorite.desc(), MediaItem.updated_at.desc(), MediaItem.id.desc())
        .all()
    )

    by_status: Dict[str, int] = {k: 0 for k in VALID_STATUS}
    by_type: Dict[str, int] = {k: 0 for k in VALID_TYPES}
    genres_set = set()
    ratings = []
    favorites = 0

    for item in items:
        by_status[item.status] = by_status.get(item.status, 0) + 1
        by_type[item.media_type] = by_type.get(item.media_type, 0) + 1
        if item.is_favorite:
            favorites += 1
        if item.rating is not None:
            ratings.append(item.rating)
        if item.genre:
            for g in item.genre.split(","):
                g_clean = g.strip()
                if g_clean:
                    genres_set.add(g_clean)

    return {
        "total": len(items),
        "favorites_count": favorites,
        "avg_rating": round(sum(ratings) / len(ratings), 2) if ratings else None,
        "by_status": by_status,
        "by_type": by_type,
        "genres": sorted(genres_set, key=str.lower),
        "items": [MediaResponse.model_validate(i).model_dump(mode="json") for i in items],
    }


@router.get("/template")
def get_media_template():
    return {
        "fields": MEDIA_IMPORT_FIELD_DOCS,
        "example": MEDIA_IMPORT_TEMPLATE,
    }


@router.post("/import")
def import_media_json(payload: MediaImportIn, db: Session = Depends(get_db)):
    _ensure_tables(db)
    raw = payload.data
    if isinstance(raw, list):
        rows = raw
    elif isinstance(raw, dict) and isinstance(raw.get("items"), list):
        rows = raw["items"]
    elif isinstance(raw, dict) and raw.get("title"):
        rows = [raw]
    else:
        raise HTTPException(
            status_code=400,
            detail="Envie um objeto com 'items': [...], uma lista de itens ou um objeto único com 'title'.",
        )

    existing_keys = {
        (m.media_type, m.title.strip().lower())
        for m in db.query(MediaItem.media_type, MediaItem.title).all()
    }

    now = datetime.now()
    added = 0
    skipped = 0

    for row in rows:
        if not isinstance(row, dict):
            continue
        title = _clean_str(row.get("title"), 200)
        if not title:
            continue

        m_type = _clean_choice(row.get("media_type"), VALID_TYPES, "outro")
        key = (m_type, title.lower())
        if key in existing_keys:
            skipped += 1
            continue

        m_status = _clean_choice(row.get("status"), VALID_STATUS, "quero")
        prog_total = _parse_opt_int(row.get("progress_total"), minimum=1)
        prog_cur = _parse_opt_int(row.get("progress_current"), minimum=0) or 0
        if m_status == "concluido" and prog_total and prog_cur == 0:
            prog_cur = prog_total

        unit = _clean_str(row.get("progress_unit"), 20) or DEFAULT_UNIT_BY_TYPE.get(m_type, "un")

        db.add(
            MediaItem(
                title=title,
                media_type=m_type,
                status=m_status,
                creator=_clean_str(row.get("creator"), 160),
                release_year=_parse_opt_int(row.get("release_year"), minimum=1800, maximum=2100),
                genre=_clean_str(row.get("genre"), 120),
                platform=_clean_str(row.get("platform"), 80),
                progress_current=prog_cur,
                progress_total=prog_total,
                progress_unit=unit,
                rating=_parse_opt_float(row.get("rating"), 0.0, 10.0),
                is_favorite=bool(row.get("is_favorite", False)),
                link=_clean_str(row.get("link"), 500),
                cover_url=_clean_str(row.get("cover_url"), 500),
                started_date=_parse_date(row.get("started_date")),
                finished_date=_parse_date(row.get("finished_date")),
                notes=(str(row["notes"]).strip() if row.get("notes") else None),
                created_at=now,
                updated_at=now,
            )
        )
        existing_keys.add(key)
        added += 1

    db.commit()
    return {"ok": True, "added": added, "skipped": skipped}


@router.get("/export")
def export_media(
    fmt: Literal["json", "md"] = Query(default="json"),
    db: Session = Depends(get_db),
):
    _ensure_tables(db)
    items = (
        db.query(MediaItem)
        .order_by(MediaItem.media_type.asc(), MediaItem.status.asc(), MediaItem.title.asc())
        .all()
    )

    if fmt == "json":
        payload = {
            "exported_at": datetime.now().isoformat(timespec="seconds"),
            "items": [
                {
                    "title": i.title,
                    "media_type": i.media_type,
                    "status": i.status,
                    "creator": i.creator,
                    "release_year": i.release_year,
                    "genre": i.genre,
                    "platform": i.platform,
                    "progress_current": i.progress_current,
                    "progress_total": i.progress_total,
                    "progress_unit": i.progress_unit,
                    "rating": i.rating,
                    "is_favorite": i.is_favorite,
                    "link": i.link,
                    "cover_url": i.cover_url,
                    "started_date": i.started_date.isoformat() if i.started_date else None,
                    "finished_date": i.finished_date.isoformat() if i.finished_date else None,
                    "notes": i.notes,
                }
                for i in items
            ],
        }
        return Response(
            content=json.dumps(payload, ensure_ascii=False, indent=2),
            media_type="application/json; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="biblioteca_midia.json"'},
        )

    lines = ["# Biblioteca de Mídia", ""]
    grouped: Dict[str, List[MediaItem]] = {}
    for i in items:
        grouped.setdefault(i.media_type, []).append(i)

    for m_type, group in grouped.items():
        lines.append(f"## {TYPE_LABELS.get(m_type, m_type)}")
        lines.append("")
        for i in group:
            fav = " ★" if i.is_favorite else ""
            creator = f" — {i.creator}" if i.creator else ""
            year = f" ({i.release_year})" if i.release_year else ""
            prog = (
                f" · {i.progress_current}/{i.progress_total} {i.progress_unit}"
                if i.progress_total
                else (f" · {i.progress_current} {i.progress_unit}" if i.progress_current else "")
            )
            rating = f" · Nota: {i.rating:g}/10" if i.rating is not None else ""
            st = STATUS_LABELS.get(i.status, i.status)
            lines.append(f"- **[{st}] {i.title}{fav}**{creator}{year}{prog}{rating}")
            if i.notes:
                lines.append(f"  - {i.notes}")
        lines.append("")

    return Response(
        content="\n".join(lines),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="biblioteca_midia.md"'},
    )


# ==================== ROTAS: CRUD ====================

@router.get("", response_model=List[MediaResponse])
def list_media(
    media_type: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    favorites_only: bool = False,
    db: Session = Depends(get_db),
):
    _ensure_tables(db)
    q = db.query(MediaItem)
    if media_type:
        q = q.filter(MediaItem.media_type == media_type)
    if status_filter:
        q = q.filter(MediaItem.status == status_filter)
    if favorites_only:
        q = q.filter(MediaItem.is_favorite.is_(True))
    return q.order_by(MediaItem.is_favorite.desc(), MediaItem.updated_at.desc(), MediaItem.id.desc()).all()


@router.post("", response_model=MediaResponse, status_code=status.HTTP_201_CREATED)
def create_media(payload: MediaCreate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    data = payload.model_dump()
    data["title"] = data["title"].strip()
    data["progress_unit"] = (data.get("progress_unit") or "").strip() or DEFAULT_UNIT_BY_TYPE.get(
        data["media_type"], "un"
    )

    today = date.today()
    if data["status"] == "andamento" and not data["started_date"]:
        data["started_date"] = today
    elif data["status"] == "concluido":
        if not data["finished_date"]:
            data["finished_date"] = today
        if data["progress_total"] and data["progress_current"] == 0:
            data["progress_current"] = data["progress_total"]

    now = datetime.now()
    item = MediaItem(**data, created_at=now, updated_at=now)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.patch("/{item_id}", response_model=MediaResponse)
def update_media(item_id: int, payload: MediaUpdate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(MediaItem).filter(MediaItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item não encontrado.")

    data = payload.model_dump(exclude_unset=True)
    prev_status = item.status
    for k, v in data.items():
        if k == "title" and isinstance(v, str):
            v = v.strip()
        elif k == "progress_unit":
            v = (v or "").strip() or DEFAULT_UNIT_BY_TYPE.get(data.get("media_type", item.media_type), "un")
        setattr(item, k, v)

    today = date.today()
    if "status" in data and data["status"] != prev_status:
        if data["status"] == "andamento" and not item.started_date:
            item.started_date = today
        elif data["status"] == "concluido":
            if not item.finished_date:
                item.finished_date = today
            if item.progress_total and (item.progress_current or 0) < item.progress_total and "progress_current" not in data:
                item.progress_current = item.progress_total

    item.updated_at = datetime.now()
    db.commit()
    db.refresh(item)
    return item


@router.post("/{item_id}/progress", response_model=MediaResponse)
def update_media_progress(item_id: int, payload: MediaProgressIn, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(MediaItem).filter(MediaItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item não encontrado.")

    if payload.value is not None:
        next_val = payload.value
    elif payload.delta is not None:
        next_val = (item.progress_current or 0) + payload.delta
    else:
        raise HTTPException(status_code=400, detail="Informe 'delta' ou 'value'.")

    next_val = max(0, next_val)
    if item.progress_total is not None:
        next_val = min(next_val, item.progress_total)

    item.progress_current = next_val
    today = date.today()

    if item.status == "quero" and next_val > 0:
        item.status = "andamento"
        if not item.started_date:
            item.started_date = today

    if item.progress_total is not None and next_val >= item.progress_total and item.status not in {"dropado", "revisitar"}:
        item.status = "concluido"
        if not item.finished_date:
            item.finished_date = today

    item.updated_at = datetime.now()
    db.commit()
    db.refresh(item)
    return item


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_media(item_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(MediaItem).filter(MediaItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item não encontrado.")
    db.delete(item)
    db.commit()
