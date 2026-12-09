from datetime import date, datetime
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


# ==================== STUDIES ====================

class SubjectBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=300)
    target_minutes_per_week: int = Field(default=0, ge=0)


class SubjectCreate(SubjectBase):
    pass


class SubjectUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=300)
    target_minutes_per_week: Optional[int] = Field(default=None, ge=0)


class SubjectResponse(SubjectBase):
    id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudySessionCreate(BaseModel):
    subject_id: int
    study_date: date = Field(default_factory=date.today)
    duration_minutes: int = Field(..., gt=0)
    topic_studied: str = Field(..., min_length=1, max_length=200)
    notes: Optional[str] = None


class StudySessionResponse(BaseModel):
    id: int
    subject_id: int
    subject_name: str
    study_date: date
    duration_minutes: int
    topic_studied: str
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ==================== HÁBITOS ====================

class HabitCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    habit_type: Literal["build", "avoid"] = "build"
    tracking_mode: Literal["boolean", "numeric"] = "boolean"
    unit: Optional[str] = Field(default=None, max_length=30)
    daily_target: Optional[float] = Field(default=None, gt=0)
    category: str = Field(default="Saúde", min_length=1, max_length=60)
    target_days_per_week: int = Field(default=7, ge=1, le=7)
    affects_skin_health: bool = True


class HabitUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    habit_type: Optional[Literal["build", "avoid"]] = None
    tracking_mode: Optional[Literal["boolean", "numeric"]] = None
    unit: Optional[str] = Field(default=None, max_length=30)
    daily_target: Optional[float] = Field(default=None, gt=0)
    category: Optional[str] = Field(default=None, min_length=1, max_length=60)
    target_days_per_week: Optional[int] = Field(default=None, ge=1, le=7)
    affects_skin_health: Optional[bool] = None
    is_active: Optional[bool] = None


class HabitResponse(BaseModel):
    id: int
    name: str
    habit_type: str
    tracking_mode: str
    unit: Optional[str] = None
    daily_target: Optional[float] = None
    category: str
    target_days_per_week: int
    affects_skin_health: bool
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class HabitLogUpsert(BaseModel):
    log_date: date = Field(default_factory=date.today)
    status: Literal["completed", "partial", "failed"] = "completed"
    numeric_value: Optional[float] = Field(default=None, ge=0)
    trigger: Optional[str] = Field(default=None, max_length=140)
    note: Optional[str] = None


class HabitBatchCheckin(BaseModel):
    log_date: date = Field(default_factory=date.today)
    habit_ids: List[int] = Field(..., min_length=1)
    status: Literal["completed", "partial", "failed"] = "completed"
    trigger: Optional[str] = Field(default=None, max_length=140)
    note: Optional[str] = None


class HabitLogResponse(BaseModel):
    id: int
    habit_id: int
    habit_name: str
    habit_type: str
    unit: Optional[str] = None
    log_date: date
    status: str
    numeric_value: Optional[float] = None
    trigger: Optional[str] = None
    note: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ==================== CONTEXTO DIÁRIO ====================

class DailyContextUpsert(BaseModel):
    context_date: date = Field(default_factory=date.today)
    water_ml: Optional[int] = Field(default=None, ge=0, le=15000)
    water_goal_ml: Optional[int] = Field(default=None, ge=250, le=10000)
    sleep_hours: Optional[float] = Field(default=None, ge=0, le=24)
    sleep_quality: Optional[int] = Field(default=None, ge=1, le=5)
    energy_level: Optional[int] = Field(default=None, ge=1, le=5)
    mood_level: Optional[int] = Field(default=None, ge=1, le=5)
    skin_oiliness: Optional[Literal["baixa", "media", "alta"]] = None
    skin_sensitivity: Optional[Literal["baixa", "media", "alta"]] = None
    skincare_morning: Optional[bool] = None
    skincare_night: Optional[bool] = None
    skincare_notes: Optional[str] = Field(default=None, max_length=300)
    notes: Optional[str] = None


class DailyContextResponse(BaseModel):
    id: Optional[int] = None
    context_date: date
    water_ml: int = 0
    water_goal_ml: int = 2000
    sleep_hours: Optional[float] = None
    sleep_quality: Optional[int] = None
    energy_level: Optional[int] = None
    mood_level: Optional[int] = None
    skin_oiliness: Optional[str] = None
    skin_sensitivity: Optional[str] = None
    skincare_morning: bool = False
    skincare_night: bool = False
    skincare_notes: Optional[str] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ==================== PRODUTOS ====================

class ProductCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=140)
    brand: Optional[str] = Field(default=None, max_length=100)
    area: Literal["skin", "hair"]
    subcategory: str = Field(..., min_length=1, max_length=60)
    routine_slot: Optional[str] = Field(default=None, max_length=30)
    step_order: int = Field(default=1, ge=1, le=20)
    frequency: Literal["daily", "alternate_days", "adaptation_14d", "weekly"] = "daily"
    adaptation_days: int = Field(default=0, ge=0, le=90)
    usage_instructions: Optional[str] = None
    status: Literal["aprovado", "em_teste", "reprovado"] = "em_teste"
    started_date: Optional[date] = None
    notes: Optional[str] = None


class ProductUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=140)
    brand: Optional[str] = Field(default=None, max_length=100)
    subcategory: Optional[str] = Field(default=None, min_length=1, max_length=60)
    routine_slot: Optional[str] = Field(default=None, max_length=30)
    step_order: Optional[int] = Field(default=None, ge=1, le=20)
    frequency: Optional[Literal["daily", "alternate_days", "adaptation_14d", "weekly"]] = None
    adaptation_days: Optional[int] = Field(default=None, ge=0, le=90)
    usage_instructions: Optional[str] = None
    status: Optional[Literal["aprovado", "em_teste", "reprovado"]] = None
    started_date: Optional[date] = None
    notes: Optional[str] = None


class ProductResponse(BaseModel):
    id: int
    name: str
    brand: Optional[str] = None
    area: str
    subcategory: str
    routine_slot: Optional[str] = None
    step_order: int = 1
    frequency: str = "daily"
    adaptation_days: int = 0
    usage_instructions: Optional[str] = None
    status: str
    started_date: Optional[date] = None
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProductUsageToggle(BaseModel):
    usage_date: date = Field(default_factory=date.today)
    slot: Literal["morning", "night", "hair"]


# ==================== PELE & ESPINHAS ====================

class SkinEntryCreate(BaseModel):
    entry_date: date = Field(default_factory=date.today)
    acne_count: int = Field(default=1, ge=0, le=100)
    location: str = Field(..., min_length=1, max_length=80)
    acne_type: str = Field(..., min_length=1, max_length=60)
    severity: int = Field(default=2, ge=1, le=5)
    status: Literal["nova", "inflamada", "cicatrizando", "resolvida"] = "nova"
    related_habit_ids: List[int] = Field(default_factory=list)
    photo_data_url: Optional[str] = None
    notes: Optional[str] = None


class SkinEntryUpdate(BaseModel):
    acne_count: Optional[int] = Field(default=None, ge=0, le=100)
    status: Optional[Literal["nova", "inflamada", "cicatrizando", "resolvida"]] = None
    severity: Optional[int] = Field(default=None, ge=1, le=5)
    notes: Optional[str] = None


class SkinEntryResponse(BaseModel):
    id: int
    entry_date: date
    acne_count: int
    location: str
    acne_type: str
    severity: int
    status: str
    resolved_date: Optional[date] = None
    photo_path: Optional[str] = None
    related_habit_ids: List[int]
    related_habit_names: List[str]
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ==================== CICLO MENSTRUAL ====================

class CycleDayUpsert(BaseModel):
    log_date: date = Field(default_factory=date.today)
    flow_level: Literal["none", "spotting", "light", "moderate", "heavy"] = "none"
    cramp_intensity: int = Field(default=0, ge=0, le=3)
    symptoms: Optional[str] = Field(default=None, max_length=300)
    mood: Optional[str] = Field(default=None, max_length=80)
    medication: Optional[str] = Field(default=None, max_length=160)
    notes: Optional[str] = None


class CyclePeriodRangeCreate(BaseModel):
    start_date: date
    end_date: date
    flow_level: Literal["light", "moderate", "heavy"] = "moderate"
    symptoms: Optional[str] = Field(default=None, max_length=300)
    notes: Optional[str] = None


class CycleDayResponse(BaseModel):
    id: int
    log_date: date
    flow_level: str
    cramp_intensity: int
    symptoms: Optional[str] = None
    mood: Optional[str] = None
    medication: Optional[str] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class DetectedPeriod(BaseModel):
    start_date: date
    end_date: date
    length_days: int
    cycle_gap_days: Optional[int] = None


class CycleSummaryResponse(BaseModel):
    has_data: bool
    avg_cycle_length: int
    avg_period_length: int
    current_cycle_day: Optional[int] = None
    current_phase: Optional[str] = None
    phase_description: Optional[str] = None
    next_predicted_date: Optional[date] = None
    days_until_next: Optional[int] = None
    is_on_period: bool = False
    periods: List[DetectedPeriod] = Field(default_factory=list)


# ==================== CABELO ====================

class HairLogCreate(BaseModel):
    log_date: date = Field(default_factory=date.today)
    treatment_type: str = Field(..., min_length=1, max_length=50)
    product_ids: List[int] = Field(default_factory=list)
    products_text: Optional[str] = Field(default=None, max_length=300)
    result_rating: int = Field(default=4, ge=1, le=5)
    day_after_notes: Optional[str] = Field(default=None, max_length=300)
    notes: Optional[str] = None


class HairLogResponse(BaseModel):
    id: int
    log_date: date
    treatment_type: str
    product_ids: List[int]
    product_names: List[str]
    products_text: Optional[str] = None
    result_rating: int
    day_after_notes: Optional[str] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ==================== INSIGHTS & CALENDÁRIO ====================

class HabitAcneCorrelation(BaseModel):
    habit_id: int
    habit_name: str
    broken_days: int
    followed_by_acne_days: int
    rate_percent: int


class InsightsResponse(BaseModel):
    active_acne_count: int
    acne_last_30_days: int
    avg_days_to_resolve: Optional[float] = None
    top_location: Optional[str] = None
    acne_by_phase: Dict[str, int] = Field(default_factory=dict)
    habit_correlations: List[HabitAcneCorrelation] = Field(default_factory=list)
    hair_30d_counts: Dict[str, int] = Field(default_factory=dict)
    hair_days_since_last: Optional[int] = None
    hair_next_suggestion: str = "Hidratação"


# ==================== FINANCEIRO ====================

class FinanceAccountCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    account_type: Literal["checking", "wallet", "savings", "credit_card"] = "checking"
    initial_balance: float = 0.0
    balance_reference_date: Optional[date] = None
    is_default: bool = False
    credit_limit: Optional[float] = Field(default=None, ge=0)
    closing_day: Optional[int] = Field(default=None, ge=1, le=31)
    due_day: Optional[int] = Field(default=None, ge=1, le=31)


class FinanceAccountUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    account_type: Optional[Literal["checking", "wallet", "savings", "credit_card"]] = None
    initial_balance: Optional[float] = None
    balance_reference_date: Optional[date] = None
    is_default: Optional[bool] = None
    credit_limit: Optional[float] = Field(default=None, ge=0)
    closing_day: Optional[int] = Field(default=None, ge=1, le=31)
    due_day: Optional[int] = Field(default=None, ge=1, le=31)


class FinanceAccountReconcile(BaseModel):
    real_balance: float


class FinanceAccountResponse(BaseModel):
    id: int
    name: str
    account_type: str
    initial_balance: float
    balance_reference_date: Optional[date] = None
    is_default: bool = False
    credit_limit: Optional[float] = None
    closing_day: Optional[int] = None
    due_day: Optional[int] = None
    is_active: bool
    current_balance: float = 0.0
    month_bill: float = 0.0
    month_bill_pending: float = 0.0
    available_limit: Optional[float] = None

    model_config = ConfigDict(from_attributes=True)


class PayBillRequest(BaseModel):
    year: int = Field(..., ge=2000, le=2100)
    month: int = Field(..., ge=1, le=12)
    pay_from_account_id: int
    pay_date: date = Field(default_factory=date.today)


class FinanceCategoryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    category_type: Literal["expense", "income"] = "expense"
    monthly_budget: Optional[float] = Field(default=None, ge=0)
    color: Literal["violet", "sage", "rose", "coral", "amber", "neutral"] = "violet"


class FinanceCategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    category_type: Optional[Literal["expense", "income"]] = None
    monthly_budget: Optional[float] = Field(default=None, ge=0)
    color: Optional[Literal["violet", "sage", "rose", "coral", "amber", "neutral"]] = None


class FinanceCategoryResponse(BaseModel):
    id: int
    name: str
    category_type: str
    monthly_budget: Optional[float] = None
    color: str
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class FinanceTransactionCreate(BaseModel):
    description: str = Field(..., min_length=1, max_length=200)
    tx_type: Literal["income", "expense", "transfer", "savings", "withdraw"]
    amount: float = Field(..., gt=0)
    tx_date: date = Field(default_factory=date.today)
    payment_method: Literal["pix", "debit", "credit", "cash", "boleto", "transfer"] = "pix"
    status: Literal["paid", "pending"] = "paid"
    is_fixed: bool = False
    affects_balance: bool = True
    installments: int = Field(default=1, ge=1, le=48)
    value_mode: Literal["total", "per_installment"] = "total"
    account_id: int
    destination_account_id: Optional[int] = None
    category_id: Optional[int] = None
    goal_id: Optional[int] = None
    notes: Optional[str] = None


class FinanceTransactionUpdate(BaseModel):
    description: Optional[str] = Field(default=None, min_length=1, max_length=200)
    tx_type: Optional[Literal["income", "expense", "transfer", "savings", "withdraw"]] = None
    amount: Optional[float] = Field(default=None, gt=0)
    tx_date: Optional[date] = None
    payment_method: Optional[Literal["pix", "debit", "credit", "cash", "boleto", "transfer"]] = None
    status: Optional[Literal["paid", "pending"]] = None
    is_fixed: Optional[bool] = None
    affects_balance: Optional[bool] = None
    account_id: Optional[int] = None
    destination_account_id: Optional[int] = None
    category_id: Optional[int] = None
    goal_id: Optional[int] = None
    notes: Optional[str] = None


class FinanceTransactionResponse(BaseModel):
    id: int
    description: str
    tx_type: str
    amount: float
    tx_date: date
    payment_method: str
    status: str
    is_fixed: bool
    affects_balance: bool = True
    installment_group: Optional[str] = None
    installment_number: Optional[int] = None
    installment_total: Optional[int] = None
    account_id: int
    account_name: str
    destination_account_id: Optional[int] = None
    destination_account_name: Optional[str] = None
    category_id: Optional[int] = None
    category_name: Optional[str] = None
    category_color: str = "neutral"
    goal_id: Optional[int] = None
    goal_name: Optional[str] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ApplyFixedRequest(BaseModel):
    year: int = Field(..., ge=2000, le=2100)
    month: int = Field(..., ge=1, le=12)


class CategorySpendItem(BaseModel):
    category_id: Optional[int] = None
    category_name: str
    color: str
    spent: float
    budget: Optional[float] = None
    percent_of_budget: Optional[int] = None
    percent_of_total: int = 0


class MonthlyHistoryItem(BaseModel):
    year: int
    month: int
    label: str
    income: float
    expense: float
    saved: float


class FinanceSummaryResponse(BaseModel):
    year: int
    month: int
    total_income_paid: float
    total_income_pending: float
    total_income: float
    total_expense_paid: float
    total_expense_pending: float
    total_expense: float
    total_saved_month: float
    total_saved_pending: float
    savings_rate_percent: int
    month_balance_realized: float
    month_balance_projected: float
    total_liquid_balance: float
    total_savings_accounts: float
    total_goals_saved: float
    total_credit_month_bill: float
    accounts: List[FinanceAccountResponse]
    by_category: List[CategorySpendItem]
    upcoming_pending: List[FinanceTransactionResponse]
    monthly_history: List[MonthlyHistoryItem]


class FinanceGoalCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    target_amount: float = Field(..., gt=0)
    current_amount: float = Field(default=0.0, ge=0)
    target_date: Optional[date] = None
    notes: Optional[str] = None


class FinanceGoalUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    target_amount: Optional[float] = Field(default=None, gt=0)
    current_amount: Optional[float] = Field(default=None, ge=0)
    target_date: Optional[date] = None
    notes: Optional[str] = None


class FinanceGoalMove(BaseModel):
    amount: float = Field(..., gt=0)
    account_id: Optional[int] = None
    destination_account_id: Optional[int] = None
    tx_date: date = Field(default_factory=date.today)
    notes: Optional[str] = None


class FinanceGoalResponse(BaseModel):
    id: int
    name: str
    target_amount: float
    current_amount: float
    target_date: Optional[date] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ==================== VEÍCULOS ====================

class VehicleCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    vehicle_type: Literal["moto", "carro", "outro"] = "moto"
    brand: Optional[str] = Field(default=None, max_length=60)
    model: Optional[str] = Field(default=None, max_length=80)
    year: Optional[int] = Field(default=None, ge=1950, le=2100)
    plate: Optional[str] = Field(default=None, max_length=20)
    current_km: int = Field(default=0, ge=0)
    fuel_type: str = Field(default="Gasolina", max_length=40)
    notes: Optional[str] = None


class VehicleUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    vehicle_type: Optional[Literal["moto", "carro", "outro"]] = None
    brand: Optional[str] = Field(default=None, max_length=60)
    model: Optional[str] = Field(default=None, max_length=80)
    year: Optional[int] = Field(default=None, ge=1950, le=2100)
    plate: Optional[str] = Field(default=None, max_length=20)
    current_km: Optional[int] = Field(default=None, ge=0)
    fuel_type: Optional[str] = Field(default=None, max_length=40)
    notes: Optional[str] = None


class VehicleResponse(BaseModel):
    id: int
    name: str
    vehicle_type: str
    brand: Optional[str] = None
    model: Optional[str] = None
    year: Optional[int] = None
    plate: Optional[str] = None
    current_km: int
    fuel_type: str
    notes: Optional[str] = None
    avg_km_per_liter: Optional[float] = None
    total_spent_30d: float = 0.0
    total_spent_all: float = 0.0
    pending_alerts_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class VehicleMaintenanceCreate(BaseModel):
    vehicle_id: int
    service_date: date = Field(default_factory=date.today)
    odometer_km: Optional[int] = Field(default=None, ge=0)
    category: str = Field(..., min_length=1, max_length=60)
    description: str = Field(..., min_length=1, max_length=200)
    cost: float = Field(default=0.0, ge=0)
    shop_name: Optional[str] = Field(default=None, max_length=120)
    next_due_km: Optional[int] = Field(default=None, ge=0)
    next_due_date: Optional[date] = None
    status: Literal["done", "scheduled"] = "done"
    notes: Optional[str] = None
    add_to_finance: bool = False
    finance_account_id: Optional[int] = None


class VehicleMaintenanceUpdate(BaseModel):
    status: Optional[Literal["done", "scheduled"]] = None
    service_date: Optional[date] = None
    odometer_km: Optional[int] = Field(default=None, ge=0)
    cost: Optional[float] = Field(default=None, ge=0)
    next_due_km: Optional[int] = Field(default=None, ge=0)
    next_due_date: Optional[date] = None
    notes: Optional[str] = None


class VehicleMaintenanceResponse(BaseModel):
    id: int
    vehicle_id: int
    vehicle_name: str
    service_date: date
    odometer_km: Optional[int] = None
    category: str
    description: str
    cost: float
    shop_name: Optional[str] = None
    next_due_km: Optional[int] = None
    next_due_date: Optional[date] = None
    status: str
    finance_tx_id: Optional[int] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class VehicleFuelCreate(BaseModel):
    vehicle_id: int
    fuel_date: date = Field(default_factory=date.today)
    odometer_km: int = Field(..., ge=0)
    liters: float = Field(..., gt=0)
    price_per_liter: float = Field(..., gt=0)
    total_cost: Optional[float] = Field(default=None, gt=0)
    fuel_type: str = Field(default="Gasolina Comum", max_length=40)
    full_tank: bool = True
    station_name: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = None
    add_to_finance: bool = False
    finance_account_id: Optional[int] = None


class VehicleFuelResponse(BaseModel):
    id: int
    vehicle_id: int
    vehicle_name: str
    fuel_date: date
    odometer_km: int
    liters: float
    price_per_liter: float
    total_cost: float
    fuel_type: str
    full_tank: bool
    station_name: Optional[str] = None
    km_per_liter: Optional[float] = None
    finance_tx_id: Optional[int] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class VehicleDocumentCreate(BaseModel):
    vehicle_id: int
    doc_type: str = Field(..., min_length=1, max_length=40)
    title: str = Field(..., min_length=1, max_length=160)
    due_date: date
    amount: float = Field(default=0.0, ge=0)
    status: Literal["pending", "paid"] = "pending"
    notes: Optional[str] = None
    add_to_finance: bool = False
    finance_account_id: Optional[int] = None


class VehicleDocumentUpdate(BaseModel):
    status: Optional[Literal["pending", "paid"]] = None
    due_date: Optional[date] = None
    amount: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = None


class VehicleDocumentResponse(BaseModel):
    id: int
    vehicle_id: int
    vehicle_name: str
    doc_type: str
    title: str
    due_date: date
    amount: float
    status: str
    finance_tx_id: Optional[int] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class VehicleAlertItem(BaseModel):
    alert_type: Literal["maintenance_km", "maintenance_date", "document"]
    severity: Literal["overdue", "soon", "upcoming"]
    vehicle_id: int
    vehicle_name: str
    title: str
    detail: str
    due_date: Optional[date] = None
    due_km: Optional[int] = None
    amount: Optional[float] = None
    source_id: int


class VehicleSummaryResponse(BaseModel):
    vehicles: List[VehicleResponse]
    alerts: List[VehicleAlertItem]
    total_spent_30d: float
    total_fuel_30d: float
    total_maintenance_30d: float
    total_docs_pending: float


# ==================== PESSOAS (PERSONAL CRM) ====================

class PersonPreferenceCreate(BaseModel):
    category: str = Field(..., min_length=1, max_length=60)
    subcategory: str = Field(..., min_length=1, max_length=60)
    sentiment: Literal["love", "like", "wishlist", "dislike", "hate"] = "love"
    title: str = Field(..., min_length=1, max_length=180)
    notes: Optional[str] = Field(default=None, max_length=240)


class PersonPreferenceUpdate(BaseModel):
    category: Optional[str] = Field(default=None, min_length=1, max_length=60)
    subcategory: Optional[str] = Field(default=None, min_length=1, max_length=60)
    sentiment: Optional[Literal["love", "like", "wishlist", "dislike", "hate"]] = None
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    notes: Optional[str] = Field(default=None, max_length=240)


class PersonPreferenceResponse(BaseModel):
    id: int
    person_id: int
    category: str
    subcategory: str
    sentiment: str
    title: str
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PersonScheduleCreate(BaseModel):
    day_label: str = Field(..., min_length=1, max_length=40)
    start_time: Optional[str] = Field(default=None, max_length=10)
    end_time: Optional[str] = Field(default=None, max_length=10)
    activity: str = Field(..., min_length=1, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=200)


class PersonScheduleResponse(BaseModel):
    id: int
    person_id: int
    day_label: str
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    activity: str
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PersonGiftCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    estimated_price: Optional[float] = Field(default=None, ge=0)
    occasion: Optional[str] = Field(default=None, max_length=80)
    link: Optional[str] = Field(default=None, max_length=300)
    status: Literal["idea", "bought", "given"] = "idea"
    notes: Optional[str] = Field(default=None, max_length=240)


class PersonGiftUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    estimated_price: Optional[float] = Field(default=None, ge=0)
    occasion: Optional[str] = Field(default=None, max_length=80)
    link: Optional[str] = Field(default=None, max_length=300)
    status: Optional[Literal["idea", "bought", "given"]] = None
    notes: Optional[str] = Field(default=None, max_length=240)


class PersonGiftResponse(BaseModel):
    id: int
    person_id: int
    title: str
    estimated_price: Optional[float] = None
    occasion: Optional[str] = None
    link: Optional[str] = None
    status: str
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PersonImportantDateCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=140)
    event_date: date
    recurring_yearly: bool = True
    notes: Optional[str] = Field(default=None, max_length=200)


class PersonImportantDateResponse(BaseModel):
    id: int
    person_id: int
    title: str
    event_date: date
    recurring_yearly: bool
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PersonLinkCreate(BaseModel):
    category: str = Field(default="Link", min_length=1, max_length=40)
    title: str = Field(..., min_length=1, max_length=160)
    url: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=300)


class PersonLinkResponse(BaseModel):
    id: int
    person_id: int
    category: str
    title: str
    url: Optional[str] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PersonCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    nickname: Optional[str] = Field(default=None, max_length=80)
    relationship_type: str = Field(default="Amigo(a)", min_length=1, max_length=40)
    is_favorite: bool = False
    birthday: Optional[date] = None

    phone: Optional[str] = Field(default=None, max_length=40)
    email: Optional[str] = Field(default=None, max_length=120)
    instagram: Optional[str] = Field(default=None, max_length=80)
    other_contact: Optional[str] = Field(default=None, max_length=160)
    address: Optional[str] = Field(default=None, max_length=240)

    shoe_size: Optional[str] = Field(default=None, max_length=20)
    foot_cm: Optional[str] = Field(default=None, max_length=20)
    shoe_eu_us: Optional[str] = Field(default=None, max_length=30)
    ring_size: Optional[str] = Field(default=None, max_length=20)
    ring_details: Optional[str] = Field(default=None, max_length=200)
    wrist_size: Optional[str] = Field(default=None, max_length=30)
    neck_size: Optional[str] = Field(default=None, max_length=30)
    head_size: Optional[str] = Field(default=None, max_length=30)

    shirt_size: Optional[str] = Field(default=None, max_length=20)
    pants_size: Optional[str] = Field(default=None, max_length=20)
    dress_size: Optional[str] = Field(default=None, max_length=20)
    jacket_size: Optional[str] = Field(default=None, max_length=20)
    underwear_size: Optional[str] = Field(default=None, max_length=40)

    height: Optional[str] = Field(default=None, max_length=20)
    weight: Optional[str] = Field(default=None, max_length=20)
    bust_cm: Optional[str] = Field(default=None, max_length=20)
    waist_cm: Optional[str] = Field(default=None, max_length=20)
    hip_cm: Optional[str] = Field(default=None, max_length=20)
    shoulder_cm: Optional[str] = Field(default=None, max_length=20)
    arm_cm: Optional[str] = Field(default=None, max_length=20)
    thigh_cm: Optional[str] = Field(default=None, max_length=20)
    inseam_cm: Optional[str] = Field(default=None, max_length=20)
    bust_upper_cm: Optional[str] = Field(default=None, max_length=20)
    bust_under_cm: Optional[str] = Field(default=None, max_length=20)
    thigh_left_cm: Optional[str] = Field(default=None, max_length=20)
    thigh_right_cm: Optional[str] = Field(default=None, max_length=20)
    thighs_together_cm: Optional[str] = Field(default=None, max_length=20)
    calf_cm: Optional[str] = Field(default=None, max_length=20)
    bicep_cm: Optional[str] = Field(default=None, max_length=20)
    forearm_cm: Optional[str] = Field(default=None, max_length=20)
    hips_max_cm: Optional[str] = Field(default=None, max_length=20)
    torso_length_cm: Optional[str] = Field(default=None, max_length=20)
    foot_left_cm: Optional[str] = Field(default=None, max_length=20)
    foot_right_cm: Optional[str] = Field(default=None, max_length=20)
    other_sizes: Optional[str] = Field(default=None, max_length=200)

    favorite_color: Optional[str] = Field(default=None, max_length=80)
    favorite_food: Optional[str] = Field(default=None, max_length=160)
    likes: Optional[str] = None
    dislikes: Optional[str] = None
    allergies: Optional[str] = Field(default=None, max_length=240)
    pix_key: Optional[str] = Field(default=None, max_length=140)
    zodiac_sign: Optional[str] = Field(default=None, max_length=30)
    blood_type: Optional[str] = Field(default=None, max_length=15)
    clothing_style: Optional[str] = Field(default=None, max_length=200)
    perfume_preference: Optional[str] = Field(default=None, max_length=160)
    important_details: Optional[str] = None
    notes: Optional[str] = None


class PersonUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    nickname: Optional[str] = Field(default=None, max_length=80)
    relationship_type: Optional[str] = Field(default=None, min_length=1, max_length=40)
    is_favorite: Optional[bool] = None
    birthday: Optional[date] = None

    phone: Optional[str] = Field(default=None, max_length=40)
    email: Optional[str] = Field(default=None, max_length=120)
    instagram: Optional[str] = Field(default=None, max_length=80)
    other_contact: Optional[str] = Field(default=None, max_length=160)
    address: Optional[str] = Field(default=None, max_length=240)

    shoe_size: Optional[str] = Field(default=None, max_length=20)
    foot_cm: Optional[str] = Field(default=None, max_length=20)
    shoe_eu_us: Optional[str] = Field(default=None, max_length=30)
    ring_size: Optional[str] = Field(default=None, max_length=20)
    ring_details: Optional[str] = Field(default=None, max_length=200)
    wrist_size: Optional[str] = Field(default=None, max_length=30)
    neck_size: Optional[str] = Field(default=None, max_length=30)
    head_size: Optional[str] = Field(default=None, max_length=30)

    shirt_size: Optional[str] = Field(default=None, max_length=20)
    pants_size: Optional[str] = Field(default=None, max_length=20)
    dress_size: Optional[str] = Field(default=None, max_length=20)
    jacket_size: Optional[str] = Field(default=None, max_length=20)
    underwear_size: Optional[str] = Field(default=None, max_length=40)

    height: Optional[str] = Field(default=None, max_length=20)
    weight: Optional[str] = Field(default=None, max_length=20)
    bust_cm: Optional[str] = Field(default=None, max_length=20)
    waist_cm: Optional[str] = Field(default=None, max_length=20)
    hip_cm: Optional[str] = Field(default=None, max_length=20)
    shoulder_cm: Optional[str] = Field(default=None, max_length=20)
    arm_cm: Optional[str] = Field(default=None, max_length=20)
    thigh_cm: Optional[str] = Field(default=None, max_length=20)
    inseam_cm: Optional[str] = Field(default=None, max_length=20)
    bust_upper_cm: Optional[str] = Field(default=None, max_length=20)
    bust_under_cm: Optional[str] = Field(default=None, max_length=20)
    thigh_left_cm: Optional[str] = Field(default=None, max_length=20)
    thigh_right_cm: Optional[str] = Field(default=None, max_length=20)
    thighs_together_cm: Optional[str] = Field(default=None, max_length=20)
    calf_cm: Optional[str] = Field(default=None, max_length=20)
    bicep_cm: Optional[str] = Field(default=None, max_length=20)
    forearm_cm: Optional[str] = Field(default=None, max_length=20)
    hips_max_cm: Optional[str] = Field(default=None, max_length=20)
    torso_length_cm: Optional[str] = Field(default=None, max_length=20)
    foot_left_cm: Optional[str] = Field(default=None, max_length=20)
    foot_right_cm: Optional[str] = Field(default=None, max_length=20)
    other_sizes: Optional[str] = Field(default=None, max_length=200)

    favorite_color: Optional[str] = Field(default=None, max_length=80)
    favorite_food: Optional[str] = Field(default=None, max_length=160)
    likes: Optional[str] = None
    dislikes: Optional[str] = None
    allergies: Optional[str] = Field(default=None, max_length=240)
    pix_key: Optional[str] = Field(default=None, max_length=140)
    zodiac_sign: Optional[str] = Field(default=None, max_length=30)
    blood_type: Optional[str] = Field(default=None, max_length=15)
    clothing_style: Optional[str] = Field(default=None, max_length=200)
    perfume_preference: Optional[str] = Field(default=None, max_length=160)
    important_details: Optional[str] = None
    notes: Optional[str] = None


class PersonResponse(BaseModel):
    id: int
    name: str
    nickname: Optional[str] = None
    relationship_type: str
    is_favorite: bool
    birthday: Optional[date] = None
    age: Optional[int] = None
    days_until_birthday: Optional[int] = None

    phone: Optional[str] = None
    email: Optional[str] = None
    instagram: Optional[str] = None
    other_contact: Optional[str] = None
    address: Optional[str] = None

    shoe_size: Optional[str] = None
    foot_cm: Optional[str] = None
    shoe_eu_us: Optional[str] = None
    ring_size: Optional[str] = None
    ring_details: Optional[str] = None
    wrist_size: Optional[str] = None
    neck_size: Optional[str] = None
    head_size: Optional[str] = None

    shirt_size: Optional[str] = None
    pants_size: Optional[str] = None
    dress_size: Optional[str] = None
    jacket_size: Optional[str] = None
    underwear_size: Optional[str] = None

    height: Optional[str] = None
    weight: Optional[str] = None
    bust_cm: Optional[str] = None
    bust_upper_cm: Optional[str] = None
    bust_under_cm: Optional[str] = None
    thigh_left_cm: Optional[str] = None
    thigh_right_cm: Optional[str] = None
    thighs_together_cm: Optional[str] = None
    calf_cm: Optional[str] = None
    bicep_cm: Optional[str] = None
    forearm_cm: Optional[str] = None
    hips_max_cm: Optional[str] = None
    torso_length_cm: Optional[str] = None
    foot_left_cm: Optional[str] = None
    foot_right_cm: Optional[str] = None
    waist_cm: Optional[str] = None
    hip_cm: Optional[str] = None
    shoulder_cm: Optional[str] = None
    arm_cm: Optional[str] = None
    thigh_cm: Optional[str] = None
    inseam_cm: Optional[str] = None
    other_sizes: Optional[str] = None

    favorite_color: Optional[str] = None
    favorite_food: Optional[str] = None
    likes: Optional[str] = None
    dislikes: Optional[str] = None
    allergies: Optional[str] = None
    pix_key: Optional[str] = None
    zodiac_sign: Optional[str] = None
    blood_type: Optional[str] = None
    clothing_style: Optional[str] = None
    perfume_preference: Optional[str] = None
    important_details: Optional[str] = None
    notes: Optional[str] = None

    preferences: List[PersonPreferenceResponse] = Field(default_factory=list)
    schedules: List[PersonScheduleResponse] = Field(default_factory=list)
    gift_ideas: List[PersonGiftResponse] = Field(default_factory=list)
    important_dates: List[PersonImportantDateResponse] = Field(default_factory=list)
    links: List[PersonLinkResponse] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class PersonCalendarEvent(BaseModel):
    event_type: Literal["birthday", "special_date"]
    person_id: int
    person_name: str
    title: str
    next_date: date
    days_until: int
    turning_age: Optional[int] = None


class PeopleSummaryResponse(BaseModel):
    total_people: int
    favorites_count: int
    upcoming_events: List[PersonCalendarEvent]
    people: List[PersonResponse]


# ==================== ACADEMIA ====================

class WorkoutExerciseCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=140)
    muscle_group: Optional[str] = Field(default=None, max_length=60)
    target_sets: int = Field(default=3, ge=1, le=20)
    target_reps: str = Field(default="10-12", min_length=1, max_length=30)
    current_weight_kg: Optional[float] = Field(default=None, ge=0)
    rest_seconds: Optional[int] = Field(default=60, ge=0, le=600)
    order_index: int = 0
    notes: Optional[str] = Field(default=None, max_length=240)


class WorkoutExerciseUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=140)
    muscle_group: Optional[str] = Field(default=None, max_length=60)
    target_sets: Optional[int] = Field(default=None, ge=1, le=20)
    target_reps: Optional[str] = Field(default=None, min_length=1, max_length=30)
    current_weight_kg: Optional[float] = Field(default=None, ge=0)
    rest_seconds: Optional[int] = Field(default=None, ge=0, le=600)
    notes: Optional[str] = Field(default=None, max_length=240)


class WorkoutExerciseResponse(BaseModel):
    id: int
    plan_id: int
    name: str
    muscle_group: Optional[str] = None
    target_sets: int
    target_reps: str
    current_weight_kg: Optional[float] = None
    rest_seconds: Optional[int] = None
    order_index: int
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class WorkoutPlanCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    focus: Optional[str] = Field(default=None, max_length=80)
    day_suggestion: Optional[str] = Field(default=None, max_length=60)
    notes: Optional[str] = None


class WorkoutPlanUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    focus: Optional[str] = Field(default=None, max_length=80)
    day_suggestion: Optional[str] = Field(default=None, max_length=60)
    notes: Optional[str] = None


class WorkoutPlanResponse(BaseModel):
    id: int
    name: str
    focus: Optional[str] = None
    day_suggestion: Optional[str] = None
    notes: Optional[str] = None
    exercises: List[WorkoutExerciseResponse] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class WorkoutSetLogCreate(BaseModel):
    exercise_name: str = Field(..., min_length=1, max_length=140)
    muscle_group: Optional[str] = Field(default=None, max_length=60)
    sets_done: int = Field(default=3, ge=1, le=20)
    reps_done: str = Field(default="10-12", min_length=1, max_length=30)
    weight_kg: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = Field(default=None, max_length=200)


class WorkoutSetLogResponse(BaseModel):
    id: int
    workout_log_id: int
    exercise_name: str
    muscle_group: Optional[str] = None
    sets_done: int
    reps_done: str
    weight_kg: Optional[float] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class WorkoutLogCreate(BaseModel):
    plan_id: Optional[int] = None
    plan_name: Optional[str] = Field(default=None, max_length=120)
    workout_date: date = Field(default_factory=date.today)
    duration_minutes: Optional[int] = Field(default=None, ge=1, le=480)
    cardio_minutes: int = Field(default=0, ge=0, le=300)
    effort_rating: int = Field(default=4, ge=1, le=5)
    notes: Optional[str] = None
    set_logs: List[WorkoutSetLogCreate] = Field(default_factory=list)


class WorkoutLogResponse(BaseModel):
    id: int
    plan_id: Optional[int] = None
    plan_name: str
    workout_date: date
    duration_minutes: Optional[int] = None
    cardio_minutes: int
    effort_rating: int
    notes: Optional[str] = None
    set_logs: List[WorkoutSetLogResponse] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class BodyMetricCreate(BaseModel):
    metric_date: date = Field(default_factory=date.today)
    weight_kg: Optional[float] = Field(default=None, gt=0, le=400)
    waist_cm: Optional[float] = Field(default=None, gt=0, le=300)
    hip_cm: Optional[float] = Field(default=None, gt=0, le=300)
    thigh_cm: Optional[float] = Field(default=None, gt=0, le=200)
    arm_cm: Optional[float] = Field(default=None, gt=0, le=120)
    notes: Optional[str] = Field(default=None, max_length=240)


class BodyMetricResponse(BaseModel):
    id: int
    metric_date: date
    weight_kg: Optional[float] = None
    waist_cm: Optional[float] = None
    hip_cm: Optional[float] = None
    thigh_cm: Optional[float] = None
    arm_cm: Optional[float] = None
    notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ExercisePR(BaseModel):
    exercise_name: str
    max_weight_kg: float
    achieved_date: date


class GymSummaryResponse(BaseModel):
    workouts_this_week: int
    workouts_last_30d: int
    total_cardio_30d: int
    avg_duration_minutes: Optional[int] = None
    latest_weight_kg: Optional[float] = None
    plans: List[WorkoutPlanResponse]
    logs: List[WorkoutLogResponse]
    metrics: List[BodyMetricResponse]
    prs: List[ExercisePR]


# ==================== ANOTAÇÕES GERAIS ====================

class GeneralNoteCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    category: str = Field(default="Geral", min_length=1, max_length=60)
    tags: Optional[str] = Field(default=None, max_length=240)
    content: str = ""
    color: Literal["violet", "sage", "sky", "rose", "coral", "amber", "neutral"] = "violet"
    is_pinned: bool = False
    is_pending: bool = False
    is_done: bool = False
    due_date: Optional[date] = None


class GeneralNoteUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    category: Optional[str] = Field(default=None, min_length=1, max_length=60)
    tags: Optional[str] = Field(default=None, max_length=240)
    content: Optional[str] = None
    color: Optional[Literal["violet", "sage", "sky", "rose", "coral", "amber", "neutral"]] = None
    is_pinned: Optional[bool] = None
    is_pending: Optional[bool] = None
    is_done: Optional[bool] = None
    due_date: Optional[date] = None


class GeneralNoteResponse(BaseModel):
    id: int
    title: str
    category: str
    tags: Optional[str] = None
    content: str
    color: str
    is_pinned: bool
    is_pending: bool = False
    is_done: bool = False
    due_date: Optional[date] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)