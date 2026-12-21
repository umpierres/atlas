from datetime import date, datetime
from sqlalchemy import Column, Date, DateTime, Float, ForeignKey, Integer, String, Text

from app.database import Base


class StudyCard(Base):
    __tablename__ = "study_cards"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    front = Column(Text, nullable=False)               # Pergunta / Conceito / Palavra / Código
    back = Column(Text, nullable=False)                # Resposta / Explicação direta
    example = Column(Text, nullable=True)              # Exemplo real ou contraexemplo
    tag = Column(String(80), nullable=True)            # Sub-assunto / módulo
    ease_factor = Column(Float, default=2.5, nullable=False)
    interval_days = Column(Integer, default=0, nullable=False)
    repetitions = Column(Integer, default=0, nullable=False)
    lapses = Column(Integer, default=0, nullable=False)
    next_review_date = Column(Date, default=date.today, nullable=False, index=True)
    last_reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class StudyBlocker(Base):
    __tablename__ = "study_blockers"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)        # O que travou / erro recorrente
    symptom = Column(Text, nullable=True)              # Onde errei / confusão
    resolution = Column(Text, nullable=True)           # Por que acontece / como destravar
    status = Column(String(20), default="aberto", nullable=False, index=True)  # aberto, destravado
    resolved_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)
