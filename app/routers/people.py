import calendar
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session, joinedload

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/people", tags=["People"])

_PEOPLE_SCHEMA_CHECKED = False

NEW_PEOPLE_COLUMNS = [
    ("foot_cm", "VARCHAR(20)"),
    ("ring_details", "VARCHAR(200)"),
    ("wrist_size", "VARCHAR(30)"),
    ("neck_size", "VARCHAR(30)"),
    ("head_size", "VARCHAR(30)"),
    ("dress_size", "VARCHAR(20)"),
    ("jacket_size", "VARCHAR(20)"),
    ("underwear_size", "VARCHAR(40)"),
    ("height", "VARCHAR(20)"),
    ("bust_cm", "VARCHAR(20)"),
    ("waist_cm", "VARCHAR(20)"),
    ("hip_cm", "VARCHAR(20)"),
]


def _ensure_people_schema(db: Session) -> None:
    global _PEOPLE_SCHEMA_CHECKED
    if _PEOPLE_SCHEMA_CHECKED:
        return

    inspector = inspect(db.bind)
    if "people" in inspector.get_table_names():
        existing = {c["name"] for c in inspector.get_columns("people")}
        added = False
        for col_name, col_type in NEW_PEOPLE_COLUMNS:
            if col_name not in existing:
                db.execute(text(f"ALTER TABLE people ADD COLUMN {col_name} {col_type}"))
                added = True
        if added:
            db.commit()

    _PEOPLE_SCHEMA_CHECKED = True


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
        bust_cm=p.bust_cm,
        waist_cm=p.waist_cm,
        hip_cm=p.hip_cm,
        other_sizes=p.other_sizes,
        favorite_color=p.favorite_color,
        favorite_food=p.favorite_food,
        likes=p.likes,
        dislikes=p.dislikes,
        allergies=p.allergies,
        notes=p.notes,
        preferences=p.preferences,
        schedules=p.schedules,
        gift_ideas=p.gift_ideas,
        important_dates=p.important_dates,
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
            or (p.instagram and term in p.instagram.lower())
            or any(
                term in pref.title.lower()
                or term in pref.category.lower()
                or term in pref.subcategory.lower()
                or (pref.notes and term in pref.notes.lower())
                for pref in p.preferences
            )
        ]

    return schemas.PeopleSummaryResponse(
        total_people=len(all_people),
        favorites_count=sum(1 for p in all_people if p.is_favorite),
        upcoming_events=upcoming,
        people=[_serialize_person(p, today) for p in filtered],
    )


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