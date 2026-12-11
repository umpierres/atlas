from datetime import date, datetime
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base

skin_entry_habits = Table(
    "skin_entry_habits",
    Base.metadata,
    Column("skin_entry_id", Integer, ForeignKey("skin_entries.id", ondelete="CASCADE"), primary_key=True),
    Column("habit_id", Integer, ForeignKey("habits.id", ondelete="CASCADE"), primary_key=True),
)

hair_log_products = Table(
    "hair_log_products",
    Base.metadata,
    Column("hair_log_id", Integer, ForeignKey("hair_logs.id", ondelete="CASCADE"), primary_key=True),
    Column("product_id", Integer, ForeignKey("products.id", ondelete="CASCADE"), primary_key=True),
)


# ==================== STUDY MANAGER ====================

class Subject(Base):
    __tablename__ = "subjects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, nullable=False)
    area = Column(String(80), default="Geral", nullable=False)
    description = Column(String(300), nullable=True)
    color = Column(String(20), default="violet", nullable=False)
    target_minutes_per_week = Column(Integer, default=0, nullable=False)
    is_pinned = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    sessions = relationship(
        "StudySession",
        back_populates="subject",
        cascade="all, delete-orphan",
    )
    topics = relationship(
        "StudyTopic",
        back_populates="subject",
        cascade="all, delete-orphan",
        order_by="StudyTopic.order_index.asc(), StudyTopic.id.asc()",
    )
    study_notes = relationship(
        "StudyNote",
        back_populates="subject",
        cascade="all, delete-orphan",
        order_by="StudyNote.is_pinned.desc(), StudyNote.updated_at.desc()",
    )
    resources = relationship(
        "StudyResource",
        back_populates="subject",
        cascade="all, delete-orphan",
        order_by="StudyResource.id.desc()",
    )


class StudyTopic(Base):
    __tablename__ = "study_topics"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    module_name = Column(String(100), nullable=True)  # Sub-área / módulo dentro da matéria
    status = Column(String(30), default="a_estudar", nullable=False)  # a_estudar, estudando, revisar, dominado
    priority = Column(String(20), default="media", nullable=False)    # baixa, media, alta
    notes = Column(Text, nullable=True)
    order_index = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)

    subject = relationship("Subject", back_populates="topics")


class StudyNote(Base):
    __tablename__ = "study_notes"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(180), nullable=False)
    category = Column(String(80), default="Conceito", nullable=False)
    content = Column(Text, default="", nullable=False)
    is_pinned = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)

    subject = relationship("Subject", back_populates="study_notes")


class StudyResource(Base):
    __tablename__ = "study_resources"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(180), nullable=False)
    resource_type = Column(String(40), default="Link", nullable=False)  # Curso, Livro, Vídeo, Documentação, Artigo, Exercícios, Link
    url = Column(String(500), nullable=True)
    status = Column(String(20), default="ativo", nullable=False)  # fila, ativo, concluido
    notes = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    subject = relationship("Subject", back_populates="resources")


class StudySession(Base):
    __tablename__ = "study_sessions"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id"), nullable=False)
    topic_id = Column(Integer, ForeignKey("study_topics.id", ondelete="SET NULL"), nullable=True)
    study_date = Column(Date, default=date.today, nullable=False)
    duration_minutes = Column(Integer, nullable=False)
    topic_studied = Column(String(200), nullable=False)
    mode = Column(String(20), default="manual", nullable=False)  # manual, timer, stopwatch
    notes = Column(Text, nullable=True)

    subject = relationship("Subject", back_populates="sessions")

    @property
    def subject_name(self) -> str:
        return self.subject.name if self.subject else ""


# ==================== HÁBITOS ====================

class Habit(Base):
    __tablename__ = "habits"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    habit_type = Column(String(20), default="build", nullable=False)  # "build" ou "avoid"
    tracking_mode = Column(String(20), default="boolean", nullable=False)  # "boolean" ou "numeric"
    unit = Column(String(30), nullable=True)  # Ex: "ml", "min", "páginas"
    daily_target = Column(Float, nullable=True)  # Ex: 2000
    category = Column(String(60), default="Saúde", nullable=False)
    target_days_per_week = Column(Integer, default=7, nullable=False)
    affects_skin_health = Column(Boolean, default=True, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    logs = relationship(
        "HabitLog",
        back_populates="habit",
        cascade="all, delete-orphan",
    )
    skin_entries = relationship(
        "SkinEntry",
        secondary=skin_entry_habits,
        back_populates="related_habits",
    )


class HabitLog(Base):
    __tablename__ = "habit_logs"
    __table_args__ = (
        UniqueConstraint("habit_id", "log_date", name="uq_habit_log_date"),
    )

    id = Column(Integer, primary_key=True, index=True)
    habit_id = Column(Integer, ForeignKey("habits.id"), nullable=False)
    log_date = Column(Date, default=date.today, nullable=False, index=True)
    status = Column(String(20), default="completed", nullable=False)  # completed, partial, failed
    numeric_value = Column(Float, nullable=True)
    trigger = Column(String(140), nullable=True)
    note = Column(Text, nullable=True)

    habit = relationship("Habit", back_populates="logs")

    @property
    def habit_name(self) -> str:
        return self.habit.name if self.habit else ""

    @property
    def habit_type(self) -> str:
        return self.habit.habit_type if self.habit else "build"

    @property
    def unit(self) -> str | None:
        return self.habit.unit if self.habit else None


# ==================== CONTEXTO DIÁRIO (Água, Sono, Humor, Skincare) ====================

class DailyContext(Base):
    __tablename__ = "daily_contexts"

    id = Column(Integer, primary_key=True, index=True)
    context_date = Column(Date, unique=True, nullable=False, index=True)
    water_ml = Column(Integer, default=0, nullable=False)
    water_goal_ml = Column(Integer, default=2000, nullable=False)
    sleep_hours = Column(Float, nullable=True)
    sleep_quality = Column(Integer, nullable=True)  # 1 a 5
    energy_level = Column(Integer, nullable=True)   # 1 a 5
    mood_level = Column(Integer, nullable=True)     # 1 a 5
    skin_oiliness = Column(String(20), nullable=True)     # baixa, media, alta
    skin_sensitivity = Column(String(20), nullable=True)  # baixa, media, alta
    skincare_morning = Column(Boolean, default=False, nullable=False)
    skincare_night = Column(Boolean, default=False, nullable=False)
    skincare_notes = Column(String(300), nullable=True)
    notes = Column(Text, nullable=True)


# ==================== PRATELEIRA DE PRODUTOS (Pele & Cabelo) ====================

class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(140), nullable=False)
    brand = Column(String(100), nullable=True)
    area = Column(String(20), nullable=False)  # "skin" ou "hair"
    subcategory = Column(String(60), nullable=False)
    routine_slot = Column(String(30), nullable=True)
    step_order = Column(Integer, default=1, nullable=False)
    frequency = Column(String(30), default="daily", nullable=False)  # daily, alternate_days, adaptation_14d, weekly
    adaptation_days = Column(Integer, default=0, nullable=False)
    usage_instructions = Column(Text, nullable=True)
    status = Column(String(20), default="em_teste", nullable=False)  # aprovado, em_teste, reprovado
    started_date = Column(Date, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    hair_logs = relationship(
        "HairLog",
        secondary=hair_log_products,
        back_populates="products",
    )


class ProductUsageLog(Base):
    __tablename__ = "product_usage_logs"
    __table_args__ = (
        UniqueConstraint("product_id", "usage_date", "slot", name="uq_product_usage_day_slot"),
    )

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    usage_date = Column(Date, default=date.today, nullable=False, index=True)
    slot = Column(String(20), nullable=False)  # "morning", "night", "hair"
    created_at = Column(DateTime, default=datetime.now, nullable=False)


# ==================== PELE & ESPINHAS ====================

class SkinEntry(Base):
    __tablename__ = "skin_entries"

    id = Column(Integer, primary_key=True, index=True)
    entry_date = Column(Date, default=date.today, nullable=False, index=True)
    acne_count = Column(Integer, default=1, nullable=False)
    location = Column(String(80), nullable=False)
    acne_type = Column(String(60), nullable=False)
    severity = Column(Integer, default=2, nullable=False)  # 1 a 5
    status = Column(String(30), default="nova", nullable=False)  # nova, inflamada, cicatrizando, resolvida
    resolved_date = Column(Date, nullable=True)
    photo_path = Column(String(260), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    related_habits = relationship(
        "Habit",
        secondary=skin_entry_habits,
        back_populates="skin_entries",
    )

    @property
    def related_habit_ids(self) -> list[int]:
        return [h.id for h in self.related_habits]

    @property
    def related_habit_names(self) -> list[str]:
        return [h.name for h in self.related_habits]


# ==================== CICLO MENSTRUAL (Dia a Dia) ====================

class CycleDayLog(Base):
    __tablename__ = "cycle_day_logs"

    id = Column(Integer, primary_key=True, index=True)
    log_date = Column(Date, unique=True, nullable=False, index=True)
    flow_level = Column(String(20), default="none", nullable=False)  # none, spotting, light, moderate, heavy
    cramp_intensity = Column(Integer, default=0, nullable=False)     # 0 a 3
    symptoms = Column(String(300), nullable=True)
    mood = Column(String(80), nullable=True)
    medication = Column(String(160), nullable=True)
    notes = Column(Text, nullable=True)


# ==================== CABELO ====================

class HairLog(Base):
    __tablename__ = "hair_logs"

    id = Column(Integer, primary_key=True, index=True)
    log_date = Column(Date, default=date.today, nullable=False, index=True)
    treatment_type = Column(String(50), nullable=False)
    products_text = Column(String(300), nullable=True)
    result_rating = Column(Integer, default=4, nullable=False)  # 1 a 5
    day_after_notes = Column(String(300), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    products = relationship(
        "Product",
        secondary=hair_log_products,
        back_populates="hair_logs",
    )

    @property
    def product_ids(self) -> list[int]:
        return [p.id for p in self.products]

    @property
    def product_names(self) -> list[str]:
        return [p.name for p in self.products]


# ==================== FINANCEIRO ====================

class FinanceAccount(Base):
    __tablename__ = "finance_accounts"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    account_type = Column(String(30), default="checking", nullable=False)  # checking, wallet, savings, credit_card
    initial_balance = Column(Float, default=0.0, nullable=False)
    balance_reference_date = Column(Date, nullable=True)
    is_default = Column(Boolean, default=False, nullable=False)
    credit_limit = Column(Float, nullable=True)
    closing_day = Column(Integer, nullable=True)
    due_day = Column(Integer, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class FinanceCategory(Base):
    __tablename__ = "finance_categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(80), nullable=False)
    category_type = Column(String(20), default="expense", nullable=False)  # expense, income
    monthly_budget = Column(Float, nullable=True)
    color = Column(String(20), default="violet", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class FinanceGoal(Base):
    __tablename__ = "finance_goals"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    target_amount = Column(Float, nullable=False)
    current_amount = Column(Float, default=0.0, nullable=False)
    target_date = Column(Date, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class FinanceTransaction(Base):
    __tablename__ = "finance_transactions"

    id = Column(Integer, primary_key=True, index=True)
    description = Column(String(200), nullable=False)
    tx_type = Column(String(20), nullable=False)  # income, expense, transfer, savings, withdraw
    amount = Column(Float, nullable=False)
    tx_date = Column(Date, default=date.today, nullable=False, index=True)
    payment_method = Column(String(30), default="pix", nullable=False)
    status = Column(String(20), default="paid", nullable=False)  # paid, pending
    is_fixed = Column(Boolean, default=False, nullable=False)
    affects_balance = Column(Boolean, default=True, nullable=False)
    installment_group = Column(String(40), nullable=True, index=True)
    installment_number = Column(Integer, nullable=True)
    installment_total = Column(Integer, nullable=True)

    account_id = Column(Integer, ForeignKey("finance_accounts.id"), nullable=False)
    destination_account_id = Column(Integer, ForeignKey("finance_accounts.id"), nullable=True)
    category_id = Column(Integer, ForeignKey("finance_categories.id"), nullable=True)
    goal_id = Column(Integer, ForeignKey("finance_goals.id"), nullable=True)

    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    account = relationship("FinanceAccount", foreign_keys=[account_id])
    destination_account = relationship("FinanceAccount", foreign_keys=[destination_account_id])
    category = relationship("FinanceCategory")
    goal = relationship("FinanceGoal")

    @property
    def account_name(self) -> str:
        return self.account.name if self.account else ""

    @property
    def destination_account_name(self) -> str | None:
        return self.destination_account.name if self.destination_account else None

    @property
    def category_name(self) -> str | None:
        return self.category.name if self.category else None

    @property
    def category_color(self) -> str:
        return self.category.color if self.category else "neutral"

    @property
    def goal_name(self) -> str | None:
        return self.goal.name if self.goal else None


# ==================== VEÍCULOS ====================

class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    vehicle_type = Column(String(20), default="moto", nullable=False)
    brand = Column(String(60), nullable=True)
    model = Column(String(80), nullable=True)
    year = Column(Integer, nullable=True)
    plate = Column(String(20), nullable=True)
    current_km = Column(Integer, default=0, nullable=False)
    fuel_type = Column(String(40), default="Gasolina", nullable=False)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    maintenances = relationship(
        "VehicleMaintenance",
        back_populates="vehicle",
        cascade="all, delete-orphan",
    )
    fuel_logs = relationship(
        "VehicleFuelLog",
        back_populates="vehicle",
        cascade="all, delete-orphan",
    )
    documents = relationship(
        "VehicleDocument",
        back_populates="vehicle",
        cascade="all, delete-orphan",
    )


class VehicleMaintenance(Base):
    __tablename__ = "vehicle_maintenances"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False)
    service_date = Column(Date, default=date.today, nullable=False, index=True)
    odometer_km = Column(Integer, nullable=True)
    category = Column(String(60), nullable=False)
    description = Column(String(200), nullable=False)
    cost = Column(Float, default=0.0, nullable=False)
    shop_name = Column(String(120), nullable=True)
    next_due_km = Column(Integer, nullable=True)
    next_due_date = Column(Date, nullable=True, index=True)
    status = Column(String(20), default="done", nullable=False)
    finance_tx_id = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    vehicle = relationship("Vehicle", back_populates="maintenances")

    @property
    def vehicle_name(self) -> str:
        return self.vehicle.name if self.vehicle else ""


class VehicleFuelLog(Base):
    __tablename__ = "vehicle_fuel_logs"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False)
    fuel_date = Column(Date, default=date.today, nullable=False, index=True)
    odometer_km = Column(Integer, nullable=False)
    liters = Column(Float, nullable=False)
    price_per_liter = Column(Float, nullable=False)
    total_cost = Column(Float, nullable=False)
    fuel_type = Column(String(40), default="Gasolina Comum", nullable=False)
    full_tank = Column(Boolean, default=True, nullable=False)
    station_name = Column(String(120), nullable=True)
    finance_tx_id = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    vehicle = relationship("Vehicle", back_populates="fuel_logs")

    @property
    def vehicle_name(self) -> str:
        return self.vehicle.name if self.vehicle else ""


class VehicleDocument(Base):
    __tablename__ = "vehicle_documents"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False)
    doc_type = Column(String(40), nullable=False)
    title = Column(String(160), nullable=False)
    due_date = Column(Date, nullable=False, index=True)
    amount = Column(Float, default=0.0, nullable=False)
    status = Column(String(20), default="pending", nullable=False)
    finance_tx_id = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    vehicle = relationship("Vehicle", back_populates="documents")

    @property
    def vehicle_name(self) -> str:
        return self.vehicle.name if self.vehicle else ""


# ==================== PESSOAS (PERSONAL CRM) ====================

class Person(Base):
    __tablename__ = "people"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False, index=True)
    nickname = Column(String(80), nullable=True)
    relationship_type = Column(String(40), default="Amigo(a)", nullable=False)
    is_favorite = Column(Boolean, default=False, nullable=False)
    birthday = Column(Date, nullable=True)

    # Contatos
    phone = Column(String(40), nullable=True)
    email = Column(String(120), nullable=True)
    instagram = Column(String(80), nullable=True)
    other_contact = Column(String(160), nullable=True)
    address = Column(String(240), nullable=True)

    # Medidas — Calçados & Acessórios
    shoe_size = Column(String(20), nullable=True)
    foot_cm = Column(String(20), nullable=True)
    shoe_eu_us = Column(String(30), nullable=True)
    ring_size = Column(String(20), nullable=True)
    ring_details = Column(String(200), nullable=True)
    wrist_size = Column(String(30), nullable=True)
    neck_size = Column(String(30), nullable=True)
    head_size = Column(String(30), nullable=True)

    # Medidas — Roupas
    shirt_size = Column(String(20), nullable=True)
    pants_size = Column(String(20), nullable=True)
    dress_size = Column(String(20), nullable=True)
    jacket_size = Column(String(20), nullable=True)
    underwear_size = Column(String(40), nullable=True)

    # Medidas — Corporais & Extras
    height = Column(String(20), nullable=True)
    weight = Column(String(20), nullable=True)
    bust_cm = Column(String(20), nullable=True)
    waist_cm = Column(String(20), nullable=True)
    hip_cm = Column(String(20), nullable=True)
    shoulder_cm = Column(String(20), nullable=True)
    arm_cm = Column(String(20), nullable=True)
    thigh_cm = Column(String(20), nullable=True)
    inseam_cm = Column(String(20), nullable=True)
    bust_upper_cm = Column(String(20), nullable=True)
    bust_under_cm = Column(String(20), nullable=True)
    thigh_left_cm = Column(String(20), nullable=True)
    thigh_right_cm = Column(String(20), nullable=True)
    thighs_together_cm = Column(String(20), nullable=True)
    calf_cm = Column(String(20), nullable=True)
    bicep_cm = Column(String(20), nullable=True)
    forearm_cm = Column(String(20), nullable=True)
    hips_max_cm = Column(String(20), nullable=True)
    torso_length_cm = Column(String(20), nullable=True)
    foot_left_cm = Column(String(20), nullable=True)
    foot_right_cm = Column(String(20), nullable=True)
    other_sizes = Column(String(200), nullable=True)

    # Resumo rápido de gostos, restrições & informações específicas
    favorite_color = Column(String(80), nullable=True)
    favorite_food = Column(String(160), nullable=True)
    likes = Column(Text, nullable=True)
    dislikes = Column(Text, nullable=True)
    allergies = Column(String(240), nullable=True)
    pix_key = Column(String(140), nullable=True)
    zodiac_sign = Column(String(30), nullable=True)
    blood_type = Column(String(15), nullable=True)
    clothing_style = Column(String(200), nullable=True)
    perfume_preference = Column(String(160), nullable=True)
    important_details = Column(Text, nullable=True)

    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    schedules = relationship(
        "PersonSchedule",
        back_populates="person",
        cascade="all, delete-orphan",
    )
    gift_ideas = relationship(
        "PersonGiftIdea",
        back_populates="person",
        cascade="all, delete-orphan",
    )
    important_dates = relationship(
        "PersonImportantDate",
        back_populates="person",
        cascade="all, delete-orphan",
    )
    preferences = relationship(
        "PersonPreference",
        back_populates="person",
        cascade="all, delete-orphan",
    )
    links = relationship(
        "PersonLink",
        back_populates="person",
        cascade="all, delete-orphan",
    )
    debts = relationship(
        "PersonDebt",
        back_populates="person",
        cascade="all, delete-orphan",
        order_by="PersonDebt.debt_date.desc(), PersonDebt.id.desc()",
    )


class PersonPreference(Base):
    __tablename__ = "person_preferences"

    id = Column(Integer, primary_key=True, index=True)
    person_id = Column(Integer, ForeignKey("people.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(60), nullable=False)
    subcategory = Column(String(60), nullable=False)
    sentiment = Column(String(20), default="love", nullable=False)
    title = Column(String(180), nullable=False)
    notes = Column(String(240), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    person = relationship("Person", back_populates="preferences")


class PersonSchedule(Base):
    __tablename__ = "person_schedules"

    id = Column(Integer, primary_key=True, index=True)
    person_id = Column(Integer, ForeignKey("people.id", ondelete="CASCADE"), nullable=False)
    day_label = Column(String(40), nullable=False)
    start_time = Column(String(10), nullable=True)
    end_time = Column(String(10), nullable=True)
    activity = Column(String(120), nullable=False)
    notes = Column(String(200), nullable=True)

    person = relationship("Person", back_populates="schedules")


class PersonGiftIdea(Base):
    __tablename__ = "person_gift_ideas"

    id = Column(Integer, primary_key=True, index=True)
    person_id = Column(Integer, ForeignKey("people.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(160), nullable=False)
    estimated_price = Column(Float, nullable=True)
    occasion = Column(String(80), nullable=True)
    link = Column(String(300), nullable=True)
    status = Column(String(20), default="idea", nullable=False)
    notes = Column(String(240), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    person = relationship("Person", back_populates="gift_ideas")


class PersonImportantDate(Base):
    __tablename__ = "person_important_dates"

    id = Column(Integer, primary_key=True, index=True)
    person_id = Column(Integer, ForeignKey("people.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(140), nullable=False)
    event_date = Column(Date, nullable=False)
    recurring_yearly = Column(Boolean, default=True, nullable=False)
    notes = Column(String(200), nullable=True)

    person = relationship("Person", back_populates="important_dates")


class PersonLink(Base):
    __tablename__ = "person_links"

    id = Column(Integer, primary_key=True, index=True)
    person_id = Column(Integer, ForeignKey("people.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(40), default="Link", nullable=False)
    title = Column(String(160), nullable=False)
    url = Column(String(500), nullable=True)
    notes = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    person = relationship("Person", back_populates="links")


class PersonDebt(Base):
    __tablename__ = "person_debts"

    id = Column(Integer, primary_key=True, index=True)
    person_id = Column(Integer, ForeignKey("people.id", ondelete="CASCADE"), nullable=False, index=True)
    direction = Column(String(20), default="owes_me", nullable=False)  # "owes_me" (Me deve) ou "i_owe" (Eu devo)
    description = Column(String(200), nullable=False)
    amount = Column(Float, nullable=False)
    debt_date = Column(Date, default=date.today, nullable=False, index=True)
    due_date = Column(Date, nullable=True, index=True)
    status = Column(String(20), default="open", nullable=False, index=True)  # "open", "settled"
    settled_date = Column(Date, nullable=True)
    finance_tx_id = Column(Integer, nullable=True, index=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    person = relationship("Person", back_populates="debts")


# ==================== ACADEMIA ====================

class WorkoutPlan(Base):
    __tablename__ = "workout_plans"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    focus = Column(String(80), nullable=True)
    day_suggestion = Column(String(60), nullable=True)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    exercises = relationship(
        "WorkoutExercise",
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="WorkoutExercise.order_index.asc(), WorkoutExercise.id.asc()",
    )


class WorkoutExercise(Base):
    __tablename__ = "workout_exercises"

    id = Column(Integer, primary_key=True, index=True)
    plan_id = Column(Integer, ForeignKey("workout_plans.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(140), nullable=False)
    muscle_group = Column(String(60), nullable=True)
    target_sets = Column(Integer, default=3, nullable=False)
    target_reps = Column(String(30), default="10-12", nullable=False)
    current_weight_kg = Column(Float, nullable=True)
    rest_seconds = Column(Integer, nullable=True)
    order_index = Column(Integer, default=0, nullable=False)
    notes = Column(String(240), nullable=True)

    plan = relationship("WorkoutPlan", back_populates="exercises")


class WorkoutLog(Base):
    __tablename__ = "workout_logs"

    id = Column(Integer, primary_key=True, index=True)
    plan_id = Column(Integer, ForeignKey("workout_plans.id", ondelete="SET NULL"), nullable=True)
    plan_name = Column(String(120), nullable=False)
    workout_date = Column(Date, default=date.today, nullable=False, index=True)
    duration_minutes = Column(Integer, nullable=True)
    cardio_minutes = Column(Integer, default=0, nullable=False)
    effort_rating = Column(Integer, default=4, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    set_logs = relationship(
        "WorkoutSetLog",
        back_populates="workout_log",
        cascade="all, delete-orphan",
    )


class WorkoutSetLog(Base):
    __tablename__ = "workout_set_logs"

    id = Column(Integer, primary_key=True, index=True)
    workout_log_id = Column(Integer, ForeignKey("workout_logs.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_name = Column(String(140), nullable=False)
    muscle_group = Column(String(60), nullable=True)
    sets_done = Column(Integer, default=3, nullable=False)
    reps_done = Column(String(30), default="10-12", nullable=False)
    weight_kg = Column(Float, nullable=True)
    notes = Column(String(200), nullable=True)

    workout_log = relationship("WorkoutLog", back_populates="set_logs")


class BodyMetric(Base):
    __tablename__ = "body_metrics"

    id = Column(Integer, primary_key=True, index=True)
    metric_date = Column(Date, default=date.today, nullable=False, index=True)
    weight_kg = Column(Float, nullable=True)
    waist_cm = Column(Float, nullable=True)
    hip_cm = Column(Float, nullable=True)
    thigh_cm = Column(Float, nullable=True)
    arm_cm = Column(Float, nullable=True)
    notes = Column(String(240), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


# ==================== ANOTAÇÕES GERAIS ====================

class GeneralNote(Base):
    __tablename__ = "general_notes"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(180), nullable=False, index=True)
    category = Column(String(60), default="Geral", nullable=False, index=True)
    tags = Column(String(240), nullable=True)
    content = Column(Text, default="", nullable=False)
    color = Column(String(20), default="violet", nullable=False)
    is_pinned = Column(Boolean, default=False, nullable=False)
    is_pending = Column(Boolean, default=False, nullable=False, index=True)
    is_done = Column(Boolean, default=False, nullable=False, index=True)
    due_date = Column(Date, nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)