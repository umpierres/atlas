import base64
import re
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import inspect, text

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/selfcare", tags=["Self-Care"])

SKIN_UPLOADS_DIR = Path("uploads/skin")
SKIN_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
PERIOD_FLOW_LEVELS = {"light", "moderate", "heavy"}


# ==================== HELPERS DE CICLO E FOTO ====================

def _save_base64_photo(data_url: str) -> str:
    match = re.match(r"^data:image/(png|jpeg|jpg|webp);base64,(.+)$", data_url, re.DOTALL)
    if not match:
        raise HTTPException(status_code=400, detail="Formato de imagem inválido (use PNG, JPG ou WEBP).")

    ext = "jpg" if match.group(1) == "jpeg" else match.group(1)
    try:
        raw = base64.b64decode(match.group(2))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Falha ao decodificar a imagem.") from exc

    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="A imagem deve ter no máximo 5 MB.")

    filename = f"skin_{date.today().isoformat()}_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = SKIN_UPLOADS_DIR / filename
    filepath.write_bytes(raw)
    return f"/uploads/skin/{filename}"


def _detect_periods(cycle_logs: List[models.CycleDayLog]) -> List[Tuple[date, date]]:
    period_dates = sorted(
        {log.log_date for log in cycle_logs if log.flow_level in PERIOD_FLOW_LEVELS}
    )
    if not period_dates:
        return []

    periods: List[Tuple[date, date]] = []
    start = period_dates[0]
    end = period_dates[0]

    for current in period_dates[1:]:
        if (current - end).days <= 3:
            end = current
        else:
            periods.append((start, end))
            start = current
            end = current
    periods.append((start, end))
    return periods


def _compute_cycle_metrics(
    cycle_logs: List[models.CycleDayLog],
) -> Tuple[List[Tuple[date, date]], int, int]:
    periods = _detect_periods(cycle_logs)
    if not periods:
        return [], 28, 5

    gaps = []
    for i in range(1, len(periods)):
        gap = (periods[i][0] - periods[i - 1][0]).days
        if 18 <= gap <= 55:
            gaps.append(gap)
    avg_cycle = round(sum(gaps) / len(gaps)) if gaps else 28

    lengths = []
    for start, end in periods:
        length = (end - start).days + 1
        if 1 <= length <= 12:
            lengths.append(length)
    avg_period = round(sum(lengths) / len(lengths)) if lengths else 5

    return periods, avg_cycle, avg_period


def _phase_for_date(
    target: date,
    periods: List[Tuple[date, date]],
    avg_cycle: int,
    avg_period: int,
) -> Tuple[Optional[int], Optional[str], Optional[str]]:
    past = [p for p in periods if p[0] <= target]
    if not past:
        return None, None, None

    latest_start, latest_end = past[-1]
    cycle_day = (target - latest_start).days + 1

    if latest_start <= target <= latest_end or cycle_day <= avg_period:
        return cycle_day, "Menstrual", "Dias de fluxo. Foco em conforto, descanso e hidratação."
    if cycle_day < max(avg_period + 1, avg_cycle - 16):
        return cycle_day, "Folicular", "Energia em alta; pele tende a responder melhor."
    if cycle_day <= avg_cycle - 12:
        return cycle_day, "Ovulatória", "Pico hormonal e maior disposição."
    if cycle_day <= avg_cycle:
        return cycle_day, "Lútea / TPM", "Maior propensão a oleosidade, espinhas e variação de humor."
    return cycle_day, "Ciclo estendido", "Passou da previsão média — registre o fluxo assim que iniciar."


# ==================== CONTEXTO DIÁRIO ====================

@router.get("/context", response_model=List[schemas.DailyContextResponse])
def list_daily_contexts(
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
):
    query = db.query(models.DailyContext)
    if start_date:
        query = query.filter(models.DailyContext.context_date >= start_date)
    if end_date:
        query = query.filter(models.DailyContext.context_date <= end_date)
    return query.order_by(models.DailyContext.context_date.desc()).all()


@router.post("/context", response_model=schemas.DailyContextResponse)
def upsert_daily_context(
    payload: schemas.DailyContextUpsert,
    db: Session = Depends(get_db),
):
    ctx = (
        db.query(models.DailyContext)
        .filter(models.DailyContext.context_date == payload.context_date)
        .first()
    )
    data = payload.model_dump(exclude_unset=True)

    if ctx:
        for field, value in data.items():
            if field != "context_date":
                setattr(ctx, field, value)
    else:
        ctx = models.DailyContext(**data)
        db.add(ctx)

    db.commit()
    db.refresh(ctx)
    return ctx

_PRODUCT_SCHEMA_CHECKED = False


def _ensure_product_schema(db: Session) -> None:
    global _PRODUCT_SCHEMA_CHECKED
    if _PRODUCT_SCHEMA_CHECKED:
        return
    inspector = inspect(db.bind)
    if "products" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("products")}
        if "routine_slot" not in cols:
            db.execute(text("ALTER TABLE products ADD COLUMN routine_slot VARCHAR(30)"))
            db.commit()
    _PRODUCT_SCHEMA_CHECKED = True


# ==================== PRATELEIRA DE PRODUTOS ====================

@router.post(
    "/products",
    response_model=schemas.ProductResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_product(payload: schemas.ProductCreate, db: Session = Depends(get_db)):
    _ensure_product_schema(db)
    product = models.Product(**payload.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@router.get("/products", response_model=List[schemas.ProductResponse])
def list_products(area: Optional[str] = None, db: Session = Depends(get_db)):
    _ensure_product_schema(db)
    query = db.query(models.Product)
    if area:
        query = query.filter(models.Product.area == area)
    return query.order_by(models.Product.area.asc(), models.Product.name.asc()).all()


@router.patch("/products/{product_id}", response_model=schemas.ProductResponse)
def update_product(
    product_id: int,
    payload: schemas.ProductUpdate,
    db: Session = Depends(get_db),
):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(product, field, value)
    db.commit()
    db.refresh(product)
    return product


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")
    db.delete(product)
    db.commit()


# ==================== PELE & ESPINHAS ====================

@router.post(
    "/skin",
    response_model=schemas.SkinEntryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_skin_entry(payload: schemas.SkinEntryCreate, db: Session = Depends(get_db)):
    photo_path = None
    if payload.photo_data_url:
        photo_path = _save_base64_photo(payload.photo_data_url)

    data = payload.model_dump(exclude={"related_habit_ids", "photo_data_url"})
    entry = models.SkinEntry(**data, photo_path=photo_path)
    if entry.status == "resolvida":
        entry.resolved_date = date.today()

    if payload.related_habit_ids:
        entry.related_habits = (
            db.query(models.Habit)
            .filter(models.Habit.id.in_(payload.related_habit_ids))
            .all()
        )

    db.add(entry)
    db.commit()
    return (
        db.query(models.SkinEntry)
        .options(joinedload(models.SkinEntry.related_habits))
        .filter(models.SkinEntry.id == entry.id)
        .first()
    )


@router.get("/skin", response_model=List[schemas.SkinEntryResponse])
def list_skin_entries(db: Session = Depends(get_db)):
    return (
        db.query(models.SkinEntry)
        .options(joinedload(models.SkinEntry.related_habits))
        .order_by(models.SkinEntry.entry_date.desc(), models.SkinEntry.id.desc())
        .all()
    )


@router.patch("/skin/{entry_id}", response_model=schemas.SkinEntryResponse)
def update_skin_entry(
    entry_id: int,
    payload: schemas.SkinEntryUpdate,
    db: Session = Depends(get_db),
):
    entry = (
        db.query(models.SkinEntry)
        .options(joinedload(models.SkinEntry.related_habits))
        .filter(models.SkinEntry.id == entry_id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Registro de pele não encontrado.")

    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(entry, field, value)

    if "status" in data:
        if data["status"] == "resolvida":
            entry.resolved_date = date.today()
        else:
            entry.resolved_date = None

    db.commit()
    db.refresh(entry)
    return entry


@router.delete("/skin/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_skin_entry(entry_id: int, db: Session = Depends(get_db)):
    entry = db.query(models.SkinEntry).filter(models.SkinEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Registro de pele não encontrado.")
    if entry.photo_path:
        local_file = Path(entry.photo_path.lstrip("/"))
        if local_file.exists():
            local_file.unlink(missing_ok=True)
    db.delete(entry)
    db.commit()


# ==================== CICLO MENSTRUAL (DIA A DIA) ====================

@router.post("/cycle/day", response_model=schemas.CycleDayResponse)
def upsert_cycle_day(payload: schemas.CycleDayUpsert, db: Session = Depends(get_db)):
    log = (
        db.query(models.CycleDayLog)
        .filter(models.CycleDayLog.log_date == payload.log_date)
        .first()
    )
    if log:
        for field, value in payload.model_dump(exclude={"log_date"}).items():
            setattr(log, field, value)
    else:
        log = models.CycleDayLog(**payload.model_dump())
        db.add(log)

    db.commit()
    db.refresh(log)
    return log


@router.post("/cycle/period-range", response_model=List[schemas.CycleDayResponse])
def create_period_range(
    payload: schemas.CyclePeriodRangeCreate,
    db: Session = Depends(get_db),
):
    if payload.end_date < payload.start_date:
        raise HTTPException(status_code=400, detail="Data final não pode ser anterior à inicial.")
    if (payload.end_date - payload.start_date).days > 15:
        raise HTTPException(status_code=400, detail="Intervalo máximo por lançamento é de 15 dias.")

    saved = []
    current = payload.start_date
    while current <= payload.end_date:
        log = (
            db.query(models.CycleDayLog)
            .filter(models.CycleDayLog.log_date == current)
            .first()
        )
        if log:
            log.flow_level = payload.flow_level
            if payload.symptoms:
                log.symptoms = payload.symptoms
            if payload.notes:
                log.notes = payload.notes
        else:
            log = models.CycleDayLog(
                log_date=current,
                flow_level=payload.flow_level,
                symptoms=payload.symptoms,
                notes=payload.notes,
            )
            db.add(log)
        db.flush()
        saved.append(log)
        current += timedelta(days=1)

    db.commit()
    return saved


@router.get("/cycle/days", response_model=List[schemas.CycleDayResponse])
def list_cycle_days(
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
):
    query = db.query(models.CycleDayLog)
    if start_date:
        query = query.filter(models.CycleDayLog.log_date >= start_date)
    if end_date:
        query = query.filter(models.CycleDayLog.log_date <= end_date)
    return query.order_by(models.CycleDayLog.log_date.desc()).all()


@router.delete("/cycle/day/{log_date}", status_code=status.HTTP_204_NO_CONTENT)
def delete_cycle_day(log_date: date, db: Session = Depends(get_db)):
    log = (
        db.query(models.CycleDayLog)
        .filter(models.CycleDayLog.log_date == log_date)
        .first()
    )
    if not log:
        raise HTTPException(status_code=404, detail="Registro do dia não encontrado.")
    db.delete(log)
    db.commit()


@router.get("/cycle/summary", response_model=schemas.CycleSummaryResponse)
def get_cycle_summary(db: Session = Depends(get_db)):
    logs = db.query(models.CycleDayLog).all()
    periods, avg_cycle, avg_period = _compute_cycle_metrics(logs)
    if not periods:
        return schemas.CycleSummaryResponse(
            has_data=False,
            avg_cycle_length=28,
            avg_period_length=5,
        )

    today = date.today()
    cycle_day, phase, desc = _phase_for_date(today, periods, avg_cycle, avg_period)
    latest_start, latest_end = periods[-1]

    today_log = next((l for l in logs if l.log_date == today), None)
    is_on_period = bool(
        (today_log and today_log.flow_level in PERIOD_FLOW_LEVELS)
        or (latest_start <= today <= latest_end)
    )

    next_predicted = latest_start + timedelta(days=avg_cycle)
    days_until = (next_predicted - today).days

    detected: List[schemas.DetectedPeriod] = []
    for idx, (start, end) in enumerate(periods):
        gap = (start - periods[idx - 1][0]).days if idx > 0 else None
        detected.append(
            schemas.DetectedPeriod(
                start_date=start,
                end_date=end,
                length_days=(end - start).days + 1,
                cycle_gap_days=gap,
            )
        )
    detected.reverse()

    return schemas.CycleSummaryResponse(
        has_data=True,
        avg_cycle_length=avg_cycle,
        avg_period_length=avg_period,
        current_cycle_day=cycle_day,
        current_phase=phase,
        phase_description=desc,
        next_predicted_date=next_predicted,
        days_until_next=days_until,
        is_on_period=is_on_period,
        periods=detected,
    )


# ==================== CABELO ====================

@router.post(
    "/hair",
    response_model=schemas.HairLogResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_hair_log(payload: schemas.HairLogCreate, db: Session = Depends(get_db)):
    data = payload.model_dump(exclude={"product_ids"})
    log = models.HairLog(**data)
    if payload.product_ids:
        log.products = (
            db.query(models.Product)
            .filter(models.Product.id.in_(payload.product_ids))
            .all()
        )
    db.add(log)
    db.commit()
    return (
        db.query(models.HairLog)
        .options(joinedload(models.HairLog.products))
        .filter(models.HairLog.id == log.id)
        .first()
    )


@router.get("/hair", response_model=List[schemas.HairLogResponse])
def list_hair_logs(db: Session = Depends(get_db)):
    return (
        db.query(models.HairLog)
        .options(joinedload(models.HairLog.products))
        .order_by(models.HairLog.log_date.desc(), models.HairLog.id.desc())
        .all()
    )


@router.delete("/hair/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_hair_log(log_id: int, db: Session = Depends(get_db)):
    log = db.query(models.HairLog).filter(models.HairLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Registro capilar não encontrado.")
    db.delete(log)
    db.commit()


# ==================== INSIGHTS AUTOMÁTICOS (CRUZAMENTO REAL) ====================

@router.get("/insights", response_model=schemas.InsightsResponse)
def get_selfcare_insights(db: Session = Depends(get_db)):
    today = date.today()
    cutoff_30 = today - timedelta(days=30)

    skin_entries = db.query(models.SkinEntry).all()
    habits = db.query(models.Habit).filter(models.Habit.is_active.is_(True)).all()
    habit_logs = db.query(models.HabitLog).all()
    cycle_logs = db.query(models.CycleDayLog).all()
    hair_logs = (
        db.query(models.HairLog)
        .order_by(models.HairLog.log_date.desc())
        .all()
    )

    # 1. Evolução da pele
    active_acne = sum(s.acne_count for s in skin_entries if s.status != "resolvida")
    recent_skin = [s for s in skin_entries if s.entry_date >= cutoff_30]
    acne_30d = sum(s.acne_count for s in recent_skin)

    loc_counts: Dict[str, int] = {}
    for s in recent_skin:
        loc_counts[s.location] = loc_counts.get(s.location, 0) + s.acne_count
    top_location = max(loc_counts.items(), key=lambda kv: kv[1])[0] if loc_counts else None

    resolve_durations = [
        (s.resolved_date - s.entry_date).days
        for s in skin_entries
        if s.resolved_date and s.resolved_date >= s.entry_date
    ]
    avg_resolve = (
        round(sum(resolve_durations) / len(resolve_durations), 1)
        if resolve_durations
        else None
    )

    # 2. Espinhas por fase do ciclo
    periods, avg_cycle, avg_period = _compute_cycle_metrics(cycle_logs)
    acne_by_phase: Dict[str, int] = {}
    if periods:
        for s in skin_entries:
            _, phase, _ = _phase_for_date(s.entry_date, periods, avg_cycle, avg_period)
            if phase:
                acne_by_phase[phase] = acne_by_phase.get(phase, 0) + s.acne_count

    # 3. Quebra de hábito -> Espinhas em 1 a 3 dias
    acne_dates = {s.entry_date for s in skin_entries if s.acne_count > 0}
    correlations: List[schemas.HabitAcneCorrelation] = []
    for habit in habits:
        if not habit.affects_skin_health:
            continue
        broken_dates = {
            l.log_date
            for l in habit_logs
            if l.habit_id == habit.id and l.status in {"failed", "partial"}
        }
        if not broken_dates:
            continue
        followed = 0
        for d in broken_dates:
            if any((d + timedelta(days=offset)) in acne_dates for offset in (1, 2, 3)):
                followed += 1
        rate = round((followed / len(broken_dates)) * 100)
        correlations.append(
            schemas.HabitAcneCorrelation(
                habit_id=habit.id,
                habit_name=habit.name,
                broken_days=len(broken_dates),
                followed_by_acne_days=followed,
                rate_percent=rate,
            )
        )
    correlations.sort(key=lambda c: (c.rate_percent, c.broken_days), reverse=True)

    # 4. Cronograma Capilar (30 dias)
    recent_hair = [h for h in hair_logs if h.log_date >= cutoff_30]
    h_count = sum(1 for h in recent_hair if h.treatment_type == "Hidratação")
    n_count = sum(1 for h in recent_hair if h.treatment_type == "Nutrição")
    r_count = sum(1 for h in recent_hair if h.treatment_type == "Reconstrução")

    days_since_hair = (today - hair_logs[0].log_date).days if hair_logs else None
    if h_count <= n_count:
        next_hair = "Hidratação"
    elif n_count <= r_count or r_count >= 2:
        next_hair = "Nutrição"
    else:
        next_hair = "Reconstrução"

    return schemas.InsightsResponse(
        active_acne_count=active_acne,
        acne_last_30_days=acne_30d,
        avg_days_to_resolve=avg_resolve,
        top_location=top_location,
        acne_by_phase=acne_by_phase,
        habit_correlations=correlations,
        hair_30d_counts={"H": h_count, "N": n_count, "R": r_count},
        hair_days_since_last=days_since_hair,
        hair_next_suggestion=next_hair,
    )