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
    Text,
)
from sqlalchemy.orm import relationship

from app.database import Base


class Trip(Base):
    __tablename__ = "trips"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(160), nullable=False)
    destination = Column(String(160), nullable=False)
    origin = Column(String(120), nullable=True)
    start_date = Column(Date, nullable=True, index=True)
    end_date = Column(Date, nullable=True)
    status = Column(String(30), default="planejando", nullable=False)  # planejando, confirmada, em_andamento, concluida, cancelada
    companions = Column(String(200), nullable=True)
    budget = Column(Float, default=0.0, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    itinerary_items = relationship(
        "TripItineraryItem",
        back_populates="trip",
        cascade="all, delete-orphan",
        order_by="TripItineraryItem.day_number.asc(), TripItineraryItem.start_time.asc(), TripItineraryItem.id.asc()",
    )
    bookings = relationship(
        "TripBooking",
        back_populates="trip",
        cascade="all, delete-orphan",
        order_by="TripBooking.start_date.asc(), TripBooking.id.asc()",
    )
    expenses = relationship(
        "TripExpense",
        back_populates="trip",
        cascade="all, delete-orphan",
        order_by="TripExpense.expense_date.desc(), TripExpense.id.desc()",
    )
    checklist_items = relationship(
        "TripChecklistItem",
        back_populates="trip",
        cascade="all, delete-orphan",
        order_by="TripChecklistItem.category.asc(), TripChecklistItem.id.asc()",
    )
    places = relationship(
        "TripPlace",
        back_populates="trip",
        cascade="all, delete-orphan",
        order_by="TripPlace.id.desc()",
    )


class TripItineraryItem(Base):
    __tablename__ = "trip_itinerary_items"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True)
    day_number = Column(Integer, default=1, nullable=False)
    item_date = Column(Date, nullable=True)
    period = Column(String(20), default="Manhã", nullable=False)  # Manhã, Tarde, Noite, Livre
    start_time = Column(String(10), nullable=True)
    title = Column(String(200), nullable=False)
    category = Column(String(40), default="Passeio", nullable=False)
    location = Column(String(220), nullable=True)
    link = Column(String(500), nullable=True)
    estimated_cost = Column(Float, default=0.0, nullable=False)
    is_done = Column(Boolean, default=False, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    trip = relationship("Trip", back_populates="itinerary_items")


class TripBooking(Base):
    __tablename__ = "trip_bookings"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True)
    booking_type = Column(String(30), default="hospedagem", nullable=False)  # voo, hospedagem, transporte, ingresso, seguro, outro
    title = Column(String(200), nullable=False)
    provider = Column(String(120), nullable=True)
    booking_code = Column(String(80), nullable=True)
    start_date = Column(Date, nullable=True)
    start_time = Column(String(10), nullable=True)
    end_date = Column(Date, nullable=True)
    end_time = Column(String(10), nullable=True)
    location = Column(String(240), nullable=True)
    cost = Column(Float, default=0.0, nullable=False)
    split_people = Column(Integer, default=1, nullable=False)
    status = Column(String(20), default="pendente", nullable=False)  # pendente, pago, cancelado
    link = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    trip = relationship("Trip", back_populates="bookings")


class TripExpense(Base):
    __tablename__ = "trip_expenses"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    category = Column(String(50), default="Alimentação", nullable=False)
    amount = Column(Float, nullable=False)
    split_people = Column(Integer, default=1, nullable=False)
    expense_date = Column(Date, default=date.today, nullable=False)
    status = Column(String(20), default="previsto", nullable=False)  # previsto, pago
    notes = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    trip = relationship("Trip", back_populates="expenses")


class TripChecklistItem(Base):
    __tablename__ = "trip_checklist_items"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(50), default="Roupas", nullable=False)
    title = Column(String(200), nullable=False)
    quantity = Column(Integer, default=1, nullable=False)
    is_checked = Column(Boolean, default=False, nullable=False)
    notes = Column(String(240), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    trip = relationship("Trip", back_populates="checklist_items")


class TripPlace(Base):
    __tablename__ = "trip_places"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(180), nullable=False)
    category = Column(String(50), default="Restaurante", nullable=False)
    status = Column(String(30), default="quero_ir", nullable=False)  # quero_ir, no_roteiro, fui, descartado
    address = Column(String(240), nullable=True)
    link = Column(String(500), nullable=True)
    estimated_cost = Column(Float, default=0.0, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    trip = relationship("Trip", back_populates="places")