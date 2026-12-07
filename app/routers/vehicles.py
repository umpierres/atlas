from datetime import date, timedelta
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/vehicles", tags=["Vehicles"])


# ==================== HELPERS ====================

def _create_finance_expense(
    db: Session,
    account_id: int,
    description: str,
    amount: float,
    tx_date: date,
    tx_status: str,
    notes: Optional[str] = None,
) -> Optional[int]:
    if amount <= 0:
        return None

    acc = db.query(models.FinanceAccount).filter(models.FinanceAccount.id == account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Conta financeira selecionada não encontrada.")

    cat = (
        db.query(models.FinanceCategory)
        .filter(
            models.FinanceCategory.category_type == "expense",
            models.FinanceCategory.name.ilike("%veículo%"),
        )
        .first()
    )
    if not cat:
        cat = (
            db.query(models.FinanceCategory)
            .filter(
                models.FinanceCategory.category_type == "expense",
                models.FinanceCategory.name.ilike("%transporte%"),
            )
            .first()
        )

    tx = models.FinanceTransaction(
        description=description[:200],
        tx_type="expense",
        amount=round(amount, 2),
        tx_date=tx_date,
        payment_method="credit" if acc.account_type == "credit_card" else "pix",
        status=tx_status,
        account_id=acc.id,
        category_id=cat.id if cat else None,
        notes=notes,
    )
    db.add(tx)
    db.flush()
    return tx.id


def _compute_fuel_efficiency(
    logs: List[models.VehicleFuelLog],
) -> tuple[Dict[int, Optional[float]], Optional[float]]:
    ordered = sorted(logs, key=lambda l: (l.odometer_km, l.fuel_date, l.id))
    per_log: Dict[int, Optional[float]] = {}
    anchor_km: Optional[int] = None
    accumulated_liters = 0.0
    valid_ratios: List[float] = []

    for log in ordered:
        if anchor_km is None:
            per_log[log.id] = None
            if log.full_tank:
                anchor_km = log.odometer_km
                accumulated_liters = 0.0
            continue

        accumulated_liters += log.liters
        if log.full_tank:
            dist = log.odometer_km - anchor_km
            if dist > 0 and accumulated_liters > 0:
                ratio = round(dist / accumulated_liters, 2)
                per_log[log.id] = ratio
                valid_ratios.append(ratio)
            else:
                per_log[log.id] = None
            anchor_km = log.odometer_km
            accumulated_liters = 0.0
        else:
            per_log[log.id] = None

    avg = round(sum(valid_ratios) / len(valid_ratios), 2) if valid_ratios else None
    return per_log, avg


def _build_alerts(
    vehicles: List[models.Vehicle],
    maintenances: List[models.VehicleMaintenance],
    documents: List[models.VehicleDocument],
) -> List[schemas.VehicleAlertItem]:
    today = date.today()
    vehicle_map = {v.id: v for v in vehicles}
    alerts: List[schemas.VehicleAlertItem] = []

    # Alertas de manutenção (por km ou data)
    for m in maintenances:
        v = vehicle_map.get(m.vehicle_id)
        if not v:
            continue

        if m.status == "scheduled":
            diff_days = (m.service_date - today).days
            sev = "overdue" if diff_days < 0 else "soon" if diff_days <= 10 else "upcoming"
            detail = (
                f"Atrasada há {abs(diff_days)} dia(s)"
                if diff_days < 0
                else "Agendada para hoje"
                if diff_days == 0
                else f"Em {diff_days} dia(s)"
            )
            alerts.append(
                schemas.VehicleAlertItem(
                    alert_type="maintenance_date",
                    severity=sev,
                    vehicle_id=v.id,
                    vehicle_name=v.name,
                    title=f"{m.category}: {m.description}",
                    detail=detail,
                    due_date=m.service_date,
                    due_km=m.odometer_km,
                    amount=m.cost if m.cost > 0 else None,
                    source_id=m.id,
                )
            )
            continue

        # Manutenção concluída que definiu próxima troca por km
        if m.next_due_km is not None:
            km_left = m.next_due_km - v.current_km
            if km_left <= 600:
                sev = "overdue" if km_left <= 0 else "soon" if km_left <= 250 else "upcoming"
                detail = (
                    f"Passou {abs(km_left)} km (meta: {m.next_due_km:,} km)".replace(",", ".")
                    if km_left <= 0
                    else f"Faltam {km_left:,} km (aos {m.next_due_km:,} km)".replace(",", ".")
                )
                alerts.append(
                    schemas.VehicleAlertItem(
                        alert_type="maintenance_km",
                        severity=sev,
                        vehicle_id=v.id,
                        vehicle_name=v.name,
                        title=f"Próxima: {m.category}",
                        detail=detail,
                        due_km=m.next_due_km,
                        source_id=m.id,
                    )
                )

        # Manutenção concluída que definiu próxima troca por data
        if m.next_due_date is not None:
            diff_days = (m.next_due_date - today).days
            if diff_days <= 30:
                sev = "overdue" if diff_days < 0 else "soon" if diff_days <= 7 else "upcoming"
                detail = (
                    f"Venceu há {abs(diff_days)} dia(s)"
                    if diff_days < 0
                    else "Vence hoje"
                    if diff_days == 0
                    else f"Em {diff_days} dia(s)"
                )
                alerts.append(
                    schemas.VehicleAlertItem(
                        alert_type="maintenance_date",
                        severity=sev,
                        vehicle_id=v.id,
                        vehicle_name=v.name,
                        title=f"Próxima: {m.category}",
                        detail=detail,
                        due_date=m.next_due_date,
                        source_id=m.id,
                    )
                )

    # Alertas de documentos / IPVA / Seguro pendentes
    for d in documents:
        if d.status != "pending":
            continue
        v = vehicle_map.get(d.vehicle_id)
        if not v:
            continue
        diff_days = (d.due_date - today).days
        if diff_days <= 45:
            sev = "overdue" if diff_days < 0 else "soon" if diff_days <= 10 else "upcoming"
            detail = (
                f"Vencido há {abs(diff_days)} dia(s)"
                if diff_days < 0
                else "Vence hoje"
                if diff_days == 0
                else f"Vence em {diff_days} dia(s)"
            )
            alerts.append(
                schemas.VehicleAlertItem(
                    alert_type="document",
                    severity=sev,
                    vehicle_id=v.id,
                    vehicle_name=v.name,
                    title=f"{d.doc_type}: {d.title}",
                    detail=detail,
                    due_date=d.due_date,
                    amount=d.amount if d.amount > 0 else None,
                    source_id=d.id,
                )
            )

    order = {"overdue": 0, "soon": 1, "upcoming": 2}
    alerts.sort(key=lambda a: (order[a.severity], a.due_date or date.max))
    return alerts


# ==================== VEÍCULOS (CRUD + SUMMARY) ====================

@router.get("/summary", response_model=schemas.VehicleSummaryResponse)
def get_vehicles_summary(db: Session = Depends(get_db)):
    vehicles = (
        db.query(models.Vehicle)
        .filter(models.Vehicle.is_active.is_(True))
        .order_by(models.Vehicle.id.asc())
        .all()
    )
    maintenances = db.query(models.VehicleMaintenance).all()
    fuel_logs = db.query(models.VehicleFuelLog).all()
    documents = db.query(models.VehicleDocument).all()

    cutoff_30 = date.today() - timedelta(days=30)
    alerts = _build_alerts(vehicles, maintenances, documents)

    vehicle_items: List[schemas.VehicleResponse] = []
    for v in vehicles:
        v_fuel = [f for f in fuel_logs if f.vehicle_id == v.id]
        v_maint = [m for m in maintenances if m.vehicle_id == v.id]
        v_docs = [d for d in documents if d.vehicle_id == v.id]

        _, avg_kml = _compute_fuel_efficiency(v_fuel)

        spent_30 = (
            sum(f.total_cost for f in v_fuel if f.fuel_date >= cutoff_30)
            + sum(m.cost for m in v_maint if m.status == "done" and m.service_date >= cutoff_30)
            + sum(d.amount for d in v_docs if d.status == "paid" and d.due_date >= cutoff_30)
        )
        spent_all = (
            sum(f.total_cost for f in v_fuel)
            + sum(m.cost for m in v_maint if m.status == "done")
            + sum(d.amount for d in v_docs if d.status == "paid")
        )
        alert_count = sum(1 for a in alerts if a.vehicle_id == v.id)

        vehicle_items.append(
            schemas.VehicleResponse(
                id=v.id,
                name=v.name,
                vehicle_type=v.vehicle_type,
                brand=v.brand,
                model=v.model,
                year=v.year,
                plate=v.plate,
                current_km=v.current_km,
                fuel_type=v.fuel_type,
                notes=v.notes,
                avg_km_per_liter=avg_kml,
                total_spent_30d=round(spent_30, 2),
                total_spent_all=round(spent_all, 2),
                pending_alerts_count=alert_count,
            )
        )

    fuel_30 = round(sum(f.total_cost for f in fuel_logs if f.fuel_date >= cutoff_30), 2)
    maint_30 = round(
        sum(m.cost for m in maintenances if m.status == "done" and m.service_date >= cutoff_30),
        2,
    )
    docs_30 = round(
        sum(d.amount for d in documents if d.status == "paid" and d.due_date >= cutoff_30),
        2,
    )
    docs_pending = round(sum(d.amount for d in documents if d.status == "pending"), 2)

    return schemas.VehicleSummaryResponse(
        vehicles=vehicle_items,
        alerts=alerts,
        total_spent_30d=round(fuel_30 + maint_30 + docs_30, 2),
        total_fuel_30d=fuel_30,
        total_maintenance_30d=maint_30,
        total_docs_pending=docs_pending,
    )


@router.post("", response_model=schemas.VehicleResponse, status_code=status.HTTP_201_CREATED)
def create_vehicle(payload: schemas.VehicleCreate, db: Session = Depends(get_db)):
    v = models.Vehicle(**payload.model_dump())
    db.add(v)
    db.commit()
    db.refresh(v)
    return schemas.VehicleResponse(
        id=v.id,
        name=v.name,
        vehicle_type=v.vehicle_type,
        brand=v.brand,
        model=v.model,
        year=v.year,
        plate=v.plate,
        current_km=v.current_km,
        fuel_type=v.fuel_type,
        notes=v.notes,
    )


@router.patch("/{vehicle_id}", response_model=schemas.VehicleResponse)
def update_vehicle(
    vehicle_id: int,
    payload: schemas.VehicleUpdate,
    db: Session = Depends(get_db),
):
    v = db.query(models.Vehicle).filter(models.Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Veículo não encontrado.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(v, field, value)
    db.commit()
    db.refresh(v)
    return schemas.VehicleResponse(
        id=v.id,
        name=v.name,
        vehicle_type=v.vehicle_type,
        brand=v.brand,
        model=v.model,
        year=v.year,
        plate=v.plate,
        current_km=v.current_km,
        fuel_type=v.fuel_type,
        notes=v.notes,
    )


@router.delete("/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vehicle(vehicle_id: int, db: Session = Depends(get_db)):
    v = db.query(models.Vehicle).filter(models.Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Veículo não encontrado.")
    db.delete(v)
    db.commit()


# ==================== MANUTENÇÕES ====================

@router.get("/maintenances", response_model=List[schemas.VehicleMaintenanceResponse])
def list_maintenances(vehicle_id: Optional[int] = None, db: Session = Depends(get_db)):
    query = db.query(models.VehicleMaintenance).options(
        joinedload(models.VehicleMaintenance.vehicle)
    )
    if vehicle_id:
        query = query.filter(models.VehicleMaintenance.vehicle_id == vehicle_id)
    return query.order_by(
        models.VehicleMaintenance.service_date.desc(),
        models.VehicleMaintenance.id.desc(),
    ).all()


@router.post(
    "/maintenances",
    response_model=schemas.VehicleMaintenanceResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_maintenance(payload: schemas.VehicleMaintenanceCreate, db: Session = Depends(get_db)):
    v = db.query(models.Vehicle).filter(models.Vehicle.id == payload.vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Veículo não encontrado.")

    tx_id = None
    if payload.add_to_finance and payload.finance_account_id and payload.cost > 0:
        tx_id = _create_finance_expense(
            db=db,
            account_id=payload.finance_account_id,
            description=f"{v.name} · {payload.category}: {payload.description}",
            amount=payload.cost,
            tx_date=payload.service_date,
            tx_status="paid" if payload.status == "done" else "pending",
            notes=payload.notes,
        )

    data = payload.model_dump(exclude={"add_to_finance", "finance_account_id"})
    item = models.VehicleMaintenance(**data, finance_tx_id=tx_id)
    db.add(item)

    if payload.status == "done" and payload.odometer_km and payload.odometer_km > v.current_km:
        v.current_km = payload.odometer_km

    db.commit()
    return (
        db.query(models.VehicleMaintenance)
        .options(joinedload(models.VehicleMaintenance.vehicle))
        .filter(models.VehicleMaintenance.id == item.id)
        .first()
    )


@router.patch("/maintenances/{item_id}", response_model=schemas.VehicleMaintenanceResponse)
def update_maintenance(
    item_id: int,
    payload: schemas.VehicleMaintenanceUpdate,
    db: Session = Depends(get_db),
):
    item = (
        db.query(models.VehicleMaintenance)
        .options(joinedload(models.VehicleMaintenance.vehicle))
        .filter(models.VehicleMaintenance.id == item_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Manutenção não encontrada.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, value)

    if item.status == "done" and item.odometer_km and item.vehicle and item.odometer_km > item.vehicle.current_km:
        item.vehicle.current_km = item.odometer_km

    db.commit()
    db.refresh(item)
    return item


@router.delete("/maintenances/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_maintenance(item_id: int, db: Session = Depends(get_db)):
    item = db.query(models.VehicleMaintenance).filter(models.VehicleMaintenance.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Manutenção não encontrada.")
    db.delete(item)
    db.commit()


# ==================== ABASTECIMENTOS ====================

@router.get("/fuel", response_model=List[schemas.VehicleFuelResponse])
def list_fuel_logs(vehicle_id: Optional[int] = None, db: Session = Depends(get_db)):
    query = db.query(models.VehicleFuelLog).options(joinedload(models.VehicleFuelLog.vehicle))
    if vehicle_id:
        query = query.filter(models.VehicleFuelLog.vehicle_id == vehicle_id)
    logs = query.order_by(
        models.VehicleFuelLog.fuel_date.desc(),
        models.VehicleFuelLog.odometer_km.desc(),
        models.VehicleFuelLog.id.desc(),
    ).all()

    by_vehicle: Dict[int, List[models.VehicleFuelLog]] = {}
    for log in logs:
        by_vehicle.setdefault(log.vehicle_id, []).append(log)

    eff_map: Dict[int, Optional[float]] = {}
    for vlogs in by_vehicle.values():
        ratios, _ = _compute_fuel_efficiency(vlogs)
        eff_map.update(ratios)

    return [
        schemas.VehicleFuelResponse(
            id=l.id,
            vehicle_id=l.vehicle_id,
            vehicle_name=l.vehicle_name,
            fuel_date=l.fuel_date,
            odometer_km=l.odometer_km,
            liters=l.liters,
            price_per_liter=l.price_per_liter,
            total_cost=l.total_cost,
            fuel_type=l.fuel_type,
            full_tank=l.full_tank,
            station_name=l.station_name,
            km_per_liter=eff_map.get(l.id),
            finance_tx_id=l.finance_tx_id,
            notes=l.notes,
        )
        for l in logs
    ]


@router.post("/fuel", response_model=schemas.VehicleFuelResponse, status_code=status.HTTP_201_CREATED)
def create_fuel_log(payload: schemas.VehicleFuelCreate, db: Session = Depends(get_db)):
    v = db.query(models.Vehicle).filter(models.Vehicle.id == payload.vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Veículo não encontrado.")

    total = round(payload.total_cost if payload.total_cost else payload.liters * payload.price_per_liter, 2)

    tx_id = None
    if payload.add_to_finance and payload.finance_account_id and total > 0:
        tx_id = _create_finance_expense(
            db=db,
            account_id=payload.finance_account_id,
            description=f"Abastecimento · {v.name} ({payload.liters:.2f}L)",
            amount=total,
            tx_date=payload.fuel_date,
            tx_status="paid",
            notes=payload.station_name or payload.notes,
        )

    data = payload.model_dump(exclude={"add_to_finance", "finance_account_id", "total_cost"})
    log = models.VehicleFuelLog(**data, total_cost=total, finance_tx_id=tx_id)
    db.add(log)

    if payload.odometer_km > v.current_km:
        v.current_km = payload.odometer_km

    db.commit()

    all_v_logs = (
        db.query(models.VehicleFuelLog)
        .filter(models.VehicleFuelLog.vehicle_id == v.id)
        .all()
    )
    eff_map, _ = _compute_fuel_efficiency(all_v_logs)

    return schemas.VehicleFuelResponse(
        id=log.id,
        vehicle_id=log.vehicle_id,
        vehicle_name=v.name,
        fuel_date=log.fuel_date,
        odometer_km=log.odometer_km,
        liters=log.liters,
        price_per_liter=log.price_per_liter,
        total_cost=log.total_cost,
        fuel_type=log.fuel_type,
        full_tank=log.full_tank,
        station_name=log.station_name,
        km_per_liter=eff_map.get(log.id),
        finance_tx_id=log.finance_tx_id,
        notes=log.notes,
    )


@router.delete("/fuel/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_fuel_log(log_id: int, db: Session = Depends(get_db)):
    log = db.query(models.VehicleFuelLog).filter(models.VehicleFuelLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Abastecimento não encontrado.")
    db.delete(log)
    db.commit()


# ==================== DOCUMENTOS, IPVA & SEGURO ====================

@router.get("/documents", response_model=List[schemas.VehicleDocumentResponse])
def list_documents(vehicle_id: Optional[int] = None, db: Session = Depends(get_db)):
    query = db.query(models.VehicleDocument).options(joinedload(models.VehicleDocument.vehicle))
    if vehicle_id:
        query = query.filter(models.VehicleDocument.vehicle_id == vehicle_id)
    return query.order_by(
        models.VehicleDocument.status.desc(),  # pending primeiro
        models.VehicleDocument.due_date.asc(),
    ).all()


@router.post(
    "/documents",
    response_model=schemas.VehicleDocumentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_document(payload: schemas.VehicleDocumentCreate, db: Session = Depends(get_db)):
    v = db.query(models.Vehicle).filter(models.Vehicle.id == payload.vehicle_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Veículo não encontrado.")

    tx_id = None
    if payload.add_to_finance and payload.finance_account_id and payload.amount > 0:
        tx_id = _create_finance_expense(
            db=db,
            account_id=payload.finance_account_id,
            description=f"{v.name} · {payload.doc_type}: {payload.title}",
            amount=payload.amount,
            tx_date=payload.due_date,
            tx_status=payload.status,
            notes=payload.notes,
        )

    data = payload.model_dump(exclude={"add_to_finance", "finance_account_id"})
    doc = models.VehicleDocument(**data, finance_tx_id=tx_id)
    db.add(doc)
    db.commit()
    return (
        db.query(models.VehicleDocument)
        .options(joinedload(models.VehicleDocument.vehicle))
        .filter(models.VehicleDocument.id == doc.id)
        .first()
    )


@router.patch("/documents/{doc_id}", response_model=schemas.VehicleDocumentResponse)
def update_document(
    doc_id: int,
    payload: schemas.VehicleDocumentUpdate,
    db: Session = Depends(get_db),
):
    doc = (
        db.query(models.VehicleDocument)
        .options(joinedload(models.VehicleDocument.vehicle))
        .filter(models.VehicleDocument.id == doc_id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Documento não encontrado.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(doc, field, value)

    if doc.finance_tx_id and payload.status:
        tx = (
            db.query(models.FinanceTransaction)
            .filter(models.FinanceTransaction.id == doc.finance_tx_id)
            .first()
        )
        if tx:
            tx.status = payload.status

    db.commit()
    db.refresh(doc)
    return doc


@router.delete("/documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(doc_id: int, db: Session = Depends(get_db)):
    doc = db.query(models.VehicleDocument).filter(models.VehicleDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento não encontrado.")
    db.delete(doc)
    db.commit()