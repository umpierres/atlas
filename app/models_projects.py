from datetime import datetime
from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(140), nullable=False, index=True)
    description = Column(Text, nullable=True)
    status = Column(String(30), default="em_andamento", nullable=False)  # ideia, planejando, em_andamento, pausado, concluido, arquivado
    category = Column(String(60), default="Software", nullable=False)
    stack = Column(String(240), nullable=True)
    repo_url = Column(String(300), nullable=True)
    live_url = Column(String(300), nullable=True)
    is_pinned = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)

    items = relationship(
        "ProjectItem",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectItem.id.desc()",
    )
    notes = relationship(
        "ProjectNote",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectNote.updated_at.desc()",
    )
    links = relationship(
        "ProjectLink",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectLink.id.desc()",
    )


class ProjectItem(Base):
    __tablename__ = "project_items"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    item_type = Column(String(30), default="ideia", nullable=False)      # ideia, feature, melhoria, bug, tarefa
    priority = Column(String(20), default="media", nullable=False)       # baixa, media, alta
    status = Column(String(30), default="ideia", nullable=False)         # ideia, planejado, fazendo, feito, descartado
    area = Column(String(60), nullable=True)                             # Ex: Mobile, Financeiro, Backend
    due_date = Column(Date, nullable=True)
    details = Column(Text, nullable=True)
    pending_note_id = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)

    project = relationship("Project", back_populates="items")


class ProjectNote(Base):
    __tablename__ = "project_notes"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(180), nullable=False)
    note_type = Column(String(40), default="decisao", nullable=False)    # decisao, arquitetura, anotacao, reuniao
    content = Column(Text, default="", nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)

    project = relationship("Project", back_populates="notes")


class ProjectLink(Base):
    __tablename__ = "project_links"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(160), nullable=False)
    category = Column(String(40), default="Referência", nullable=False)
    url = Column(String(500), nullable=False)
    notes = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    project = relationship("Project", back_populates="links")