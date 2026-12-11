import calendar
import threading
from datetime import date, datetime
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session, joinedload

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/people", tags=["People"])

_SCHEMA_LOCK = threading.Lock()
_PEOPLE_SCHEMA_CHECKED = False

NEW_PEOPLE_COLUMNS = [
    ("foot_cm", "VARCHAR(20)"),
    ("shoe_eu_us", "VARCHAR(30)"),
    ("ring_details", "VARCHAR(200)"),
    ("wrist_size", "VARCHAR(30)"),
    ("neck_size", "VARCHAR(30)"),
    ("head_size", "VARCHAR(30)"),
    ("dress_size", "VARCHAR(20)"),
    ("jacket_size", "VARCHAR(20)"),
    ("underwear_size", "VARCHAR(40)"),
    ("height", "VARCHAR(20)"),
    ("weight", "VARCHAR(20)"),
    ("bust_cm", "VARCHAR(20)"),
    ("bust_upper_cm", "VARCHAR(20)"),
    ("bust_under_cm", "VARCHAR(20)"),
    ("thigh_left_cm", "VARCHAR(20)"),
    ("thigh_right_cm", "VARCHAR(20)"),
    ("thighs_together_cm", "VARCHAR(20)"),
    ("calf_cm", "VARCHAR(20)"),
    ("bicep_cm", "VARCHAR(20)"),
    ("forearm_cm", "VARCHAR(20)"),
    ("hips_max_cm", "VARCHAR(20)"),
    ("torso_length_cm", "VARCHAR(20)"),
    ("foot_left_cm", "VARCHAR(20)"),
    ("foot_right_cm", "VARCHAR(20)"),
    ("waist_cm", "VARCHAR(20)"),
    ("hip_cm", "VARCHAR(20)"),
    ("shoulder_cm", "VARCHAR(20)"),
    ("arm_cm", "VARCHAR(20)"),
    ("thigh_cm", "VARCHAR(20)"),
    ("inseam_cm", "VARCHAR(20)"),
    ("pix_key", "VARCHAR(140)"),
    ("zodiac_sign", "VARCHAR(30)"),
    ("blood_type", "VARCHAR(15)"),
    ("clothing_style", "VARCHAR(200)"),
    ("perfume_preference", "VARCHAR(160)"),
    ("important_details", "TEXT"),
]


def _ensure_people_schema(db: Session) -> None:
    global _PEOPLE_SCHEMA_CHECKED
    if _PEOPLE_SCHEMA_CHECKED:
        return

    with _SCHEMA_LOCK:
        if _PEOPLE_SCHEMA_CHECKED:
            return
        engine = db.get_bind()
        inspector = inspect(engine)
        if "people" in inspector.get_table_names():
            existing = {c["name"] for c in inspector.get_columns("people")}
            added = False
            for col_name, col_type in NEW_PEOPLE_COLUMNS:
                if col_name not in existing:
                    db.execute(text(f"ALTER TABLE people ADD COLUMN {col_name} {col_type}"))
                    added = True
            if added:
                db.commit()

        models.PersonDebt.__table__.create(bind=engine, checkfirst=True)
        _PEOPLE_SCHEMA_CHECKED = True


# ==================== SCHEMAS DE ACERTOS / DÍVIDAS ====================

class PersonDebtCreate(BaseModel):
    direction: Literal["owes_me", "i_owe"] = "owes_me"
    description: str = Field(..., min_length=1, max_length=200)
    amount: float = Field(..., gt=0)
    debt_date: date = Field(default_factory=date.today)
    due_date: Optional[date] = None
    notes: Optional[str] = None
    sync_to_finance: bool = True
    account_id: Optional[int] = None
    category_id: Optional[int] = None
    payment_method: str = "pix"


class PersonDebtUpdate(BaseModel):
    direction: Optional[Literal["owes_me", "i_owe"]] = None
    description: Optional[str] = Field(default=None, min_length=1, max_length=200)
    amount: Optional[float] = Field(default=None, gt=0)
    debt_date: Optional[date] = None
    due_date: Optional[date] = None
    notes: Optional[str] = None
    sync_to_finance: Optional[bool] = None
    account_id: Optional[int] = None
    category_id: Optional[int] = None
    payment_method: Optional[str] = None


class PersonDebtSettleRequest(BaseModel):
    settled_date: date = Field(default_factory=date.today)
    sync_to_finance: bool = True
    account_id: Optional[int] = None
    category_id: Optional[int] = None
    payment_method: str = "pix"


class PersonDebtResponse(BaseModel):
    id: int
    person_id: int
    person_name: str
    direction: str
    description: str
    amount: float
    debt_date: date
    due_date: Optional[date] = None
    status: str
    settled_date: Optional[date] = None
    finance_tx_id: Optional[int] = None
    account_id: Optional[int] = None
    account_name: Optional[str] = None
    category_id: Optional[int] = None
    payment_method: Optional[str] = None
    finance_status: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


class PeopleDebtsSummaryResponse(BaseModel):
    total_to_receive: float
    total_to_pay: float
    net_balance: float
    open_count: int
    debts: List[PersonDebtResponse]


def _debt_tx_description(person: models.Person, direction: str, description: str) -> str:
    label = person.nickname or person.name
    prefix = "A receber" if direction == "owes_me" else "Pagar"
    return f"{prefix} ({label}): {description.strip()}"[:200]


def _serialize_debt(
    debt: models.PersonDebt,
    person_map: Dict[int, models.Person],
    tx_map: Dict[int, models.FinanceTransaction],
) -> PersonDebtResponse:
    person = person_map.get(debt.person_id)
    tx = tx_map.get(debt.finance_tx_id) if debt.finance_tx_id else None
    return PersonDebtResponse(
        id=debt.id,
        person_id=debt.person_id,
        person_name=(person.nickname or person.name) if person else "Pessoa",
        direction=debt.direction,
        description=debt.description,
        amount=round(debt.amount, 2),
        debt_date=debt.debt_date,
        due_date=debt.due_date,
        status=debt.status,
        settled_date=debt.settled_date,
        finance_tx_id=debt.finance_tx_id,
        account_id=tx.account_id if tx else None,
        account_name=tx.account_name if tx else None,
        category_id=tx.category_id if tx else None,
        payment_method=tx.payment_method if tx else None,
        finance_status=tx.status if tx else None,
        notes=debt.notes,
        created_at=debt.created_at,
    )


def _safe_date(year: int, month: int, day: int) -> date:
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(day, last_day))


def _next_occurrence(original_date: date, ref: date) -> date:
    candidate = _safe_date(ref.year, original_date.month, original_date.day)
    if candidate < ref:
        candidate = _safe_date(ref.year + 1, original_date.month, original_date.day)
    return candidate


def _compute_age(birthday: Optional[date], ref: date) -> Optional[int]:
    if not birthday:
        return None
    age = ref.year - birthday.year - ((ref.month, ref.day) < (birthday.month, birthday.day))
    return age if age >= 0 else None


def _person_query(db: Session):
    return db.query(models.Person).options(
        joinedload(models.Person.preferences),
        joinedload(models.Person.schedules),
        joinedload(models.Person.gift_ideas),
        joinedload(models.Person.important_dates),
        joinedload(models.Person.links),
    )


def _serialize_person(p: models.Person, today: date) -> schemas.PersonResponse:
    age = _compute_age(p.birthday, today)
    days_until = (_next_occurrence(p.birthday, today) - today).days if p.birthday else None
    return schemas.PersonResponse(
        id=p.id,
        name=p.name,
        nickname=p.nickname,
        relationship_type=p.relationship_type,
        is_favorite=p.is_favorite,
        birthday=p.birthday,
        age=age,
        days_until_birthday=days_until,
        phone=p.phone,
        email=p.email,
        instagram=p.instagram,
        other_contact=p.other_contact,
        address=p.address,
        shoe_size=p.shoe_size,
        foot_cm=p.foot_cm,
        shoe_eu_us=p.shoe_eu_us,
        ring_size=p.ring_size,
        ring_details=p.ring_details,
        wrist_size=p.wrist_size,
        neck_size=p.neck_size,
        head_size=p.head_size,
        shirt_size=p.shirt_size,
        pants_size=p.pants_size,
        dress_size=p.dress_size,
        jacket_size=p.jacket_size,
        underwear_size=p.underwear_size,
        height=p.height,
        weight=p.weight,
        bust_cm=p.bust_cm,
        bust_upper_cm=p.bust_upper_cm,
        bust_under_cm=p.bust_under_cm,
        thigh_left_cm=p.thigh_left_cm,
        thigh_right_cm=p.thigh_right_cm,
        thighs_together_cm=p.thighs_together_cm,
        calf_cm=p.calf_cm,
        bicep_cm=p.bicep_cm,
        forearm_cm=p.forearm_cm,
        hips_max_cm=p.hips_max_cm,
        torso_length_cm=p.torso_length_cm,
        foot_left_cm=p.foot_left_cm,
        foot_right_cm=p.foot_right_cm,
        waist_cm=p.waist_cm,
        hip_cm=p.hip_cm,
        shoulder_cm=p.shoulder_cm,
        arm_cm=p.arm_cm,
        thigh_cm=p.thigh_cm,
        inseam_cm=p.inseam_cm,
        other_sizes=p.other_sizes,
        favorite_color=p.favorite_color,
        favorite_food=p.favorite_food,
        likes=p.likes,
        dislikes=p.dislikes,
        allergies=p.allergies,
        pix_key=p.pix_key,
        zodiac_sign=p.zodiac_sign,
        blood_type=p.blood_type,
        clothing_style=p.clothing_style,
        perfume_preference=p.perfume_preference,
        important_details=p.important_details,
        notes=p.notes,
        preferences=p.preferences,
        schedules=p.schedules,
        gift_ideas=p.gift_ideas,
        important_dates=p.important_dates,
        links=p.links,
    )


# ==================== RESUMO & LISTAGEM ====================

@router.get("/summary", response_model=schemas.PeopleSummaryResponse)
def get_people_summary(
    search: Optional[str] = None,
    relationship_type: Optional[str] = None,
    favorites_only: bool = False,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    today = date.today()
    all_people = _person_query(db).order_by(
        models.Person.is_favorite.desc(),
        models.Person.name.asc(),
    ).all()

    upcoming: List[schemas.PersonCalendarEvent] = []
    for p in all_people:
        if p.birthday:
            nxt = _next_occurrence(p.birthday, today)
            diff = (nxt - today).days
            turning = nxt.year - p.birthday.year if p.birthday.year > 1900 else None
            upcoming.append(
                schemas.PersonCalendarEvent(
                    event_type="birthday",
                    person_id=p.id,
                    person_name=p.name,
                    title=f"Aniversário · {p.nickname or p.name}",
                    next_date=nxt,
                    days_until=diff,
                    turning_age=turning,
                )
            )
        for ev in p.important_dates:
            if ev.recurring_yearly:
                nxt = _next_occurrence(ev.event_date, today)
            else:
                nxt = ev.event_date
                if nxt < today:
                    continue
            diff = (nxt - today).days
            upcoming.append(
                schemas.PersonCalendarEvent(
                    event_type="special_date",
                    person_id=p.id,
                    person_name=p.name,
                    title=f"{ev.title} · {p.nickname or p.name}",
                    next_date=nxt,
                    days_until=diff,
                )
            )

    upcoming.sort(key=lambda e: (e.days_until, e.person_name))

    filtered = all_people
    if favorites_only:
        filtered = [p for p in filtered if p.is_favorite]
    if relationship_type:
        filtered = [p for p in filtered if p.relationship_type == relationship_type]
    if search:
        term = search.strip().lower()
        filtered = [
            p
            for p in filtered
            if term in p.name.lower()
            or (p.nickname and term in p.nickname.lower())
            or (p.likes and term in p.likes.lower())
            or (p.notes and term in p.notes.lower())
            or (p.important_details and term in p.important_details.lower())
            or (p.instagram and term in p.instagram.lower())
            or any(
                term in pref.title.lower()
                or term in pref.category.lower()
                or term in pref.subcategory.lower()
                or (pref.notes and term in pref.notes.lower())
                for pref in p.preferences
            )
            or any(
                term in lnk.title.lower()
                or term in lnk.category.lower()
                or (lnk.notes and term in lnk.notes.lower())
                for lnk in p.links
            )
        ]

    return schemas.PeopleSummaryResponse(
        total_people=len(all_people),
        favorites_count=sum(1 for p in all_people if p.is_favorite),
        upcoming_events=upcoming,
        people=[_serialize_person(p, today) for p in filtered],
    )


# ==================== ACERTOS / DÍVIDAS (INTEGRADO AO FINANCEIRO) ====================

@router.get("/debts/summary", response_model=PeopleDebtsSummaryResponse)
def get_people_debts_summary(
    person_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    query = db.query(models.PersonDebt)
    if person_id:
        query = query.filter(models.PersonDebt.person_id == person_id)
    debts = query.order_by(
        models.PersonDebt.status.asc(),
        models.PersonDebt.debt_date.desc(),
        models.PersonDebt.id.desc(),
    ).all()

    people = db.query(models.Person).all()
    person_map = {p.id: p for p in people}

    tx_ids = [d.finance_tx_id for d in debts if d.finance_tx_id]
    tx_map: Dict[int, models.FinanceTransaction] = {}
    if tx_ids:
        txs = (
            db.query(models.FinanceTransaction)
            .options(joinedload(models.FinanceTransaction.account))
            .filter(models.FinanceTransaction.id.in_(tx_ids))
            .all()
        )
        tx_map = {t.id: t for t in txs}

    # Sincroniza status caso o usuário tenha dado baixa ou apagado o lançamento direto no Financeiro
    dirty = False
    for d in debts:
        if not d.finance_tx_id:
            continue
        tx = tx_map.get(d.finance_tx_id)
        if tx is None:
            d.finance_tx_id = None
            dirty = True
        elif d.status == "open" and tx.status == "paid":
            d.status = "settled"
            d.settled_date = tx.tx_date
            dirty = True
        elif d.status == "settled" and tx.status == "pending":
            d.status = "open"
            d.settled_date = None
            dirty = True
    if dirty:
        db.commit()

    open_debts = [d for d in debts if d.status == "open"]
    to_receive = round(sum(d.amount for d in open_debts if d.direction == "owes_me"), 2)
    to_pay = round(sum(d.amount for d in open_debts if d.direction == "i_owe"), 2)

    return PeopleDebtsSummaryResponse(
        total_to_receive=to_receive,
        total_to_pay=to_pay,
        net_balance=round(to_receive - to_pay, 2),
        open_count=len(open_debts),
        debts=[_serialize_debt(d, person_map, tx_map) for d in debts],
    )


@router.post(
    "/{person_id}/debts",
    response_model=PersonDebtResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_person_debt(
    person_id: int,
    payload: PersonDebtCreate,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    person = db.query(models.Person).filter(models.Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")

    finance_tx_id: Optional[int] = None
    tx_map: Dict[int, models.FinanceTransaction] = {}

    if payload.sync_to_finance:
        if not payload.account_id:
            raise HTTPException(status_code=400, detail="Selecione uma conta do Financeiro para vincular.")
        acc = (
            db.query(models.FinanceAccount)
            .filter(models.FinanceAccount.id == payload.account_id)
            .first()
        )
        if not acc:
            raise HTTPException(status_code=404, detail="Conta do Financeiro não encontrada.")

        tx = models.FinanceTransaction(
            description=_debt_tx_description(person, payload.direction, payload.description),
            tx_type="income" if payload.direction == "owes_me" else "expense",
            amount=round(payload.amount, 2),
            tx_date=payload.due_date or payload.debt_date,
            payment_method=payload.payment_method or "pix",
            status="pending",
            is_fixed=False,
            affects_balance=True,
            account_id=acc.id,
            category_id=payload.category_id,
            notes=payload.notes,
        )
        db.add(tx)
        db.flush()
        finance_tx_id = tx.id
        tx_map[tx.id] = tx

    debt = models.PersonDebt(
        person_id=person_id,
        direction=payload.direction,
        description=payload.description.strip(),
        amount=round(payload.amount, 2),
        debt_date=payload.debt_date,
        due_date=payload.due_date,
        status="open",
        finance_tx_id=finance_tx_id,
        notes=payload.notes,
        created_at=datetime.now(),
    )
    db.add(debt)
    db.commit()
    db.refresh(debt)

    if finance_tx_id:
        tx_loaded = (
            db.query(models.FinanceTransaction)
            .options(joinedload(models.FinanceTransaction.account))
            .filter(models.FinanceTransaction.id == finance_tx_id)
            .first()
        )
        if tx_loaded:
            tx_map[finance_tx_id] = tx_loaded

    return _serialize_debt(debt, {person.id: person}, tx_map)


@router.patch("/debts/{debt_id}", response_model=PersonDebtResponse)
def update_person_debt(
    debt_id: int,
    payload: PersonDebtUpdate,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    debt = db.query(models.PersonDebt).filter(models.PersonDebt.id == debt_id).first()
    if not debt:
        raise HTTPException(status_code=404, detail="Acerto não encontrado.")

    person = db.query(models.Person).filter(models.Person.id == debt.person_id).first()
    data = payload.model_dump(exclude_unset=True)

    sync_flag = data.pop("sync_to_finance", None)
    acc_id = data.pop("account_id", None)
    cat_id = data.pop("category_id", None)
    pay_method = data.pop("payment_method", None)

    for field, value in data.items():
        if field == "description" and value is not None:
            setattr(debt, field, value.strip())
        elif field == "amount" and value is not None:
            setattr(debt, field, round(value, 2))
        else:
            setattr(debt, field, value)

    tx = (
        db.query(models.FinanceTransaction)
        .options(joinedload(models.FinanceTransaction.account))
        .filter(models.FinanceTransaction.id == debt.finance_tx_id)
        .first()
        if debt.finance_tx_id
        else None
    )

    if tx:
        if person:
            tx.description = _debt_tx_description(person, debt.direction, debt.description)
        tx.tx_type = "income" if debt.direction == "owes_me" else "expense"
        tx.amount = debt.amount
        if debt.status == "open":
            tx.tx_date = debt.due_date or debt.debt_date
        if acc_id is not None:
            tx.account_id = acc_id
        if "category_id" in payload.model_fields_set:
            tx.category_id = cat_id
        if pay_method:
            tx.payment_method = pay_method
        if "notes" in data:
            tx.notes = debt.notes
    elif sync_flag is True:
        if not acc_id:
            raise HTTPException(status_code=400, detail="Selecione uma conta do Financeiro para vincular.")
        acc = db.query(models.FinanceAccount).filter(models.FinanceAccount.id == acc_id).first()
        if not acc:
            raise HTTPException(status_code=404, detail="Conta do Financeiro não encontrada.")
        tx = models.FinanceTransaction(
            description=_debt_tx_description(person, debt.direction, debt.description) if person else debt.description,
            tx_type="income" if debt.direction == "owes_me" else "expense",
            amount=debt.amount,
            tx_date=(debt.settled_date if debt.status == "settled" else (debt.due_date or debt.debt_date)),
            payment_method=pay_method or "pix",
            status="paid" if debt.status == "settled" else "pending",
            is_fixed=False,
            affects_balance=True,
            account_id=acc.id,
            category_id=cat_id,
            notes=debt.notes,
        )
        db.add(tx)
        db.flush()
        debt.finance_tx_id = tx.id

    db.commit()
    db.refresh(debt)

    tx_map: Dict[int, models.FinanceTransaction] = {}
    if debt.finance_tx_id:
        tx_loaded = (
            db.query(models.FinanceTransaction)
            .options(joinedload(models.FinanceTransaction.account))
            .filter(models.FinanceTransaction.id == debt.finance_tx_id)
            .first()
        )
        if tx_loaded:
            tx_map[debt.finance_tx_id] = tx_loaded

    return _serialize_debt(debt, {person.id: person} if person else {}, tx_map)


@router.post("/debts/{debt_id}/settle", response_model=PersonDebtResponse)
def settle_person_debt(
    debt_id: int,
    payload: PersonDebtSettleRequest,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    debt = db.query(models.PersonDebt).filter(models.PersonDebt.id == debt_id).first()
    if not debt:
        raise HTTPException(status_code=404, detail="Acerto não encontrado.")

    person = db.query(models.Person).filter(models.Person.id == debt.person_id).first()
    debt.status = "settled"
    debt.settled_date = payload.settled_date

    tx = (
        db.query(models.FinanceTransaction)
        .filter(models.FinanceTransaction.id == debt.finance_tx_id)
        .first()
        if debt.finance_tx_id
        else None
    )

    if tx:
        tx.status = "paid"
        tx.tx_date = payload.settled_date
        if payload.account_id:
            tx.account_id = payload.account_id
        if payload.payment_method:
            tx.payment_method = payload.payment_method
        if payload.category_id is not None:
            tx.category_id = payload.category_id
    elif payload.sync_to_finance:
        if not payload.account_id:
            raise HTTPException(status_code=400, detail="Selecione uma conta do Financeiro para registrar a quitação.")
        acc = (
            db.query(models.FinanceAccount)
            .filter(models.FinanceAccount.id == payload.account_id)
            .first()
        )
        if not acc:
            raise HTTPException(status_code=404, detail="Conta do Financeiro não encontrada.")
        tx = models.FinanceTransaction(
            description=_debt_tx_description(person, debt.direction, debt.description) if person else debt.description,
            tx_type="income" if debt.direction == "owes_me" else "expense",
            amount=debt.amount,
            tx_date=payload.settled_date,
            payment_method=payload.payment_method or "pix",
            status="paid",
            is_fixed=False,
            affects_balance=True,
            account_id=acc.id,
            category_id=payload.category_id,
            notes=debt.notes,
        )
        db.add(tx)
        db.flush()
        debt.finance_tx_id = tx.id

    db.commit()
    db.refresh(debt)

    tx_map: Dict[int, models.FinanceTransaction] = {}
    if debt.finance_tx_id:
        tx_loaded = (
            db.query(models.FinanceTransaction)
            .options(joinedload(models.FinanceTransaction.account))
            .filter(models.FinanceTransaction.id == debt.finance_tx_id)
            .first()
        )
        if tx_loaded:
            tx_map[debt.finance_tx_id] = tx_loaded

    return _serialize_debt(debt, {person.id: person} if person else {}, tx_map)


@router.post("/debts/{debt_id}/reopen", response_model=PersonDebtResponse)
def reopen_person_debt(debt_id: int, db: Session = Depends(get_db)):
    _ensure_people_schema(db)
    debt = db.query(models.PersonDebt).filter(models.PersonDebt.id == debt_id).first()
    if not debt:
        raise HTTPException(status_code=404, detail="Acerto não encontrado.")

    person = db.query(models.Person).filter(models.Person.id == debt.person_id).first()
    debt.status = "open"
    debt.settled_date = None

    tx_map: Dict[int, models.FinanceTransaction] = {}
    if debt.finance_tx_id:
        tx = (
            db.query(models.FinanceTransaction)
            .options(joinedload(models.FinanceTransaction.account))
            .filter(models.FinanceTransaction.id == debt.finance_tx_id)
            .first()
        )
        if tx:
            tx.status = "pending"
            tx.tx_date = debt.due_date or debt.debt_date
            tx_map[tx.id] = tx

    db.commit()
    db.refresh(debt)
    return _serialize_debt(debt, {person.id: person} if person else {}, tx_map)


@router.delete("/debts/{debt_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_person_debt(
    debt_id: int,
    delete_finance_tx: bool = False,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    debt = db.query(models.PersonDebt).filter(models.PersonDebt.id == debt_id).first()
    if not debt:
        raise HTTPException(status_code=404, detail="Acerto não encontrado.")

    if delete_finance_tx and debt.finance_tx_id:
        tx = (
            db.query(models.FinanceTransaction)
            .filter(models.FinanceTransaction.id == debt.finance_tx_id)
            .first()
        )
        if tx:
            db.delete(tx)

    db.delete(debt)
    db.commit()


# ==================== CRUD PESSOAS ====================

@router.post("", response_model=schemas.PersonResponse, status_code=status.HTTP_201_CREATED)
def create_person(payload: schemas.PersonCreate, db: Session = Depends(get_db)):
    _ensure_people_schema(db)
    person = models.Person(**payload.model_dump())
    db.add(person)
    db.commit()
    loaded = _person_query(db).filter(models.Person.id == person.id).first()
    return _serialize_person(loaded, date.today())


@router.get("/{person_id}", response_model=schemas.PersonResponse)
def get_person(person_id: int, db: Session = Depends(get_db)):
    _ensure_people_schema(db)
    person = _person_query(db).filter(models.Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    return _serialize_person(person, date.today())


@router.patch("/{person_id}", response_model=schemas.PersonResponse)
def update_person(
    person_id: int,
    payload: schemas.PersonUpdate,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    person = _person_query(db).filter(models.Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(person, field, value)
    db.commit()
    loaded = _person_query(db).filter(models.Person.id == person_id).first()
    return _serialize_person(loaded, date.today())


@router.delete("/{person_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_person(person_id: int, db: Session = Depends(get_db)):
    _ensure_people_schema(db)
    person = db.query(models.Person).filter(models.Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    db.delete(person)
    db.commit()


# ==================== GOSTOS & COMIDAS (COM SUBCATEGORIAS) ====================

@router.post(
    "/{person_id}/preferences",
    response_model=schemas.PersonPreferenceResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_preference(
    person_id: int,
    payload: schemas.PersonPreferenceCreate,
    db: Session = Depends(get_db),
):
    _ensure_people_schema(db)
    if not db.query(models.Person).filter(models.Person.id == person_id).first():
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    pref = models.PersonPreference(person_id=person_id, **payload.model_dump())
    db.add(pref)
    db.commit()
    db.refresh(pref)
    return pref


@router.patch("/preferences/{pref_id}", response_model=schemas.PersonPreferenceResponse)
def update_preference(
    pref_id: int,
    payload: schemas.PersonPreferenceUpdate,
    db: Session = Depends(get_db),
):
    pref = db.query(models.PersonPreference).filter(models.PersonPreference.id == pref_id).first()
    if not pref:
        raise HTTPException(status_code=404, detail="Preferência não encontrada.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(pref, field, value)
    db.commit()
    db.refresh(pref)
    return pref


@router.delete("/preferences/{pref_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_preference(pref_id: int, db: Session = Depends(get_db)):
    pref = db.query(models.PersonPreference).filter(models.PersonPreference.id == pref_id).first()
    if not pref:
        raise HTTPException(status_code=404, detail="Preferência não encontrada.")
    db.delete(pref)
    db.commit()


# ==================== HORÁRIOS DA PESSOA ====================

@router.post(
    "/{person_id}/schedules",
    response_model=schemas.PersonScheduleResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_schedule(
    person_id: int,
    payload: schemas.PersonScheduleCreate,
    db: Session = Depends(get_db),
):
    if not db.query(models.Person).filter(models.Person.id == person_id).first():
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    item = models.PersonSchedule(person_id=person_id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/schedules/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_schedule(schedule_id: int, db: Session = Depends(get_db)):
    item = db.query(models.PersonSchedule).filter(models.PersonSchedule.id == schedule_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Horário não encontrado.")
    db.delete(item)
    db.commit()


# ==================== IDEIAS DE PRESENTES ====================

@router.post(
    "/{person_id}/gifts",
    response_model=schemas.PersonGiftResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_gift(
    person_id: int,
    payload: schemas.PersonGiftCreate,
    db: Session = Depends(get_db),
):
    if not db.query(models.Person).filter(models.Person.id == person_id).first():
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    gift = models.PersonGiftIdea(person_id=person_id, **payload.model_dump())
    db.add(gift)
    db.commit()
    db.refresh(gift)
    return gift


@router.patch("/gifts/{gift_id}", response_model=schemas.PersonGiftResponse)
def update_gift(
    gift_id: int,
    payload: schemas.PersonGiftUpdate,
    db: Session = Depends(get_db),
):
    gift = db.query(models.PersonGiftIdea).filter(models.PersonGiftIdea.id == gift_id).first()
    if not gift:
        raise HTTPException(status_code=404, detail="Presente não encontrado.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(gift, field, value)
    db.commit()
    db.refresh(gift)
    return gift


@router.delete("/gifts/{gift_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_gift(gift_id: int, db: Session = Depends(get_db)):
    gift = db.query(models.PersonGiftIdea).filter(models.PersonGiftIdea.id == gift_id).first()
    if not gift:
        raise HTTPException(status_code=404, detail="Presente não encontrado.")
    db.delete(gift)
    db.commit()


# ==================== DATAS IMPORTANTES ====================

@router.post(
    "/{person_id}/dates",
    response_model=schemas.PersonImportantDateResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_important_date(
    person_id: int,
    payload: schemas.PersonImportantDateCreate,
    db: Session = Depends(get_db),
):
    if not db.query(models.Person).filter(models.Person.id == person_id).first():
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    item = models.PersonImportantDate(person_id=person_id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/dates/{date_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_important_date(date_id: int, db: Session = Depends(get_db)):
    item = db.query(models.PersonImportantDate).filter(models.PersonImportantDate.id == date_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Data importante não encontrada.")
    db.delete(item)
    db.commit()


# ==================== LINKS & COISAS SALVAS ====================

@router.post(
    "/{person_id}/links",
    response_model=schemas.PersonLinkResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_person_link(
    person_id: int,
    payload: schemas.PersonLinkCreate,
    db: Session = Depends(get_db),
):
    if not db.query(models.Person).filter(models.Person.id == person_id).first():
        raise HTTPException(status_code=404, detail="Pessoa não encontrada.")
    item = models.PersonLink(person_id=person_id, **payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/links/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_person_link(link_id: int, db: Session = Depends(get_db)):
    item = db.query(models.PersonLink).filter(models.PersonLink.id == link_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item salvo não encontrado.")
    db.delete(item)
    db.commit()