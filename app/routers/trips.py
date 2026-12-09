from datetime import date, timedelta
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session, joinedload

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


def _ensure_tables(db: Session) -> None:
    global _TRIPS_TABLES_READY
    if _TRIPS_TABLES_READY:
        return
    for model in (Trip, TripItineraryItem, TripBooking, TripExpense, TripChecklistItem, TripPlace):
        model.__table__.create(bind=db.bind, checkfirst=True)
    _TRIPS_TABLES_READY = True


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
                "expense_date": e.expense_date.isoformat(),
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


# ==================== ROTAS: VIAGENS ====================

@router.get("")
def list_trips(db: Session = Depends(get_db)):
    _ensure_tables(db)
    trips = (
        db.query(Trip)
        .options(
            joinedload(Trip.itinerary_items),
            joinedload(Trip.bookings),
            joinedload(Trip.expenses),
            joinedload(Trip.checklist_items),
            joinedload(Trip.places),
        )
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