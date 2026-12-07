from datetime import date, timedelta
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/gym", tags=["Gym"])


# ==================== RESUMO ====================

@router.get("/summary", response_model=schemas.GymSummaryResponse)
def get_gym_summary(db: Session = Depends(get_db)):
    today = date.today()
    week_start = today - timedelta(days=today.weekday())  # Segunda-feira
    cutoff_30 = today - timedelta(days=30)

    plans = (
        db.query(models.WorkoutPlan)
        .options(joinedload(models.WorkoutPlan.exercises))
        .filter(models.WorkoutPlan.is_active.is_(True))
        .order_by(models.WorkoutPlan.id.asc())
        .all()
    )

    logs = (
        db.query(models.WorkoutLog)
        .options(joinedload(models.WorkoutLog.set_logs))
        .order_by(models.WorkoutLog.workout_date.desc(), models.WorkoutLog.id.desc())
        .all()
    )

    metrics = (
        db.query(models.BodyMetric)
        .order_by(models.BodyMetric.metric_date.desc(), models.BodyMetric.id.desc())
        .all()
    )

    workouts_week = sum(1 for l in logs if l.workout_date >= week_start)
    logs_30 = [l for l in logs if l.workout_date >= cutoff_30]
    cardio_30 = sum(l.cardio_minutes or 0 for l in logs_30)
    durations = [l.duration_minutes for l in logs_30 if l.duration_minutes]
    avg_dur = round(sum(durations) / len(durations)) if durations else None

    latest_weight = next((m.weight_kg for m in metrics if m.weight_kg is not None), None)

    # Recordes pessoais (maior carga por exercício)
    pr_map: Dict[str, tuple[str, float, date]] = {}
    for log in logs:
        for s in log.set_logs:
            if s.weight_kg is None or s.weight_kg <= 0:
                continue
            key = s.exercise_name.strip().lower()
            prev = pr_map.get(key)
            if not prev or s.weight_kg > prev[1]:
                pr_map[key] = (s.exercise_name.strip(), s.weight_kg, log.workout_date)

    prs = [
        schemas.ExercisePR(exercise_name=name, max_weight_kg=wt, achieved_date=dt)
        for name, wt, dt in sorted(pr_map.values(), key=lambda x: x[1], reverse=True)
    ]

    return schemas.GymSummaryResponse(
        workouts_this_week=workouts_week,
        workouts_last_30d=len(logs_30),
        total_cardio_30d=cardio_30,
        avg_duration_minutes=avg_dur,
        latest_weight_kg=latest_weight,
        plans=plans,
        logs=logs[:40],
        metrics=metrics[:30],
        prs=prs[:15],
    )


# ==================== FICHAS / DIVISÕES ====================

@router.post("/plans", response_model=schemas.WorkoutPlanResponse, status_code=status.HTTP_201_CREATED)
def create_plan(payload: schemas.WorkoutPlanCreate, db: Session = Depends(get_db)):
    plan = models.WorkoutPlan(**payload.model_dump())
    db.add(plan)
    db.commit()
    return (
        db.query(models.WorkoutPlan)
        .options(joinedload(models.WorkoutPlan.exercises))
        .filter(models.WorkoutPlan.id == plan.id)
        .first()
    )


@router.patch("/plans/{plan_id}", response_model=schemas.WorkoutPlanResponse)
def update_plan(plan_id: int, payload: schemas.WorkoutPlanUpdate, db: Session = Depends(get_db)):
    plan = (
        db.query(models.WorkoutPlan)
        .options(joinedload(models.WorkoutPlan.exercises))
        .filter(models.WorkoutPlan.id == plan_id)
        .first()
    )
    if not plan:
        raise HTTPException(status_code=404, detail="Ficha de treino não encontrada.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(plan, field, value)
    db.commit()
    db.refresh(plan)
    return plan


@router.delete("/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan(plan_id: int, db: Session = Depends(get_db)):
    plan = db.query(models.WorkoutPlan).filter(models.WorkoutPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Ficha de treino não encontrada.")
    db.delete(plan)
    db.commit()


# ==================== EXERCÍCIOS DA FICHA ====================

@router.post(
    "/plans/{plan_id}/exercises",
    response_model=schemas.WorkoutExerciseResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_exercise(
    plan_id: int,
    payload: schemas.WorkoutExerciseCreate,
    db: Session = Depends(get_db),
):
    if not db.query(models.WorkoutPlan).filter(models.WorkoutPlan.id == plan_id).first():
        raise HTTPException(status_code=404, detail="Ficha de treino não encontrada.")
    ex = models.WorkoutExercise(plan_id=plan_id, **payload.model_dump())
    db.add(ex)
    db.commit()
    db.refresh(ex)
    return ex


@router.patch("/exercises/{exercise_id}", response_model=schemas.WorkoutExerciseResponse)
def update_exercise(
    exercise_id: int,
    payload: schemas.WorkoutExerciseUpdate,
    db: Session = Depends(get_db),
):
    ex = db.query(models.WorkoutExercise).filter(models.WorkoutExercise.id == exercise_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Exercício não encontrado.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(ex, field, value)
    db.commit()
    db.refresh(ex)
    return ex


@router.delete("/exercises/{exercise_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_exercise(exercise_id: int, db: Session = Depends(get_db)):
    ex = db.query(models.WorkoutExercise).filter(models.WorkoutExercise.id == exercise_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Exercício não encontrado.")
    db.delete(ex)
    db.commit()


# ==================== REGISTRO DE TREINOS ====================

@router.post("/logs", response_model=schemas.WorkoutLogResponse, status_code=status.HTTP_201_CREATED)
def create_workout_log(payload: schemas.WorkoutLogCreate, db: Session = Depends(get_db)):
    plan = None
    if payload.plan_id:
        plan = (
            db.query(models.WorkoutPlan)
            .options(joinedload(models.WorkoutPlan.exercises))
            .filter(models.WorkoutPlan.id == payload.plan_id)
            .first()
        )

    plan_name = (payload.plan_name or "").strip() or (plan.name if plan else "Treino livre")

    log = models.WorkoutLog(
        plan_id=plan.id if plan else None,
        plan_name=plan_name,
        workout_date=payload.workout_date,
        duration_minutes=payload.duration_minutes,
        cardio_minutes=payload.cardio_minutes,
        effort_rating=payload.effort_rating,
        notes=payload.notes,
    )
    db.add(log)
    db.flush()

    plan_ex_by_name = {ex.name.strip().lower(): ex for ex in (plan.exercises if plan else [])}

    for item in payload.set_logs:
        s = models.WorkoutSetLog(workout_log_id=log.id, **item.model_dump())
        db.add(s)
        # Atualiza automaticamente a carga atual na ficha se o exercício existir
        match = plan_ex_by_name.get(item.exercise_name.strip().lower())
        if match and item.weight_kg is not None:
            match.current_weight_kg = item.weight_kg

    db.commit()
    return (
        db.query(models.WorkoutLog)
        .options(joinedload(models.WorkoutLog.set_logs))
        .filter(models.WorkoutLog.id == log.id)
        .first()
    )


@router.delete("/logs/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workout_log(log_id: int, db: Session = Depends(get_db)):
    log = db.query(models.WorkoutLog).filter(models.WorkoutLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Treino não encontrado.")
    db.delete(log)
    db.commit()


# ==================== MEDIDAS & PESO ====================

@router.post("/metrics", response_model=schemas.BodyMetricResponse, status_code=status.HTTP_201_CREATED)
def create_body_metric(payload: schemas.BodyMetricCreate, db: Session = Depends(get_db)):
    metric = models.BodyMetric(**payload.model_dump())
    db.add(metric)
    db.commit()
    db.refresh(metric)
    return metric


@router.delete("/metrics/{metric_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_body_metric(metric_id: int, db: Session = Depends(get_db)):
    metric = db.query(models.BodyMetric).filter(models.BodyMetric.id == metric_id).first()
    if not metric:
        raise HTTPException(status_code=404, detail="Registro de medida não encontrado.")
    db.delete(metric)
    db.commit()