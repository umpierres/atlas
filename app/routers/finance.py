import calendar
import csv
import io
import threading
import uuid
from datetime import date
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, inspect, text
from sqlalchemy.orm import Session, joinedload

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/api/finance", tags=["Finance"])

_SCHEMA_LOCK = threading.Lock()
_SCHEMA_CHECKED = False

DEFAULT_CATEGORIES = [
    ("Salário", "income", "sage", None),
    ("Freelance / Extra", "income", "sage", None),
    ("Moradia / Contas", "expense", "violet", None),
    ("Alimentação", "expense", "amber", None),
    ("Transporte / Veículo", "expense", "coral", None),
    ("Saúde & Autocuidado", "expense", "rose", None),
    ("Estudos", "expense", "violet", None),
    ("Lazer", "expense", "amber", None),
    ("Assinaturas", "expense", "neutral", None),
    ("Outros", "expense", "neutral", None),
]

MONTH_SHORT_PT = ["", "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]


def _ensure_defaults(db: Session) -> None:
    global _SCHEMA_CHECKED
    if not _SCHEMA_CHECKED:
        with _SCHEMA_LOCK:
            if not _SCHEMA_CHECKED:
                engine = db.get_bind()
                is_postgres = engine.dialect.name == "postgresql"
                bool_true = "true" if is_postgres else "1"
                bool_false = "false" if is_postgres else "0"
                bool_col_type = "BOOLEAN" if is_postgres else "INTEGER"

                with engine.begin() as conn:
                    inspector = inspect(conn)
                    tables = set(inspector.get_table_names())

                    if "finance_transactions" in tables:
                        tx_cols = {c["name"] for c in inspector.get_columns("finance_transactions")}
                        if "goal_id" not in tx_cols:
                            conn.execute(text("ALTER TABLE finance_transactions ADD COLUMN goal_id INTEGER"))
                        if "affects_balance" not in tx_cols:
                            conn.execute(
                                text(
                                    f"ALTER TABLE finance_transactions ADD COLUMN affects_balance {bool_col_type} NOT NULL DEFAULT {bool_true}"
                                )
                            )
                        conn.execute(
                            text(
                                f"UPDATE finance_transactions SET affects_balance = {bool_true} WHERE affects_balance IS NULL"
                            )
                        )

                    if "finance_accounts" in tables:
                        acc_cols = {c["name"] for c in inspector.get_columns("finance_accounts")}
                        if "is_default" not in acc_cols:
                            conn.execute(
                                text(
                                    f"ALTER TABLE finance_accounts ADD COLUMN is_default {bool_col_type} NOT NULL DEFAULT {bool_false}"
                                )
                            )
                        if "balance_reference_date" not in acc_cols:
                            conn.execute(text("ALTER TABLE finance_accounts ADD COLUMN balance_reference_date DATE"))
                        conn.execute(
                            text(
                                f"UPDATE finance_accounts SET is_default = {bool_false} WHERE is_default IS NULL"
                            )
                        )

                _SCHEMA_CHECKED = True


def _set_default_account(db: Session, account_id: int) -> None:
    db.query(models.FinanceAccount).filter(
        models.FinanceAccount.id != account_id
    ).update({models.FinanceAccount.is_default: False})
    db.query(models.FinanceAccount).filter(
        models.FinanceAccount.id == account_id
    ).update({models.FinanceAccount.is_default: True})


def _month_bounds(year: int, month: int) -> tuple[date, date]:
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last_day)


def _add_months(dt: date, months: int) -> date:
    total = dt.year * 12 + (dt.month - 1) + months
    year = total // 12
    month = (total % 12) + 1
    day = min(dt.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def _credit_card_first_bill_date(purchase_date: date, acc: models.FinanceAccount) -> date:
    if acc.account_type != "credit_card" or not acc.closing_day:
        return purchase_date

    due_day = acc.due_day or purchase_date.day
    if due_day > acc.closing_day:
        months_ahead = 1 if purchase_date.day >= acc.closing_day else 0
    else:
        months_ahead = 2 if purchase_date.day >= acc.closing_day else 1

    target = _add_months(date(purchase_date.year, purchase_date.month, 1), months_ahead)
    last_day = calendar.monthrange(target.year, target.month)[1]
    return date(target.year, target.month, min(due_day, last_day))


def _goal_effect(tx_type: str, status_val: str, amount: float) -> float:
    if status_val != "paid":
        return 0.0
    if tx_type == "savings":
        return amount
    if tx_type == "withdraw":
        return -amount
    return 0.0


def _adjust_goal(db: Session, goal_id: Optional[int], delta: float) -> None:
    if not goal_id or delta == 0:
        return
    goal = db.query(models.FinanceGoal).filter(models.FinanceGoal.id == goal_id).first()
    if goal:
        goal.current_amount = round(max(0.0, goal.current_amount + delta), 2)


def _tx_query(db: Session):
    return db.query(models.FinanceTransaction).options(
        joinedload(models.FinanceTransaction.account),
        joinedload(models.FinanceTransaction.destination_account),
        joinedload(models.FinanceTransaction.category),
        joinedload(models.FinanceTransaction.goal),
    )


def _find_scoped_transactions(
    db: Session,
    tx: models.FinanceTransaction,
    scope: str,
) -> List[models.FinanceTransaction]:
    if scope == "single":
        return [tx]

    if tx.installment_group:
        query = db.query(models.FinanceTransaction).filter(
            models.FinanceTransaction.installment_group == tx.installment_group
        )
        if scope == "future":
            if tx.installment_number is not None:
                query = query.filter(
                    models.FinanceTransaction.installment_number >= tx.installment_number
                )
            else:
                query = query.filter(models.FinanceTransaction.tx_date >= tx.tx_date)
        return query.order_by(models.FinanceTransaction.tx_date.asc()).all()

    if tx.is_fixed:
        query = db.query(models.FinanceTransaction).filter(
            models.FinanceTransaction.is_fixed.is_(True),
            func.lower(models.FinanceTransaction.description) == tx.description.strip().lower(),
            models.FinanceTransaction.tx_type == tx.tx_type,
            models.FinanceTransaction.account_id == tx.account_id,
        )
        if scope == "future":
            query = query.filter(models.FinanceTransaction.tx_date >= tx.tx_date)
        return query.order_by(models.FinanceTransaction.tx_date.asc()).all()

    return [tx]


def _compute_account_tx_delta(
    acc: models.FinanceAccount,
    all_txs: List[models.FinanceTransaction],
) -> float:
    delta = 0.0
    for t in all_txs:
        if t.status != "paid":
            continue
        if t.affects_balance is not None and not t.affects_balance:
            continue
        if acc.balance_reference_date and t.tx_date < acc.balance_reference_date:
            continue

        if t.account_id == acc.id:
            if t.tx_type in {"income", "withdraw"}:
                delta += t.amount
            elif t.tx_type in {"expense", "transfer", "savings"}:
                delta -= t.amount
        if t.destination_account_id == acc.id:
            if t.tx_type in {"transfer", "savings"}:
                delta += t.amount
            elif t.tx_type == "withdraw":
                delta -= t.amount
    return round(delta, 2)


def _compute_accounts_snapshot(
    db: Session,
    year: int,
    month: int,
) -> List[schemas.FinanceAccountResponse]:
    accounts = (
        db.query(models.FinanceAccount)
        .filter(models.FinanceAccount.is_active.is_(True))
        .order_by(models.FinanceAccount.is_default.desc(), models.FinanceAccount.id.asc())
        .all()
    )
    all_txs = db.query(models.FinanceTransaction).all()
    start_dt, end_dt = _month_bounds(year, month)

    result: List[schemas.FinanceAccountResponse] = []
    for acc in accounts:
        if acc.account_type == "credit_card":
            month_bill = sum(
                t.amount
                for t in all_txs
                if t.account_id == acc.id
                and t.tx_type == "expense"
                and start_dt <= t.tx_date <= end_dt
            )
            month_bill_pending = sum(
                t.amount
                for t in all_txs
                if t.account_id == acc.id
                and t.tx_type == "expense"
                and t.status == "pending"
                and start_dt <= t.tx_date <= end_dt
            )
            open_used = sum(
                t.amount
                for t in all_txs
                if t.account_id == acc.id
                and t.tx_type == "expense"
                and t.status == "pending"
            )
            avail = round(acc.credit_limit - open_used, 2) if acc.credit_limit is not None else None
            result.append(
                schemas.FinanceAccountResponse(
                    id=acc.id,
                    name=acc.name,
                    account_type=acc.account_type,
                    initial_balance=acc.initial_balance,
                    balance_reference_date=acc.balance_reference_date,
                    is_default=bool(acc.is_default),
                    credit_limit=acc.credit_limit,
                    closing_day=acc.closing_day,
                    due_day=acc.due_day,
                    is_active=acc.is_active,
                    current_balance=round(-open_used, 2),
                    month_bill=round(month_bill, 2),
                    month_bill_pending=round(month_bill_pending, 2),
                    available_limit=avail,
                )
            )
        else:
            bal = round(acc.initial_balance + _compute_account_tx_delta(acc, all_txs), 2)
            result.append(
                schemas.FinanceAccountResponse(
                    id=acc.id,
                    name=acc.name,
                    account_type=acc.account_type,
                    initial_balance=acc.initial_balance,
                    balance_reference_date=acc.balance_reference_date,
                    is_default=bool(acc.is_default),
                    credit_limit=acc.credit_limit,
                    closing_day=acc.closing_day,
                    due_day=acc.due_day,
                    is_active=acc.is_active,
                    current_balance=bal,
                    month_bill=0.0,
                    month_bill_pending=0.0,
                    available_limit=None,
                )
            )
    return result


# ==================== CONTAS & CARTÕES ====================

@router.get("/accounts", response_model=List[schemas.FinanceAccountResponse])
def list_accounts(
    year: Optional[int] = None,
    month: Optional[int] = None,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    today = date.today()
    return _compute_accounts_snapshot(db, year or today.year, month or today.month)


@router.post(
    "/accounts",
    response_model=schemas.FinanceAccountResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_account(payload: schemas.FinanceAccountCreate, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    acc = models.FinanceAccount(**payload.model_dump())
    db.add(acc)
    db.flush()
    if payload.is_default:
        _set_default_account(db, acc.id)
    db.commit()
    today = date.today()
    return next(a for a in _compute_accounts_snapshot(db, today.year, today.month) if a.id == acc.id)


@router.patch("/accounts/{account_id}", response_model=schemas.FinanceAccountResponse)
def update_account(
    account_id: int,
    payload: schemas.FinanceAccountUpdate,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    acc = db.query(models.FinanceAccount).filter(models.FinanceAccount.id == account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")

    data = payload.model_dump(exclude_unset=True)
    make_default = data.pop("is_default", None)

    for field, value in data.items():
        setattr(acc, field, value)

    if make_default is True:
        _set_default_account(db, acc.id)
    elif make_default is False:
        acc.is_default = False

    db.commit()
    today = date.today()
    return next(a for a in _compute_accounts_snapshot(db, today.year, today.month) if a.id == acc.id)


@router.post("/accounts/{account_id}/reconcile", response_model=schemas.FinanceAccountResponse)
def reconcile_account_balance(
    account_id: int,
    payload: schemas.FinanceAccountReconcile,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    acc = db.query(models.FinanceAccount).filter(models.FinanceAccount.id == account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")
    if acc.account_type == "credit_card":
        raise HTTPException(status_code=400, detail="Ajuste de saldo não se aplica a cartão de crédito.")

    all_txs = db.query(models.FinanceTransaction).all()
    net_delta = _compute_account_tx_delta(acc, all_txs)
    acc.initial_balance = round(payload.real_balance - net_delta, 2)
    db.commit()

    today = date.today()
    return next(a for a in _compute_accounts_snapshot(db, today.year, today.month) if a.id == acc.id)


@router.post("/accounts/{card_id}/pay-bill", response_model=schemas.FinanceTransactionResponse)
def pay_credit_card_bill(
    card_id: int,
    payload: schemas.PayBillRequest,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    card = db.query(models.FinanceAccount).filter(models.FinanceAccount.id == card_id).first()
    if not card or card.account_type != "credit_card":
        raise HTTPException(status_code=404, detail="Cartão de crédito não encontrado.")

    source = (
        db.query(models.FinanceAccount)
        .filter(models.FinanceAccount.id == payload.pay_from_account_id)
        .first()
    )
    if not source or source.account_type == "credit_card":
        raise HTTPException(status_code=400, detail="Selecione uma conta válida para pagar a fatura.")

    start_dt, end_dt = _month_bounds(payload.year, payload.month)
    pending_items = (
        db.query(models.FinanceTransaction)
        .filter(
            models.FinanceTransaction.account_id == card_id,
            models.FinanceTransaction.tx_type == "expense",
            models.FinanceTransaction.status == "pending",
            models.FinanceTransaction.tx_date >= start_dt,
            models.FinanceTransaction.tx_date <= end_dt,
        )
        .all()
    )
    if not pending_items:
        raise HTTPException(status_code=400, detail="Não há lançamentos pendentes nesta fatura do mês.")

    total_bill = round(sum(t.amount for t in pending_items), 2)
    for item in pending_items:
        item.status = "paid"

    payment_tx = models.FinanceTransaction(
        description=f"Pagamento fatura {card.name} ({payload.month:02d}/{payload.year})",
        tx_type="transfer",
        amount=total_bill,
        tx_date=payload.pay_date,
        payment_method="transfer",
        status="paid",
        affects_balance=True,
        account_id=source.id,
        destination_account_id=card.id,
    )
    db.add(payment_tx)
    db.commit()
    return _tx_query(db).filter(models.FinanceTransaction.id == payment_tx.id).first()


@router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(account_id: int, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    acc = db.query(models.FinanceAccount).filter(models.FinanceAccount.id == account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")

    linked = (
        db.query(models.FinanceTransaction)
        .filter(
            (models.FinanceTransaction.account_id == account_id)
            | (models.FinanceTransaction.destination_account_id == account_id)
        )
        .first()
    )
    if linked:
        raise HTTPException(
            status_code=400,
            detail="Esta conta possui lançamentos vinculados. Exclua os lançamentos antes.",
        )

    was_default = acc.is_default
    db.delete(acc)
    db.commit()

    if was_default:
        nxt = (
            db.query(models.FinanceAccount)
            .filter(models.FinanceAccount.is_active.is_(True))
            .order_by(models.FinanceAccount.id.asc())
            .first()
        )
        if nxt:
            nxt.is_default = True
            db.commit()


# ==================== CATEGORIAS ====================

@router.get("/categories", response_model=List[schemas.FinanceCategoryResponse])
def list_categories(db: Session = Depends(get_db)):
    _ensure_defaults(db)
    return (
        db.query(models.FinanceCategory)
        .filter(models.FinanceCategory.is_active.is_(True))
        .order_by(models.FinanceCategory.category_type.asc(), models.FinanceCategory.name.asc())
        .all()
    )


@router.post(
    "/categories",
    response_model=schemas.FinanceCategoryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_category(payload: schemas.FinanceCategoryCreate, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    cat = models.FinanceCategory(**payload.model_dump())
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


@router.patch("/categories/{category_id}", response_model=schemas.FinanceCategoryResponse)
def update_category(
    category_id: int,
    payload: schemas.FinanceCategoryUpdate,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    cat = db.query(models.FinanceCategory).filter(models.FinanceCategory.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Categoria não encontrada.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(cat, field, value)
    db.commit()
    db.refresh(cat)
    return cat


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: int, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    cat = db.query(models.FinanceCategory).filter(models.FinanceCategory.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Categoria não encontrada.")
    db.query(models.FinanceTransaction).filter(
        models.FinanceTransaction.category_id == category_id
    ).update({models.FinanceTransaction.category_id: None})
    db.delete(cat)
    db.commit()


# ==================== LANÇAMENTOS (DESPESAS E RECEITAS PARCELADAS) ====================

@router.post(
    "/transactions",
    response_model=List[schemas.FinanceTransactionResponse],
    status_code=status.HTTP_201_CREATED,
)
def create_transaction(
    payload: schemas.FinanceTransactionCreate,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    acc = db.query(models.FinanceAccount).filter(models.FinanceAccount.id == payload.account_id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Conta/cartão de origem não encontrado.")

    if payload.tx_type == "transfer":
        if not payload.destination_account_id or payload.destination_account_id == payload.account_id:
            raise HTTPException(status_code=400, detail="Selecione uma conta de destino diferente da origem.")

    if payload.destination_account_id:
        if payload.destination_account_id == payload.account_id:
            raise HTTPException(status_code=400, detail="Conta de destino deve ser diferente da origem.")
        dest = (
            db.query(models.FinanceAccount)
            .filter(models.FinanceAccount.id == payload.destination_account_id)
            .first()
        )
        if not dest:
            raise HTTPException(status_code=404, detail="Conta de destino não encontrada.")

    total_inst = payload.installments if payload.tx_type in {"expense", "income"} else 1
    group_id = uuid.uuid4().hex[:12] if total_inst > 1 else None

    if total_inst > 1 and payload.value_mode == "total":
        base_part = round(payload.amount / total_inst, 2)
        amounts = [base_part] * total_inst
        diff = round(payload.amount - sum(amounts), 2)
        amounts[-1] = round(amounts[-1] + diff, 2)
    else:
        amounts = [round(payload.amount, 2)] * total_inst

    base_date = payload.tx_date
    tx_notes = payload.notes
    if acc.account_type == "credit_card" and payload.tx_type == "expense" and acc.closing_day:
        base_date = _credit_card_first_bill_date(payload.tx_date, acc)
        if base_date != payload.tx_date:
            tag = f"Compra {payload.tx_date.strftime('%d/%m/%Y')}"
            tx_notes = f"{tag} · {tx_notes}" if tx_notes else tag

    created_ids: List[int] = []
    for idx in range(total_inst):
        tx_dt = _add_months(base_date, idx)
        tx_status = payload.status if idx == 0 else "pending"
        tx = models.FinanceTransaction(
            description=payload.description.strip(),
            tx_type=payload.tx_type,
            amount=amounts[idx],
            tx_date=tx_dt,
            payment_method="transfer" if payload.tx_type in {"transfer", "savings", "withdraw"} else payload.payment_method,
            status=tx_status,
            is_fixed=payload.is_fixed if total_inst == 1 else False,
            affects_balance=payload.affects_balance,
            installment_group=group_id,
            installment_number=(idx + 1) if total_inst > 1 else None,
            installment_total=total_inst if total_inst > 1 else None,
            account_id=payload.account_id,
            destination_account_id=payload.destination_account_id if payload.tx_type in {"transfer", "savings", "withdraw"} else None,
            category_id=payload.category_id if payload.tx_type in {"income", "expense"} else None,
            goal_id=payload.goal_id if payload.tx_type in {"savings", "withdraw"} else None,
            notes=tx_notes,
        )
        db.add(tx)
        db.flush()
        _adjust_goal(db, tx.goal_id, _goal_effect(tx.tx_type, tx.status, tx.amount))
        created_ids.append(tx.id)

    db.commit()
    return (
        _tx_query(db)
        .filter(models.FinanceTransaction.id.in_(created_ids))
        .order_by(models.FinanceTransaction.tx_date.asc())
        .all()
    )


@router.get("/transactions", response_model=List[schemas.FinanceTransactionResponse])
def list_transactions(
    year: Optional[int] = None,
    month: Optional[int] = None,
    tx_type: Optional[str] = None,
    status_filter: Optional[str] = None,
    account_id: Optional[int] = None,
    category_id: Optional[int] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    query = _tx_query(db)

    if year and month:
        start_dt, end_dt = _month_bounds(year, month)
        query = query.filter(
            models.FinanceTransaction.tx_date >= start_dt,
            models.FinanceTransaction.tx_date <= end_dt,
        )
    if tx_type:
        query = query.filter(models.FinanceTransaction.tx_type == tx_type)
    if status_filter:
        query = query.filter(models.FinanceTransaction.status == status_filter)
    if account_id:
        query = query.filter(
            (models.FinanceTransaction.account_id == account_id)
            | (models.FinanceTransaction.destination_account_id == account_id)
        )
    if category_id:
        query = query.filter(models.FinanceTransaction.category_id == category_id)
    if search:
        query = query.filter(models.FinanceTransaction.description.ilike(f"%{search.strip()}%"))

    return query.order_by(
        models.FinanceTransaction.tx_date.desc(),
        models.FinanceTransaction.id.desc(),
    ).all()


@router.patch("/transactions/{tx_id}", response_model=schemas.FinanceTransactionResponse)
def update_transaction(
    tx_id: int,
    payload: schemas.FinanceTransactionUpdate,
    scope: Literal["single", "future", "all"] = "single",
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    tx = _tx_query(db).filter(models.FinanceTransaction.id == tx_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")

    targets = _find_scoped_transactions(db, tx, scope)
    data = payload.model_dump(exclude_unset=True)

    old_tx_date = tx.tx_date
    old_tx_status = tx.status
    new_tx_date = data.get("tx_date", old_tx_date)
    date_changed = "tx_date" in data and new_tx_date != old_tx_date
    month_shift = (
        (new_tx_date.year - old_tx_date.year) * 12 + (new_tx_date.month - old_tx_date.month)
        if date_changed
        else 0
    )
    status_changed = "status" in data and data["status"] != old_tx_status

    for item in targets:
        old_goal_id = item.goal_id
        old_effect = _goal_effect(item.tx_type, item.status, item.amount)

        for field, value in data.items():
            if field == "tx_date":
                if item.id == tx.id:
                    item.tx_date = new_tx_date
                elif date_changed:
                    shifted = _add_months(item.tx_date, month_shift)
                    last_day = calendar.monthrange(shifted.year, shifted.month)[1]
                    item.tx_date = date(shifted.year, shifted.month, min(new_tx_date.day, last_day))
            elif field == "status":
                if item.id == tx.id or status_changed:
                    item.status = value
            elif field == "is_fixed" and item.installment_group:
                item.is_fixed = False
            else:
                setattr(item, field, value)

        new_effect = _goal_effect(item.tx_type, item.status, item.amount)
        if old_goal_id != item.goal_id:
            _adjust_goal(db, old_goal_id, -old_effect)
            _adjust_goal(db, item.goal_id, new_effect)
        elif new_effect != old_effect:
            _adjust_goal(db, item.goal_id, new_effect - old_effect)

    db.commit()
    return _tx_query(db).filter(models.FinanceTransaction.id == tx_id).first()


@router.delete("/transactions/{tx_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    tx_id: int,
    scope: Literal["single", "future", "all"] = "single",
    delete_group: bool = False,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    tx = db.query(models.FinanceTransaction).filter(models.FinanceTransaction.id == tx_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")

    effective_scope = "all" if (delete_group and scope == "single") else scope
    targets = _find_scoped_transactions(db, tx, effective_scope)

    for item in targets:
        _adjust_goal(db, item.goal_id, -_goal_effect(item.tx_type, item.status, item.amount))
        db.delete(item)

    db.commit()


@router.post("/transactions/apply-fixed", response_model=List[schemas.FinanceTransactionResponse])
def apply_fixed_transactions(payload: schemas.ApplyFixedRequest, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    start_dt, end_dt = _month_bounds(payload.year, payload.month)
    last_day = calendar.monthrange(payload.year, payload.month)[1]

    past_fixed = (
        db.query(models.FinanceTransaction)
        .filter(
            models.FinanceTransaction.is_fixed.is_(True),
            models.FinanceTransaction.tx_date < start_dt,
        )
        .order_by(models.FinanceTransaction.tx_date.desc())
        .all()
    )
    if not past_fixed:
        return []

    existing_month = (
        db.query(models.FinanceTransaction)
        .filter(
            models.FinanceTransaction.tx_date >= start_dt,
            models.FinanceTransaction.tx_date <= end_dt,
        )
        .all()
    )
    existing_keys = {(t.description.lower(), t.tx_type, t.account_id) for t in existing_month}

    unique_templates: Dict[tuple, models.FinanceTransaction] = {}
    for t in past_fixed:
        key = (t.description.lower(), t.tx_type, t.account_id)
        if key not in unique_templates:
            unique_templates[key] = t

    created_ids: List[int] = []
    for key, tpl in unique_templates.items():
        if key in existing_keys:
            continue
        new_date = date(payload.year, payload.month, min(tpl.tx_date.day, last_day))
        clone = models.FinanceTransaction(
            description=tpl.description,
            tx_type=tpl.tx_type,
            amount=tpl.amount,
            tx_date=new_date,
            payment_method=tpl.payment_method,
            status="pending",
            is_fixed=True,
            affects_balance=True,
            account_id=tpl.account_id,
            destination_account_id=tpl.destination_account_id,
            category_id=tpl.category_id,
            goal_id=tpl.goal_id,
            notes=tpl.notes,
        )
        db.add(clone)
        db.flush()
        created_ids.append(clone.id)

    db.commit()
    if not created_ids:
        return []

    return _tx_query(db).filter(models.FinanceTransaction.id.in_(created_ids)).all()


# ==================== RESUMO MENSAL, HISTÓRICO 6M & CSV ====================

@router.get("/summary", response_model=schemas.FinanceSummaryResponse)
def get_finance_summary(
    year: Optional[int] = None,
    month: Optional[int] = None,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    today = date.today()
    y = year or today.year
    m = month or today.month
    start_dt, end_dt = _month_bounds(y, m)

    all_txs = _tx_query(db).all()
    month_txs = [t for t in all_txs if start_dt <= t.tx_date <= end_dt]

    inc_paid = round(sum(t.amount for t in month_txs if t.tx_type == "income" and t.status == "paid"), 2)
    inc_pend = round(sum(t.amount for t in month_txs if t.tx_type == "income" and t.status == "pending"), 2)
    exp_paid = round(sum(t.amount for t in month_txs if t.tx_type == "expense" and t.status == "paid"), 2)
    exp_pend = round(sum(t.amount for t in month_txs if t.tx_type == "expense" and t.status == "pending"), 2)
    sav_paid = round(sum(t.amount for t in month_txs if t.tx_type == "savings" and t.status == "paid"), 2)
    sav_pend = round(sum(t.amount for t in month_txs if t.tx_type == "savings" and t.status == "pending"), 2)

    total_inc = round(inc_paid + inc_pend, 2)
    total_exp = round(exp_paid + exp_pend, 2)
    savings_rate = round((sav_paid / total_inc) * 100) if total_inc > 0 else 0

    accounts = _compute_accounts_snapshot(db, y, m)
    total_liquid = round(
        sum(a.current_balance for a in accounts if a.account_type in {"checking", "wallet"}),
        2,
    )
    total_sav_acc = round(
        sum(a.current_balance for a in accounts if a.account_type == "savings"),
        2,
    )
    total_cc_bill = round(
        sum(a.month_bill for a in accounts if a.account_type == "credit_card"),
        2,
    )
    goals = db.query(models.FinanceGoal).all()
    total_goals = round(sum(g.current_amount for g in goals), 2)

    categories = db.query(models.FinanceCategory).filter(models.FinanceCategory.is_active.is_(True)).all()
    cat_map = {c.id: c for c in categories}

    spend_by_cat: Dict[Optional[int], float] = {}
    for t in month_txs:
        if t.tx_type == "expense":
            spend_by_cat[t.category_id] = spend_by_cat.get(t.category_id, 0.0) + t.amount

    for c in categories:
        if c.category_type == "expense" and c.monthly_budget and c.id not in spend_by_cat:
            spend_by_cat[c.id] = 0.0

    by_category: List[schemas.CategorySpendItem] = []
    for cid, spent in spend_by_cat.items():
        cat = cat_map.get(cid) if cid else None
        budget = cat.monthly_budget if cat else None
        pct_budget = round((spent / budget) * 100) if budget and budget > 0 else None
        pct_total = round((spent / total_exp) * 100) if total_exp > 0 else 0
        by_category.append(
            schemas.CategorySpendItem(
                category_id=cid,
                category_name=cat.name if cat else "Sem categoria",
                color=cat.color if cat else "neutral",
                spent=round(spent, 2),
                budget=budget,
                percent_of_budget=pct_budget,
                percent_of_total=pct_total,
            )
        )
    by_category.sort(key=lambda x: x.spent, reverse=True)

    upcoming = sorted(
        [t for t in month_txs if t.tx_type in {"expense", "savings", "income"} and t.status == "pending"],
        key=lambda t: t.tx_date,
    )

    history: List[schemas.MonthlyHistoryItem] = []
    ref = date(y, m, 1)
    for offset in range(-5, 1):
        d = _add_months(ref, offset)
        ms, me = _month_bounds(d.year, d.month)
        m_inc = round(sum(t.amount for t in all_txs if ms <= t.tx_date <= me and t.tx_type == "income"), 2)
        m_exp = round(sum(t.amount for t in all_txs if ms <= t.tx_date <= me and t.tx_type == "expense"), 2)
        m_sav = round(sum(t.amount for t in all_txs if ms <= t.tx_date <= me and t.tx_type == "savings"), 2)
        history.append(
            schemas.MonthlyHistoryItem(
                year=d.year,
                month=d.month,
                label=f"{MONTH_SHORT_PT[d.month]}/{str(d.year)[2:]}",
                income=m_inc,
                expense=m_exp,
                saved=m_sav,
            )
        )

    return schemas.FinanceSummaryResponse(
        year=y,
        month=m,
        total_income_paid=inc_paid,
        total_income_pending=inc_pend,
        total_income=total_inc,
        total_expense_paid=exp_paid,
        total_expense_pending=exp_pend,
        total_expense=total_exp,
        total_saved_month=sav_paid,
        total_saved_pending=sav_pend,
        savings_rate_percent=savings_rate,
        month_balance_realized=round(inc_paid - exp_paid - sav_paid, 2),
        month_balance_projected=round(total_inc - total_exp - (sav_paid + sav_pend), 2),
        total_liquid_balance=total_liquid,
        total_savings_accounts=total_sav_acc,
        total_goals_saved=total_goals,
        total_credit_month_bill=total_cc_bill,
        accounts=accounts,
        by_category=by_category,
        upcoming_pending=upcoming,
        monthly_history=history,
    )


@router.get("/export.csv")
def export_month_csv(year: int, month: int, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    start_dt, end_dt = _month_bounds(year, month)
    txs = (
        _tx_query(db)
        .filter(
            models.FinanceTransaction.tx_date >= start_dt,
            models.FinanceTransaction.tx_date <= end_dt,
        )
        .order_by(models.FinanceTransaction.tx_date.asc())
        .all()
    )

    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow(["Data", "Tipo", "Descrição", "Categoria / Meta", "Conta", "Pagamento", "Status", "Impacta Saldo", "Valor"])
    for t in txs:
        writer.writerow([
            t.tx_date.isoformat(),
            t.tx_type,
            t.description,
            t.category_name or t.goal_name or "",
            t.account_name,
            t.payment_method,
            t.status,
            "Sim" if t.affects_balance else "Não",
            f"{t.amount:.2f}",
        ])

    buffer.seek(0)
    filename = f"atlas_financeiro_{year}_{month:02d}.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ==================== METAS / CAIXINHAS ====================

@router.get("/goals", response_model=List[schemas.FinanceGoalResponse])
def list_goals(db: Session = Depends(get_db)):
    _ensure_defaults(db)
    return db.query(models.FinanceGoal).order_by(models.FinanceGoal.id.asc()).all()


@router.post(
    "/goals",
    response_model=schemas.FinanceGoalResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_goal(payload: schemas.FinanceGoalCreate, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    goal = models.FinanceGoal(**payload.model_dump())
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return goal


@router.patch("/goals/{goal_id}", response_model=schemas.FinanceGoalResponse)
def update_goal(
    goal_id: int,
    payload: schemas.FinanceGoalUpdate,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    goal = db.query(models.FinanceGoal).filter(models.FinanceGoal.id == goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Caixinha/Meta não encontrada.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(goal, field, value)
    db.commit()
    db.refresh(goal)
    return goal


@router.post("/goals/{goal_id}/contribute", response_model=schemas.FinanceGoalResponse)
def contribute_goal(
    goal_id: int,
    payload: schemas.FinanceGoalMove,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    goal = db.query(models.FinanceGoal).filter(models.FinanceGoal.id == goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Caixinha/Meta não encontrada.")

    goal.current_amount = round(goal.current_amount + payload.amount, 2)

    if payload.account_id:
        tx = models.FinanceTransaction(
            description=f"Guardado · {goal.name}",
            tx_type="savings",
            amount=round(payload.amount, 2),
            tx_date=payload.tx_date,
            payment_method="transfer",
            status="paid",
            affects_balance=True,
            account_id=payload.account_id,
            destination_account_id=payload.destination_account_id,
            goal_id=goal.id,
            notes=payload.notes,
        )
        db.add(tx)

    db.commit()
    db.refresh(goal)
    return goal


@router.post("/goals/{goal_id}/withdraw", response_model=schemas.FinanceGoalResponse)
def withdraw_goal(
    goal_id: int,
    payload: schemas.FinanceGoalMove,
    db: Session = Depends(get_db),
):
    _ensure_defaults(db)
    goal = db.query(models.FinanceGoal).filter(models.FinanceGoal.id == goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Caixinha/Meta não encontrada.")
    if payload.amount > goal.current_amount:
        raise HTTPException(status_code=400, detail="Valor maior do que o saldo disponível nesta caixinha.")

    goal.current_amount = round(goal.current_amount - payload.amount, 2)

    if payload.account_id:
        tx = models.FinanceTransaction(
            description=f"Resgate · {goal.name}",
            tx_type="withdraw",
            amount=round(payload.amount, 2),
            tx_date=payload.tx_date,
            payment_method="transfer",
            status="paid",
            affects_balance=True,
            account_id=payload.account_id,
            destination_account_id=payload.destination_account_id,
            goal_id=goal.id,
            notes=payload.notes,
        )
        db.add(tx)

    db.commit()
    db.refresh(goal)
    return goal


@router.delete("/goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(goal_id: int, db: Session = Depends(get_db)):
    _ensure_defaults(db)
    goal = db.query(models.FinanceGoal).filter(models.FinanceGoal.id == goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Meta não encontrada.")
    db.query(models.FinanceTransaction).filter(
        models.FinanceTransaction.goal_id == goal_id
    ).update({models.FinanceTransaction.goal_id: None})
    db.delete(goal)
    db.commit()