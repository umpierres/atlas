from datetime import date, datetime
from sqlalchemy import Boolean, Column, Date, DateTime, Integer, String, Text

from app.database import Base


class NexusState(Base):
    __tablename__ = "nexus_state"

    id = Column(Integer, primary_key=True, index=True)
    safeword = Column(String(20), default="green", nullable=False)
    mood_domme = Column(String(60), default="No comando", nullable=False)
    mood_sub = Column(String(60), default="Obediente", nullable=False)
    sub_points = Column(Integer, default=0, nullable=False)
    last_pulse_from = Column(String(20), nullable=True)
    last_pulse_at = Column(DateTime, nullable=True)
    contract_text = Column(Text, default="", nullable=False)
    contract_accepted_at = Column(DateTime, nullable=True)


class NexusInfraction(Base):
    __tablename__ = "nexus_infractions"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(220), nullable=False)
    severity = Column(String(20), default="medium", nullable=False)
    points = Column(Integer, default=2, nullable=False)
    infraction_date = Column(Date, default=date.today, nullable=False)
    consequence = Column(String(300), nullable=False)
    private_notes = Column(Text, nullable=True)
    status = Column(String(20), default="pending", nullable=False)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusRule(Base):
    __tablename__ = "nexus_rules"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(240), nullable=False)
    category = Column(String(40), default="Postura", nullable=False)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusOrder(Base):
    __tablename__ = "nexus_orders"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(240), nullable=False)
    deadline = Column(String(80), nullable=True)
    points_reward = Column(Integer, default=10, nullable=False)
    status = Column(String(20), default="pending", nullable=False)
    sub_done = Column(Boolean, default=False, nullable=False)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusPermission(Base):
    __tablename__ = "nexus_permissions"

    id = Column(Integer, primary_key=True, index=True)
    request_text = Column(String(240), nullable=False)
    status = Column(String(20), default="pending", nullable=False)
    condition_text = Column(String(240), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    responded_at = Column(DateTime, nullable=True)


class NexusProtocol(Base):
    __tablename__ = "nexus_protocols"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(220), nullable=False)
    duration_days = Column(Integer, default=7, nullable=False)
    current_day = Column(Integer, default=0, nullable=False)
    status = Column(String(20), default="active", nullable=False)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusConsequence(Base):
    __tablename__ = "nexus_consequences"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(240), nullable=False)
    intensity = Column(String(20), default="leve", nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusReward(Base):
    __tablename__ = "nexus_rewards"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    cost_points = Column(Integer, default=30, nullable=False)
    redeemed_count = Column(Integer, default=0, nullable=False)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusPractice(Base):
    __tablename__ = "nexus_practices"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(60), default="Dinâmica", nullable=False)
    name = Column(String(160), nullable=False)
    description = Column(Text, nullable=True)
    response = Column(String(20), default="maybe", nullable=False)
    direction = Column(String(20), default="both", nullable=False)
    intensity = Column(Integer, default=3, nullable=False)
    fetish_id = Column(Integer, nullable=True)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusPracticeHistory(Base):
    __tablename__ = "nexus_practice_history"

    id = Column(Integer, primary_key=True, index=True)
    practice_id = Column(Integer, nullable=False, index=True)
    practice_name = Column(String(160), nullable=False)
    change_summary = Column(String(280), nullable=False)
    changed_by = Column(String(20), default="domme", nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusBodyZone(Base):
    __tablename__ = "nexus_body_zones"

    id = Column(Integer, primary_key=True, index=True)
    zone_key = Column(String(60), unique=True, nullable=False)
    label = Column(String(80), nullable=False)
    status = Column(String(20), default="unknown", nullable=False)
    notes = Column(String(260), nullable=True)
    sub_notes = Column(String(260), nullable=True)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusSuggestion(Base):
    __tablename__ = "nexus_suggestions"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    category = Column(String(60), default="Poder & Dinâmica", nullable=False)
    details = Column(Text, nullable=True)
    private_notes = Column(Text, nullable=True)
    sub_reply = Column(String(30), default="pending", nullable=False)
    sub_comment = Column(String(240), nullable=True)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusScene(Base):
    __tablename__ = "nexus_scenes"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(180), nullable=False)
    prep_notes = Column(Text, nullable=True)
    warmup_notes = Column(Text, nullable=True)
    main_notes = Column(Text, nullable=True)
    aftercare_notes = Column(Text, nullable=True)
    fetish_ids = Column(String(200), default="", nullable=False)
    visible_to_sub = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusSession(Base):
    __tablename__ = "nexus_sessions"

    id = Column(Integer, primary_key=True, index=True)
    session_date = Column(Date, default=date.today, nullable=False)
    title = Column(String(180), nullable=False)
    pre_energy = Column(Integer, default=4, nullable=False)
    pre_mood = Column(String(80), nullable=True)
    pre_sensitivity = Column(String(80), nullable=True)
    pre_need = Column(String(200), nullable=True)
    aftercare_kit = Column(String(80), default="Acolhimento Intenso", nullable=False)
    post_worked = Column(Text, nullable=True)
    post_adjust = Column(Text, nullable=True)
    subdrop_24h = Column(String(240), nullable=True)
    subdrop_48h = Column(String(240), nullable=True)
    is_hall_of_fame = Column(Boolean, default=False, nullable=False)
    private_notes = Column(Text, nullable=True)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusToy(Base):
    __tablename__ = "nexus_toys"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(160), nullable=False)
    category = Column(String(60), default="Acessório", nullable=False)
    material = Column(String(80), nullable=True)
    care_notes = Column(String(240), nullable=True)
    status = Column(String(20), default="owned", nullable=False)
    link = Column(String(400), nullable=True)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class NexusGlossaryTerm(Base):
    __tablename__ = "nexus_glossary"

    id = Column(Integer, primary_key=True, index=True)
    term = Column(String(120), nullable=False)
    category = Column(String(60), default="Estrutura", nullable=False)
    definition = Column(Text, nullable=False)
    example = Column(String(260), nullable=True)
    visible_to_sub = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)