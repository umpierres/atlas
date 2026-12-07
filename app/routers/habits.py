from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api", tags=["Habits"])


@router.post(
    "/habits",
    response_model=schemas.HabitResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_habit(payload: schemas.HabitCreate, db: Session = Depends(get_db)):
    habit = models.Habit(**payload.model_dump())
    db.add(habit)
    db.commit()
    db.refresh(habit)
    return habit


@router.get("/habits", response_model=List[schemas.HabitResponse])
def list_habits(include_inactive: bool = False, db: Session = Depends(get_db)):
    query = db.query(models.Habit)
    if not include_inactive:
        query = query.filter(models.Habit.is_active.is_(True))
    return query.order_by(models.Habit.id.asc()).all()


@router.patch("/habits/{habit_id}", response_model=schemas.HabitResponse)
def update_habit(
    habit_id: int,
    payload: schemas.HabitUpdate,
    db: Session = Depends(get_db),
):
    habit = db.query(models.Habit).filter(models.Habit.id == habit_id).first()
    if not habit:
        raise HTTPException(status_code=404, detail="Hábito não encontrado.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(habit, field, value)

    db.commit()
    db.refresh(habit)
    return habit


@router.delete("/habits/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_habit(habit_id: int, db: Session = Depends(get_db)):
    habit = db.query(models.Habit).filter(models.Habit.id == habit_id).first()
    if not habit:
        raise HTTPException(status_code=404, detail="Hábito não encontrado.")

    db.delete(habit)
    db.commit()


def _upsert_log(
    db: Session,
    habit: models.Habit,
    log_date: date,
    status_value: str,
    numeric_value: Optional[float],
    trigger: Optional[str],
    note: Optional[str],
) -> models.HabitLog:
    if habit.tracking_mode == "numeric" and numeric_value is not None and habit.daily_target:
        if numeric_value >= habit.daily_target:
            status_value = "completed"
        elif numeric_value > 0:
            status_value = "partial"
        else:
            status_value = "failed"

    log = (
        db.query(models.HabitLog)
        .filter(
            models.HabitLog.habit_id == habit.id,
            models.HabitLog.log_date == log_date,
        )
        .first()
    )
    if log:
        log.status = status_value
        if numeric_value is not None:
            log.numeric_value = numeric_value
        if trigger is not None:
            log.trigger = trigger
        if note is not None:
            log.note = note
    else:
        log = models.HabitLog(
            habit_id=habit.id,
            log_date=log_date,
            status=status_value,
            numeric_value=numeric_value,
            trigger=trigger,
            note=note,
        )
        db.add(log)
    return log


@router.post("/habits/{habit_id}/log", response_model=schemas.HabitLogResponse)
def upsert_habit_log(
    habit_id: int,
    payload: schemas.HabitLogUpsert,
    db: Session = Depends(get_db),
):
    habit = db.query(models.Habit).filter(models.Habit.id == habit_id).first()
    if not habit:
        raise HTTPException(status_code=404, detail="Hábito não encontrado.")

    log = _upsert_log(
        db=db,
        habit=habit,
        log_date=payload.log_date,
        status_value=payload.status,
        numeric_value=payload.numeric_value,
        trigger=payload.trigger,
        note=payload.note,
    )
    db.commit()
    return (
        db.query(models.HabitLog)
        .options(joinedload(models.HabitLog.habit))
        .filter(models.HabitLog.id == log.id)
        .first()
    )


@router.post("/habits/checkin", response_model=List[schemas.HabitLogResponse])
def batch_habit_checkin(
    payload: schemas.HabitBatchCheckin,
    db: Session = Depends(get_db),
):
    habits = (
        db.query(models.Habit)
        .filter(models.Habit.id.in_(payload.habit_ids))
        .all()
    )
    if not habits:
        raise HTTPException(status_code=404, detail="Nenhum hábito válido selecionado.")

    saved_ids = []
    for habit in habits:
        log = _upsert_log(
            db=db,
            habit=habit,
            log_date=payload.log_date,
            status_value=payload.status,
            numeric_value=None,
            trigger=payload.trigger,
            note=payload.note,
        )
        db.flush()
        saved_ids.append(log.id)

    db.commit()
    return (
        db.query(models.HabitLog)
        .options(joinedload(models.HabitLog.habit))
        .filter(models.HabitLog.id.in_(saved_ids))
        .all()
    )


@router.get("/habits/logs", response_model=List[schemas.HabitLogResponse])
def list_habit_logs(
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    habit_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    query = db.query(models.HabitLog).options(joinedload(models.HabitLog.habit))
    if start_date:
        query = query.filter(models.HabitLog.log_date >= start_date)
    if end_date:
        query = query.filter(models.HabitLog.log_date <= end_date)
    if habit_id:
        query = query.filter(models.HabitLog.habit_id == habit_id)

    return query.order_by(
        models.HabitLog.log_date.desc(),
        models.HabitLog.id.desc(),
    ).all()


@router.delete("/habits/logs/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_habit_log(log_id: int, db: Session = Depends(get_db)):
    log = db.query(models.HabitLog).filter(models.HabitLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Registro não encontrado.")
    db.delete(log)
    db.commit()