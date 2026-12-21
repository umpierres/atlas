import json
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models_trips import (
    Trip,
    TripBooking,
    TripChecklistItem,
    TripExpense,
    TripItineraryItem,
    TripPlace,
)

router = APIRouter(prefix="/api/trips", tags=["Trips"])

_TRIPS_TABLES_READY = False

VALID_TRIP_STATUS = {"planejando", "confirmada", "em_andamento", "concluida", "cancelada"}
VALID_PERIODS = {"Manhã", "Tarde", "Noite", "Livre"}
VALID_BOOKING_TYPES = {"voo", "hospedagem", "transporte", "ingresso", "seguro", "outro"}
VALID_BOOKING_STATUS = {"pendente", "pago", "cancelado"}
VALID_EXPENSE_STATUS = {"previsto", "pago"}
VALID_PLACE_STATUS = {"quero_ir", "no_roteiro", "fui", "descartado"}

DEFAULT_CHECKLIST = [
    ("Documentos", "RG / CNH / Passaporte", 1, "Conferir validade"),
    ("Documentos", "Cartões e documento digital no celular", 1, None),
    ("Documentos", "Comprovantes de voo e hospedagem offline", 1, "Salvar em PDF"),
    ("Eletrônicos", "Carregador de celular + cabo", 1, None),
    ("Eletrônicos", "Power bank (carregador portátil)", 1, "Carregar antes de sair"),
    ("Eletrônicos", "Fones de ouvido", 1, None),
    ("Skincare & Higiene", "Gel de limpeza + Hidratante + Protetor solar", 1, "Levar em frascos menores se for bagagem de mão"),
    ("Skincare & Higiene", "Escova, pasta de dente e desodorante", 1, None),
    ("Skincare & Higiene", "Shampoo, condicionador e escova de cabelo", 1, None),
    ("Remédios", "Remédios de uso contínuo", 1, "Levar na bolsa de mão"),
    ("Remédios", "Analgésico, antialérgico e band-aid", 1, None),
    ("Roupas", "Roupas íntimas e meias extras", 1, None),
    ("Roupas", "Pijama e chinelo", 1, None),
    ("Roupas", "Casaco leve / roupa de chuva", 1, None),
    ("Antes de Sair", "Fazer check-in online", 1, "24h a 48h antes do voo"),
    ("Antes de Sair", "Conferir tomadas, janelas e lixo em casa", 1, None),
]

TRIP_IMPORT_TEMPLATE = {
    "title": "Viagem Exemplo",
    "destination": "Cidade / Região",
    "origin": "Porto Alegre - RS",
    "start_date": "2027-06-20",
    "end_date": "2027-06-25",
    "status": "planejando",
    "companions": "Amigos (4 pessoas)",
    "budget": 3500.0,
    "notes": "Notas gerais, clima, transporte local...",
    "itinerary_items": [
        {
            "day_number": 1,
            "item_date": "2027-06-20",
            "period": "Manhã",
            "start_time": "09:30",
            "title": "Check-in e caminhada pelo centro",
            "category": "Passeio",
            "location": "Centro Histórico",
            "link": "https://maps.google.com/...",
            "estimated_cost": 80.0,
            "is_done": False,
            "notes": "Levar protetor solar e água."
        }
    ],
    "bookings": [
        {
            "booking_type": "voo",
            "title": "Voo Ida POA → Destino",
            "provider": "LATAM",
            "booking_code": "ABC123",
            "start_date": "2027-06-20",
            "start_time": "06:15",
            "end_date": "2027-06-20",
            "end_time": "09:00",
            "location": "Aeroporto Salgado Filho",
            "cost": 1200.0,
            "split_people": 1,
            "status": "pago",
            "link": None,
            "notes": "Bagagem de mão 10kg."
        }
    ],
    "expenses": [
        {
            "title": "Jantar de boas-vindas",
            "category": "Alimentação",
            "amount": 240.0,
            "split_people": 4,
            "expense_date": "2027-06-20",
            "status": "previsto",
            "notes": "Dividido entre todos"
        }
    ],
    "checklist_items": [
        {
            "category": "Roupas",
            "title": "Tênis confortável para trilha",
            "quantity": 1,
            "is_checked": False,
            "notes": None
        }
    ],
    "places": [
        {
            "name": "Mirante Principal",
            "category": "Passeio",
            "status": "quero_ir",
            "address": "Bairro X",
            "link": "https://maps.google.com/...",
            "estimated_cost": 50.0,
            "notes": "Melhor ir no pôr do sol."
        }
    ]
}

TRIP_IMPORT_FIELD_DOCS = {
    "status (viagem)": ["planejando", "confirmada", "em_andamento", "concluida", "cancelada"],
    "datas (start_date, end_date, item_date, expense_date)": "YYYY-MM-DD ou null",
    "itinerary_items[].period": ["Manhã", "Tarde", "Noite", "Livre"],
    "bookings[].booking_type": ["voo", "hospedagem", "transporte", "ingresso", "seguro", "outro"],
    "bookings[].status": ["pendente", "pago", "cancelado"],
    "expenses[].status": ["previsto", "pago"],
    "places[].status": ["quero_ir", "no_roteiro", "fui", "descartado"],
    "obs": "Se a viagem já existir (mesmo título ou selecionada no destino), a importação adiciona apenas os itens novos de roteiro, reservas, gastos, mala e lugares sem duplicar.",
}


def _ensure_tables(db: Session) -> None:
    global _TRIPS_TABLES_READY
    if _TRIPS_TABLES_READY:
        return
    engine = db.get_bind()
    for model in (Trip, TripItineraryItem, TripBooking, TripExpense, TripChecklistItem, TripPlace):
        model.__table__.create(bind=engine, checkfirst=True)
    _TRIPS_TABLES_READY = True


def _trip_query(db: Session):
    return db.query(Trip).options(
        selectinload(Trip.itinerary_items),
        selectinload(Trip.bookings),
        selectinload(Trip.expenses),
        selectinload(Trip.checklist_items),
        selectinload(Trip.places),
    )



def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", (text or "").strip().lower()).strip("_")
    return slug or "viagem"


def _parse_date(val: Any) -> Optional[date]:
    if not val:
        return None
    if isinstance(val, date) and not isinstance(val, datetime):
        return val
    s = str(val).strip()
    if not s:
        return None
    try:
        return date.fromisoformat(s[:10])
    except ValueError:
        return None


def _parse_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        if isinstance(val, str):
            val = val.replace("R$", "").strip()
            if "," in val and "." in val:
                val = val.replace(".", "").replace(",", ".")
            elif "," in val:
                val = val.replace(",", ".")
        n = float(val)
        return n if n >= 0 else default
    except (ValueError, TypeError):
        return default


def _parse_int(val: Any, default: int = 1, minimum: int = 1, maximum: int = 999) -> int:
    if val is None or val == "":
        return default
    try:
        n = int(float(val))
        return max(minimum, min(maximum, n))
    except (ValueError, TypeError):
        return default


def _clean_choice(val: Any, allowed: set[str], default: str, case_sensitive: bool = False) -> str:
    if not val:
        return default
    s = str(val).strip()
    if case_sensitive:
        for opt in allowed:
            if opt.lower() == s.lower():
                return opt
        return default
    norm = s.lower()
    return norm if norm in allowed else default


def _clean_str(val: Any, max_len: int) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    return s[:max_len] if s else None


# ==================== SCHEMAS ====================

class TripCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    destination: str = Field(..., min_length=1, max_length=160)
    origin: Optional[str] = Field(default=None, max_length=120)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    status: Literal["planejando", "confirmada", "em_andamento", "concluida", "cancelada"] = "planejando"
    companions: Optional[str] = Field(default=None, max_length=200)
    budget: float = Field(default=0.0, ge=0)
    notes: Optional[str] = None


class TripUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    destination: Optional[str] = Field(default=None, min_length=1, max_length=160)
    origin: Optional[str] = Field(default=None, max_length=120)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    status: Optional[Literal["planejando", "confirmada", "em_andamento", "concluida", "cancelada"]] = None
    companions: Optional[str] = Field(default=None, max_length=200)
    budget: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = None


class TripImportRequest(BaseModel):
    data: Dict[str, Any]
    target_trip_id: Optional[int] = None
    merge_by_title: bool = True


class ItineraryCreate(BaseModel):
    day_number: int = Field(default=1, ge=1, le=90)
    item_date: Optional[date] = None
    period: Literal["Manhã", "Tarde", "Noite", "Livre"] = "Manhã"
    start_time: Optional[str] = Field(default=None, max_length=10)
    title: str = Field(..., min_length=1, max_length=200)
    category: str = Field(default="Passeio", max_length=40)
    location: Optional[str] = Field(default=None, max_length=220)
    link: Optional[str] = Field(default=None, max_length=500)
    estimated_cost: float = Field(default=0.0, ge=0)
    is_done: bool = False
    notes: Optional[str] = None


class ItineraryUpdate(BaseModel):
    day_number: Optional[int] = Field(default=None, ge=1, le=90)
    item_date: Optional[date] = None
    period: Optional[Literal["Manhã", "Tarde", "Noite", "Livre"]] = None
    start_time: Optional[str] = Field(default=None, max_length=10)
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    category: Optional[str] = Field(default=None, max_length=40)
    location: Optional[str] = Field(default=None, max_length=220)
    link: Optional[str] = Field(default=None, max_length=500)
    estimated_cost: Optional[float] = Field(default=None, ge=0)
    is_done: Optional[bool] = None
    notes: Optional[str] = None


class BookingCreate(BaseModel):
    booking_type: Literal["voo", "hospedagem", "transporte", "ingresso", "seguro", "outro"] = "hospedagem"
    title: str = Field(..., min_length=1, max_length=200)
    provider: Optional[str] = Field(default=None, max_length=120)
    booking_code: Optional[str] = Field(default=None, max_length=80)
    start_date: Optional[date] = None
    start_time: Optional[str] = Field(default=None, max_length=10)
    end_date: Optional[date] = None
    end_time: Optional[str] = Field(default=None, max_length=10)
    location: Optional[str] = Field(default=None, max_length=240)
    cost: float = Field(default=0.0, ge=0)
    split_people: int = Field(default=1, ge=1, le=20)
    status: Literal["pendente", "pago", "cancelado"] = "pendente"
    link: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = None


class BookingUpdate(BaseModel):
    booking_type: Optional[Literal["voo", "hospedagem", "transporte", "ingresso", "seguro", "outro"]] = None
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    provider: Optional[str] = Field(default=None, max_length=120)
    booking_code: Optional[str] = Field(default=None, max_length=80)
    start_date: Optional[date] = None
    start_time: Optional[str] = Field(default=None, max_length=10)
    end_date: Optional[date] = None
    end_time: Optional[str] = Field(default=None, max_length=10)
    location: Optional[str] = Field(default=None, max_length=240)
    cost: Optional[float] = Field(default=None, ge=0)
    split_people: Optional[int] = Field(default=None, ge=1, le=20)
    status: Optional[Literal["pendente", "pago", "cancelado"]] = None
    link: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = None


class ExpenseCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    category: str = Field(default="Alimentação", max_length=50)
    amount: float = Field(..., gt=0)
    split_people: int = Field(default=1, ge=1, le=20)
    expense_date: date = Field(default_factory=date.today)
    status: Literal["previsto", "pago"] = "previsto"
    notes: Optional[str] = Field(default=None, max_length=300)


class ExpenseUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    category: Optional[str] = Field(default=None, max_length=50)
    amount: Optional[float] = Field(default=None, gt=0)
    split_people: Optional[int] = Field(default=None, ge=1, le=20)
    expense_date: Optional[date] = None
    status: Optional[Literal["previsto", "pago"]] = None
    notes: Optional[str] = Field(default=None, max_length=300)


class ChecklistCreate(BaseModel):
    category: str = Field(default="Roupas", max_length=50)
    title: str = Field(..., min_length=1, max_length=200)
    quantity: int = Field(default=1, ge=1, le=99)
    is_checked: bool = False
    notes: Optional[str] = Field(default=None, max_length=240)


class ChecklistUpdate(BaseModel):
    category: Optional[str] = Field(default=None, max_length=50)
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    quantity: Optional[int] = Field(default=None, ge=1, le=99)
    is_checked: Optional[bool] = None
    notes: Optional[str] = Field(default=None, max_length=240)


class PlaceCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=180)
    category: str = Field(default="Restaurante", max_length=50)
    status: Literal["quero_ir", "no_roteiro", "fui", "descartado"] = "quero_ir"
    address: Optional[str] = Field(default=None, max_length=240)
    link: Optional[str] = Field(default=None, max_length=500)
    estimated_cost: float = Field(default=0.0, ge=0)
    notes: Optional[str] = None


class PlaceUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=180)
    category: Optional[str] = Field(default=None, max_length=50)
    status: Optional[Literal["quero_ir", "no_roteiro", "fui", "descartado"]] = None
    address: Optional[str] = Field(default=None, max_length=240)
    link: Optional[str] = Field(default=None, max_length=500)
    estimated_cost: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = None


# ==================== SERIALIZAÇÃO ====================

def _serialize_trip(t: Trip) -> dict:
    today = date.today()
    days_count = None
    if t.start_date and t.end_date and t.end_date >= t.start_date:
        days_count = (t.end_date - t.start_date).days + 1
    days_until = (t.start_date - today).days if t.start_date else None

    active_bookings = [b for b in t.bookings if b.status != "cancelado"]
    bookings_total = sum(b.cost or 0.0 for b in active_bookings)
    bookings_my_share = sum((b.cost or 0.0) / max(1, b.split_people or 1) for b in active_bookings)
    bookings_paid = sum(b.cost or 0.0 for b in active_bookings if b.status == "pago")
    bookings_my_paid = sum((b.cost or 0.0) / max(1, b.split_people or 1) for b in active_bookings if b.status == "pago")

    expenses_total = sum(e.amount or 0.0 for e in t.expenses)
    expenses_my_share = sum((e.amount or 0.0) / max(1, e.split_people or 1) for e in t.expenses)
    expenses_paid = sum(e.amount or 0.0 for e in t.expenses if e.status == "pago")
    expenses_my_paid = sum((e.amount or 0.0) / max(1, e.split_people or 1) for e in t.expenses if e.status == "pago")
    

    total_cost = round(bookings_total + expenses_total, 2)
    my_total_cost = round(bookings_my_share + expenses_my_share, 2)
    total_paid = round(bookings_paid + expenses_paid, 2)
    my_total_paid = round(bookings_my_paid + expenses_my_paid, 2)

    chk_total = len(t.checklist_items)
    chk_done = sum(1 for c in t.checklist_items if c.is_checked)

    return {
        "id": t.id,
        "title": t.title,
        "destination": t.destination,
        "origin": t.origin,
        "start_date": t.start_date.isoformat() if t.start_date else None,
        "end_date": t.end_date.isoformat() if t.end_date else None,
        "status": t.status,
        "companions": t.companions,
        "budget": t.budget or 0.0,
        "notes": t.notes,
        "days_count": days_count,
        "days_until": days_until,
        "total_cost": total_cost,
        "my_total_cost": my_total_cost,
        "total_paid": total_paid,
        "my_total_paid": my_total_paid,
        "checklist_total": chk_total,
        "checklist_done": chk_done,
        "itinerary_items": [
            {
                "id": it.id,
                "trip_id": it.trip_id,
                "day_number": it.day_number,
                "item_date": it.item_date.isoformat() if it.item_date else None,
                "period": it.period,
                "start_time": it.start_time,
                "title": it.title,
                "category": it.category,
                "location": it.location,
                "link": it.link,
                "estimated_cost": it.estimated_cost or 0.0,
                "is_done": it.is_done,
                "notes": it.notes,
            }
            for it in t.itinerary_items
        ],
        "bookings": [
            {
                "id": b.id,
                "trip_id": b.trip_id,
                "booking_type": b.booking_type,
                "title": b.title,
                "provider": b.provider,
                "booking_code": b.booking_code,
                "start_date": b.start_date.isoformat() if b.start_date else None,
                "start_time": b.start_time,
                "end_date": b.end_date.isoformat() if b.end_date else None,
                "end_time": b.end_time,
                "location": b.location,
                "cost": b.cost or 0.0,
                "split_people": b.split_people or 1,
                "my_share": round((b.cost or 0.0) / max(1, b.split_people or 1), 2),
                "status": b.status,
                "link": b.link,
                "notes": b.notes,
            }
            for b in t.bookings
        ],
        "expenses": [
            {
                "id": e.id,
                "trip_id": e.trip_id,
                "title": e.title,
                "category": e.category,
                "amount": e.amount or 0.0,
                "split_people": e.split_people or 1,
                "my_share": round((e.amount or 0.0) / max(1, e.split_people or 1), 2),
                "expense_date": e.expense_date.isoformat() if e.expense_date else None,
                "status": e.status,
                "notes": e.notes,
            }
            for e in t.expenses
        ],
        "checklist_items": [
            {
                "id": c.id,
                "trip_id": c.trip_id,
                "category": c.category,
                "title": c.title,
                "quantity": c.quantity or 1,
                "is_checked": c.is_checked,
                "notes": c.notes,
            }
            for c in t.checklist_items
        ],
        "places": [
            {
                "id": p.id,
                "trip_id": p.trip_id,
                "name": p.name,
                "category": p.category,
                "status": p.status,
                "address": p.address,
                "link": p.link,
                "estimated_cost": p.estimated_cost or 0.0,
                "notes": p.notes,
            }
            for p in t.places
        ],
    }


# ==================== ESTRUTURA ESPERADA, IMPORTAÇÃO & EXPORTAÇÃO ====================

@router.get("/template")
def get_trip_import_template():
    return {
        "fields": TRIP_IMPORT_FIELD_DOCS,
        "example": TRIP_IMPORT_TEMPLATE,
    }


@router.post("/import")
def import_trip_json(payload: TripImportRequest, db: Session = Depends(get_db)):
    _ensure_tables(db)
    raw = payload.data
    if not isinstance(raw, dict):
        raise HTTPException(status_code=400, detail="O JSON precisa ser um objeto com os dados da viagem.")

    trip: Optional[Trip] = None
    created_trip = False

    if payload.target_trip_id:
        trip = _trip_query(db).filter(Trip.id == payload.target_trip_id).first()
        if not trip:
            raise HTTPException(status_code=404, detail="Viagem de destino não encontrada.")
    else:
        title = _clean_str(raw.get("title"), 160)
        if not title:
            raise HTTPException(status_code=400, detail="O campo obrigatório 'title' está vazio no JSON.")
        if payload.merge_by_title:
            trip = _trip_query(db).filter(Trip.title.ilike(title)).first()

        if not trip:
            destination = _clean_str(raw.get("destination"), 160) or title
            start_dt = _parse_date(raw.get("start_date"))
            end_dt = _parse_date(raw.get("end_date"))
            if start_dt and end_dt and end_dt < start_dt:
                end_dt = start_dt

            trip = Trip(
                title=title,
                destination=destination,
                origin=_clean_str(raw.get("origin"), 120),
                start_date=start_dt,
                end_date=end_dt,
                status=_clean_choice(raw.get("status"), VALID_TRIP_STATUS, "planejando"),
                companions=_clean_str(raw.get("companions"), 200),
                budget=_parse_float(raw.get("budget"), 0.0),
                notes=str(raw["notes"]).strip() if raw.get("notes") else None,
            )
            db.add(trip)
            db.flush()
            created_trip = True

    existing_it = {(it.day_number, (it.title or "").strip().lower()) for it in (trip.itinerary_items or [])}
    existing_bk = {(b.booking_type, (b.title or "").strip().lower()) for b in (trip.bookings or [])}
    existing_exp = {
        (e.expense_date, (e.title or "").strip().lower(), round(e.amount or 0.0, 2))
        for e in (trip.expenses or [])
    }
    existing_chk = {(c.title or "").strip().lower() for c in (trip.checklist_items or [])}
    existing_pl = {(p.name or "").strip().lower() for p in (trip.places or [])}

    added_it = 0
    for it in raw.get("itinerary_items") or []:
        if not isinstance(it, dict):
            continue
        it_title = _clean_str(it.get("title"), 200)
        if not it_title:
            continue
        day_num = _parse_int(it.get("day_number"), default=1, minimum=1, maximum=90)
        key = (day_num, it_title.lower())
        if key in existing_it:
            continue
        item_dt = _parse_date(it.get("item_date"))
        if not item_dt and trip.start_date:
            item_dt = trip.start_date + timedelta(days=max(0, day_num - 1))
        db.add(
            TripItineraryItem(
                trip_id=trip.id,
                day_number=day_num,
                item_date=item_dt,
                period=_clean_choice(it.get("period"), VALID_PERIODS, "Manhã", case_sensitive=True),
                start_time=_clean_str(it.get("start_time"), 10),
                title=it_title,
                category=_clean_str(it.get("category"), 40) or "Passeio",
                location=_clean_str(it.get("location"), 220),
                link=_clean_str(it.get("link"), 500),
                estimated_cost=_parse_float(it.get("estimated_cost"), 0.0),
                is_done=bool(it.get("is_done", False)),
                notes=str(it["notes"]).strip() if it.get("notes") else None,
            )
        )
        existing_it.add(key)
        added_it += 1

    added_bk = 0
    for bk in raw.get("bookings") or []:
        if not isinstance(bk, dict):
            continue
        bk_title = _clean_str(bk.get("title"), 200)
        if not bk_title:
            continue
        b_type = _clean_choice(bk.get("booking_type"), VALID_BOOKING_TYPES, "hospedagem")
        key = (b_type, bk_title.lower())
        if key in existing_bk:
            continue
        db.add(
            TripBooking(
                trip_id=trip.id,
                booking_type=b_type,
                title=bk_title,
                provider=_clean_str(bk.get("provider"), 120),
                booking_code=_clean_str(bk.get("booking_code"), 80),
                start_date=_parse_date(bk.get("start_date")),
                start_time=_clean_str(bk.get("start_time"), 10),
                end_date=_parse_date(bk.get("end_date")),
                end_time=_clean_str(bk.get("end_time"), 10),
                location=_clean_str(bk.get("location"), 240),
                cost=_parse_float(bk.get("cost"), 0.0),
                split_people=_parse_int(bk.get("split_people"), default=1, minimum=1, maximum=20),
                status=_clean_choice(bk.get("status"), VALID_BOOKING_STATUS, "pendente"),
                link=_clean_str(bk.get("link"), 500),
                notes=str(bk["notes"]).strip() if bk.get("notes") else None,
            )
        )
        existing_bk.add(key)
        added_bk += 1

    added_exp = 0
    for ex in raw.get("expenses") or []:
        if not isinstance(ex, dict):
            continue
        ex_title = _clean_str(ex.get("title"), 200)
        amount = round(_parse_float(ex.get("amount"), 0.0), 2)
        if not ex_title or amount <= 0:
            continue
        ex_dt = _parse_date(ex.get("expense_date")) or trip.start_date or date.today()
        key = (ex_dt, ex_title.lower(), amount)
        if key in existing_exp:
            continue
        db.add(
            TripExpense(
                trip_id=trip.id,
                title=ex_title,
                category=_clean_str(ex.get("category"), 50) or "Alimentação",
                amount=amount,
                split_people=_parse_int(ex.get("split_people"), default=1, minimum=1, maximum=20),
                expense_date=ex_dt,
                status=_clean_choice(ex.get("status"), VALID_EXPENSE_STATUS, "previsto"),
                notes=_clean_str(ex.get("notes"), 300),
            )
        )
        existing_exp.add(key)
        added_exp += 1

    added_chk = 0
    for ck in raw.get("checklist_items") or []:
        if not isinstance(ck, dict):
            continue
        ck_title = _clean_str(ck.get("title"), 200)
        if not ck_title or ck_title.lower() in existing_chk:
            continue
        db.add(
            TripChecklistItem(
                trip_id=trip.id,
                category=_clean_str(ck.get("category"), 50) or "Roupas",
                title=ck_title,
                quantity=_parse_int(ck.get("quantity"), default=1, minimum=1, maximum=99),
                is_checked=bool(ck.get("is_checked", False)),
                notes=_clean_str(ck.get("notes"), 240),
            )
        )
        existing_chk.add(ck_title.lower())
        added_chk += 1

    added_pl = 0
    for pl in raw.get("places") or []:
        if not isinstance(pl, dict):
            continue
        pl_name = _clean_str(pl.get("name"), 180)
        if not pl_name or pl_name.lower() in existing_pl:
            continue
        db.add(
            TripPlace(
                trip_id=trip.id,
                name=pl_name,
                category=_clean_str(pl.get("category"), 50) or "Restaurante",
                status=_clean_choice(pl.get("status"), VALID_PLACE_STATUS, "quero_ir"),
                address=_clean_str(pl.get("address"), 240),
                link=_clean_str(pl.get("link"), 500),
                estimated_cost=_parse_float(pl.get("estimated_cost"), 0.0),
                notes=str(pl["notes"]).strip() if pl.get("notes") else None,
            )
        )
        existing_pl.add(pl_name.lower())
        added_pl += 1

    db.commit()

    return {
        "ok": True,
        "trip_id": trip.id,
        "trip_title": trip.title,
        "created_trip": created_trip,
        "added_itinerary": added_it,
        "added_bookings": added_bk,
        "added_expenses": added_exp,
        "added_checklist": added_chk,
        "added_places": added_pl,
    }


@router.get("/{trip_id}/export")
def export_trip(
    trip_id: int,
    fmt: Literal["json", "md"] = Query(default="json"),
    db: Session = Depends(get_db),
):
    _ensure_tables(db)
    t = _trip_query(db).filter(Trip.id == trip_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")

    slug = _slugify(t.title)

    if fmt == "json":
        export_data = {
            "title": t.title,
            "destination": t.destination,
            "origin": t.origin,
            "start_date": t.start_date.isoformat() if t.start_date else None,
            "end_date": t.end_date.isoformat() if t.end_date else None,
            "status": t.status,
            "companions": t.companions,
            "budget": t.budget or 0.0,
            "notes": t.notes,
            "exported_at": datetime.now().isoformat(timespec="seconds"),
            "itinerary_items": [
                {
                    "day_number": it.day_number,
                    "item_date": it.item_date.isoformat() if it.item_date else None,
                    "period": it.period,
                    "start_time": it.start_time,
                    "title": it.title,
                    "category": it.category,
                    "location": it.location,
                    "link": it.link,
                    "estimated_cost": it.estimated_cost or 0.0,
                    "is_done": it.is_done,
                    "notes": it.notes,
                }
                for it in t.itinerary_items
            ],
            "bookings": [
                {
                    "booking_type": b.booking_type,
                    "title": b.title,
                    "provider": b.provider,
                    "booking_code": b.booking_code,
                    "start_date": b.start_date.isoformat() if b.start_date else None,
                    "start_time": b.start_time,
                    "end_date": b.end_date.isoformat() if b.end_date else None,
                    "end_time": b.end_time,
                    "location": b.location,
                    "cost": b.cost or 0.0,
                    "split_people": b.split_people or 1,
                    "status": b.status,
                    "link": b.link,
                    "notes": b.notes,
                }
                for b in t.bookings
            ],
            "expenses": [
                {
                    "title": e.title,
                    "category": e.category,
                    "amount": e.amount or 0.0,
                    "split_people": e.split_people or 1,
                    "expense_date": e.expense_date.isoformat(),
                    "status": e.status,
                    "notes": e.notes,
                }
                for e in t.expenses
            ],
            "checklist_items": [
                {
                    "category": c.category,
                    "title": c.title,
                    "quantity": c.quantity or 1,
                    "is_checked": c.is_checked,
                    "notes": c.notes,
                }
                for c in t.checklist_items
            ],
            "places": [
                {
                    "name": p.name,
                    "category": p.category,
                    "status": p.status,
                    "address": p.address,
                    "link": p.link,
                    "estimated_cost": p.estimated_cost or 0.0,
                    "notes": p.notes,
                }
                for p in t.places
            ],
        }
        return Response(
            content=json.dumps(export_data, ensure_ascii=False, indent=2),
            media_type="application/json; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="viagem_{slug}.json"'},
        )

    # Exportação Markdown legível
    lines = [
        f"# {t.title}",
        "",
        f"- **Destino:** {t.destination}",
        f"- **Status:** {t.status}",
    ]
    if t.origin:
        lines.append(f"- **Origem:** {t.origin}")
    if t.start_date:
        lines.append(f"- **Período:** {t.start_date.isoformat()}{' → ' + t.end_date.isoformat() if t.end_date else ''}")
    if t.companions:
        lines.append(f"- **Companhia:** {t.companions}")
    if t.budget:
        lines.append(f"- **Orçamento (sua parte):** R$ {t.budget:.2f}")
    if t.notes:
        lines.extend(["", t.notes])

    lines.extend(["", "## Roteiro", ""])
    if t.itinerary_items:
        cur_day = None
        for it in t.itinerary_items:
            if it.day_number != cur_day:
                cur_day = it.day_number
                lines.append(f"### Dia {cur_day}" + (f" ({it.item_date.isoformat()})" if it.item_date else ""))
            chk = "x" if it.is_done else " "
            time_str = f" {it.start_time}" if it.start_time else ""
            lines.append(f"- [{chk}] **[{it.period}{time_str}] {it.title}** ({it.category})")
            if it.location:
                lines.append(f"  - Local: {it.location}")
            if it.notes:
                lines.append(f"  - Obs: {it.notes}")
    else:
        lines.append("_Nenhuma atividade registrada._")

    lines.extend(["", "## Hospedagem & Transporte", ""])
    if t.bookings:
        for b in t.bookings:
            code = f" · Cód: `{b.booking_code}`" if b.booking_code else ""
            cost = f" · R$ {b.cost:.2f}" + (f" (÷{b.split_people})" if (b.split_people or 1) > 1 else "") if b.cost else ""
            lines.append(f"- **[{b.booking_type}] {b.title}** ({b.status}){code}{cost}")
            if b.notes:
                lines.append(f"  - {b.notes}")
    else:
        lines.append("_Nenhuma reserva registrada._")

    lines.extend(["", "## Gastos", ""])
    if t.expenses:
        for e in t.expenses:
            split = f" (÷{e.split_people})" if (e.split_people or 1) > 1 else ""
            lines.append(f"- **{e.title}** ({e.category}) — R$ {e.amount:.2f}{split} [{e.status} · {e.expense_date.isoformat()}]")
    else:
        lines.append("_Nenhum gasto avulso registrado._")

    lines.extend(["", "## Mala & Checklist", ""])
    if t.checklist_items:
        for c in t.checklist_items:
            chk = "x" if c.is_checked else " "
            qty = f" (x{c.quantity})" if (c.quantity or 1) > 1 else ""
            lines.append(f"- [{chk}] [{c.category}] {c.title}{qty}")
    else:
        lines.append("_Checklist vazio._")

    lines.extend(["", "## Lugares & Links", ""])
    if t.places:
        for p in t.places:
            lnk = f" — {p.link}" if p.link else ""
            lines.append(f"- **{p.name}** ({p.category} · {p.status}){lnk}")
            if p.notes:
                lines.append(f"  - {p.notes}")
    else:
        lines.append("_Nenhum lugar registrado._")

    return Response(
        content="\n".join(lines),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="viagem_{slug}.md"'},
    )


# ==================== ROTAS: VIAGENS ====================

@router.get("")
def list_trips(db: Session = Depends(get_db)):
    _ensure_tables(db)
    trips = (
        _trip_query(db)
        .order_by(Trip.start_date.asc().nullslast(), Trip.id.desc())
        .all()
    )
    return [_serialize_trip(t) for t in trips]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_trip(payload: TripCreate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    if payload.start_date and payload.end_date and payload.end_date < payload.start_date:
        raise HTTPException(status_code=400, detail="Data de retorno não pode ser anterior à ida.")
    trip = Trip(**payload.model_dump())
    db.add(trip)
    db.commit()
    db.refresh(trip)
    return _serialize_trip(trip)


@router.patch("/{trip_id}")
def update_trip(trip_id: int, payload: TripUpdate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    data = payload.model_dump(exclude_unset=True)
    new_start = data.get("start_date", trip.start_date)
    new_end = data.get("end_date", trip.end_date)
    if new_start and new_end and new_end < new_start:
        raise HTTPException(status_code=400, detail="Data de retorno não pode ser anterior à ida.")
    for k, v in data.items():
        setattr(trip, k, v)
    db.commit()
    db.refresh(trip)
    return _serialize_trip(trip)


@router.delete("/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trip(trip_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    db.delete(trip)
    db.commit()


# ==================== ROTAS: ROTEIRO ====================

@router.post("/{trip_id}/itinerary", status_code=status.HTTP_201_CREATED)
def create_itinerary_item(trip_id: int, payload: ItineraryCreate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    data = payload.model_dump()
    if not data["item_date"] and trip.start_date:
        data["item_date"] = trip.start_date + timedelta(days=max(0, data["day_number"] - 1))
    item = TripItineraryItem(trip_id=trip_id, **data)
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/itinerary/{item_id}")
def update_itinerary_item(item_id: int, payload: ItineraryUpdate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripItineraryItem).filter(TripItineraryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item do roteiro não encontrado.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/itinerary/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_itinerary_item(item_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripItineraryItem).filter(TripItineraryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item do roteiro não encontrado.")
    db.delete(item)
    db.commit()


# ==================== ROTAS: HOSPEDAGEM & TRANSPORTE ====================

@router.post("/{trip_id}/bookings", status_code=status.HTTP_201_CREATED)
def create_booking(trip_id: int, payload: BookingCreate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    if not db.query(Trip.id).filter(Trip.id == trip_id).first():
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    item = TripBooking(trip_id=trip_id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/bookings/{item_id}")
def update_booking(item_id: int, payload: BookingUpdate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripBooking).filter(TripBooking.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Reserva não encontrada.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/bookings/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_booking(item_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripBooking).filter(TripBooking.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Reserva não encontrada.")
    db.delete(item)
    db.commit()


# ==================== ROTAS: GASTOS ====================

@router.post("/{trip_id}/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(trip_id: int, payload: ExpenseCreate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    if not db.query(Trip.id).filter(Trip.id == trip_id).first():
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    item = TripExpense(trip_id=trip_id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/expenses/{item_id}")
def update_expense(item_id: int, payload: ExpenseUpdate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripExpense).filter(TripExpense.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Gasto não encontrado.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/expenses/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(item_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripExpense).filter(TripExpense.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Gasto não encontrado.")
    db.delete(item)
    db.commit()


# ==================== ROTAS: MALA & CHECKLIST ====================

@router.post("/{trip_id}/checklist", status_code=status.HTTP_201_CREATED)
def create_checklist_item(trip_id: int, payload: ChecklistCreate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    if not db.query(Trip.id).filter(Trip.id == trip_id).first():
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    item = TripChecklistItem(trip_id=trip_id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.post("/{trip_id}/checklist/seed")
def seed_trip_checklist(trip_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    if not db.query(Trip.id).filter(Trip.id == trip_id).first():
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    existing = {
        c.title.lower()
        for c in db.query(TripChecklistItem.title).filter(TripChecklistItem.trip_id == trip_id).all()
    }
    added = 0
    for cat, title, qty, notes in DEFAULT_CHECKLIST:
        if title.lower() not in existing:
            db.add(TripChecklistItem(trip_id=trip_id, category=cat, title=title, quantity=qty, notes=notes))
            added += 1
    db.commit()
    return {"ok": True, "added": added}


@router.patch("/checklist/{item_id}")
def update_checklist_item(item_id: int, payload: ChecklistUpdate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripChecklistItem).filter(TripChecklistItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item do checklist não encontrado.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/checklist/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_checklist_item(item_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripChecklistItem).filter(TripChecklistItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item do checklist não encontrado.")
    db.delete(item)
    db.commit()


# ==================== ROTAS: LUGARES & LINKS ====================

@router.post("/{trip_id}/places", status_code=status.HTTP_201_CREATED)
def create_place(trip_id: int, payload: PlaceCreate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    if not db.query(Trip.id).filter(Trip.id == trip_id).first():
        raise HTTPException(status_code=404, detail="Viagem não encontrada.")
    item = TripPlace(trip_id=trip_id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/places/{item_id}")
def update_place(item_id: int, payload: PlaceUpdate, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripPlace).filter(TripPlace.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Lugar não encontrado.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/places/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_place(item_id: int, db: Session = Depends(get_db)):
    _ensure_tables(db)
    item = db.query(TripPlace).filter(TripPlace.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Lugar não encontrado.")
    db.delete(item)
    db.commit()
