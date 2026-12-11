import json
import re
import threading
from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session, joinedload

from app import models
from app.database import get_db
from app.models_projects import Project, ProjectItem, ProjectLink, ProjectNote

router = APIRouter(prefix="/api/projects", tags=["Projects"])

_SCHEMA_LOCK = threading.Lock()
_SCHEMA_CHECKED = False

VALID_PROJECT_STATUS = {"ideia", "planejando", "em_andamento", "pausado", "concluido", "arquivado"}
VALID_ITEM_TYPES = {"ideia", "feature", "melhoria", "bug", "tarefa"}
VALID_PRIORITIES = {"baixa", "media", "alta"}
VALID_ITEM_STATUS = {"ideia", "planejado", "fazendo", "feito", "descartado"}
VALID_NOTE_TYPES = {"decisao", "arquitetura", "anotacao", "reuniao"}


def _ensure_projects_schema(db: Session) -> None:
    global _SCHEMA_CHECKED
    if not _SCHEMA_CHECKED:
        with _SCHEMA_LOCK:
            if not _SCHEMA_CHECKED:
                engine = db.get_bind()
                Project.__table__.create(bind=engine, checkfirst=True)
                ProjectItem.__table__.create(bind=engine, checkfirst=True)
                ProjectNote.__table__.create(bind=engine, checkfirst=True)
                ProjectLink.__table__.create(bind=engine, checkfirst=True)
                _SCHEMA_CHECKED = True


def _clean_enum(val: Optional[str], allowed: set[str], default: str) -> str:
    if not val:
        return default
    norm = str(val).strip().lower()
    return norm if norm in allowed else default


def _parse_optional_date(val: Any) -> Optional[date]:
    if not val:
        return None
    if isinstance(val, date) and not isinstance(val, datetime):
        return val
    s = str(val).strip()
    if not s:
        return None
    try:
        return date.fromisoformat(s[:10])
    except ValueError:
        return None


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", text.strip().lower()).strip("_")
    return slug or "projeto"


def _project_query(db: Session):
    return db.query(Project).options(
        joinedload(Project.items),
        joinedload(Project.notes),
        joinedload(Project.links),
    )


# ==================== SCHEMAS ====================

class ProjectItemCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    item_type: Literal["ideia", "feature", "melhoria", "bug", "tarefa"] = "ideia"
    priority: Literal["baixa", "media", "alta"] = "media"
    status: Literal["ideia", "planejado", "fazendo", "feito", "descartado"] = "ideia"
    area: Optional[str] = Field(default=None, max_length=60)
    due_date: Optional[date] = None
    details: Optional[str] = None


class ProjectItemUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    item_type: Optional[Literal["ideia", "feature", "melhoria", "bug", "tarefa"]] = None
    priority: Optional[Literal["baixa", "media", "alta"]] = None
    status: Optional[Literal["ideia", "planejado", "fazendo", "feito", "descartado"]] = None
    area: Optional[str] = Field(default=None, max_length=60)
    due_date: Optional[date] = None
    details: Optional[str] = None


class ProjectItemResponse(BaseModel):
    id: int
    project_id: int
    title: str
    item_type: str
    priority: str
    status: str
    area: Optional[str] = None
    due_date: Optional[date] = None
    details: Optional[str] = None
    pending_note_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProjectNoteCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    note_type: Literal["decisao", "arquitetura", "anotacao", "reuniao"] = "decisao"
    content: str = ""


class ProjectNoteUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    note_type: Optional[Literal["decisao", "arquitetura", "anotacao", "reuniao"]] = None
    content: Optional[str] = None


class ProjectNoteResponse(BaseModel):
    id: int
    project_id: int
    title: str
    note_type: str
    content: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProjectLinkCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    category: str = Field(default="Referência", min_length=1, max_length=40)
    url: str = Field(..., min_length=1, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=300)


class ProjectLinkResponse(BaseModel):
    id: int
    project_id: int
    title: str
    category: str
    url: str
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=140)
    description: Optional[str] = None
    status: Literal["ideia", "planejando", "em_andamento", "pausado", "concluido", "arquivado"] = "em_andamento"
    category: str = Field(default="Software", min_length=1, max_length=60)
    stack: Optional[str] = Field(default=None, max_length=240)
    repo_url: Optional[str] = Field(default=None, max_length=300)
    live_url: Optional[str] = Field(default=None, max_length=300)
    is_pinned: bool = False


class ProjectUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=140)
    description: Optional[str] = None
    status: Optional[Literal["ideia", "planejando", "em_andamento", "pausado", "concluido", "arquivado"]] = None
    category: Optional[str] = Field(default=None, min_length=1, max_length=60)
    stack: Optional[str] = Field(default=None, max_length=240)
    repo_url: Optional[str] = Field(default=None, max_length=300)
    live_url: Optional[str] = Field(default=None, max_length=300)
    is_pinned: Optional[bool] = None


class ProjectResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    status: str
    category: str
    stack: Optional[str] = None
    repo_url: Optional[str] = None
    live_url: Optional[str] = None
    is_pinned: bool
    created_at: datetime
    updated_at: datetime
    items: List[ProjectItemResponse] = Field(default_factory=list)
    notes: List[ProjectNoteResponse] = Field(default_factory=list)
    links: List[ProjectLinkResponse] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class ProjectImportRequest(BaseModel):
    data: Dict[str, Any]
    target_project_id: Optional[int] = None
    merge_by_name: bool = True


# ==================== ESTRUTURA ESPERADA (MODELO JSON) ====================

IMPORT_TEMPLATE = {
    "name": "Nome do Projeto",
    "description": "Resumo curto do objetivo do projeto.",
    "status": "em_andamento",
    "category": "Software",
    "stack": "FastAPI, SQLAlchemy, Supabase, JS",
    "repo_url": "https://github.com/usuario/repositorio",
    "live_url": "https://meu-projeto.vercel.app",
    "is_pinned": True,
    "items": [
        {
            "title": "Título da ideia, feature ou bug",
            "item_type": "feature",
            "priority": "alta",
            "status": "planejado",
            "area": "Financeiro",
            "due_date": "2026-12-20",
            "details": "Detalhes técnicos, regras ou observações."
        }
    ],
    "notes": [
        {
            "title": "Decisão de arquitetura",
            "note_type": "decisao",
            "content": "Explicação do porquê escolhemos essa abordagem."
        }
    ],
    "links": [
        {
            "title": "Painel Supabase",
            "category": "Infra",
            "url": "https://supabase.com/dashboard",
            "notes": "Banco de produção"
        }
    ]
}

IMPORT_FIELD_DOCS = {
    "status (projeto)": ["ideia", "planejando", "em_andamento", "pausado", "concluido", "arquivado"],
    "items[].item_type": ["ideia", "feature", "melhoria", "bug", "tarefa"],
    "items[].priority": ["baixa", "media", "alta"],
    "items[].status": ["ideia", "planejado", "fazendo", "feito", "descartado"],
    "items[].due_date": "YYYY-MM-DD ou null (opcional)",
    "notes[].note_type": ["decisao", "arquitetura", "anotacao", "reuniao"],
    "obs": "Se o projeto já existir (mesmo nome ou selecionado na tela), a importação adiciona apenas os itens, notas e links novos sem duplicar os existentes.",
}


@router.get("/template")
def get_import_template():
    return {
        "fields": IMPORT_FIELD_DOCS,
        "example": IMPORT_TEMPLATE,
    }


# ==================== PROJETOS CRUD ====================

@router.get("", response_model=List[ProjectResponse])
def list_projects(
    status_filter: Optional[str] = None,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
):
    _ensure_projects_schema(db)
    query = _project_query(db)
    if status_filter:
        query = query.filter(Project.status == status_filter)
    projects = query.order_by(Project.is_pinned.desc(), Project.updated_at.desc()).all()

    if q and q.strip():
        term = q.strip().lower()
        projects = [
            p for p in projects
            if term in (p.name or "").lower()
            or term in (p.description or "").lower()
            or term in (p.stack or "").lower()
            or term in (p.category or "").lower()
            or any(term in (i.title or "").lower() or term in (i.details or "").lower() for i in p.items)
        ]
    return projects


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    now = datetime.now()
    proj = Project(**payload.model_dump(), created_at=now, updated_at=now)
    db.add(proj)
    db.commit()
    return _project_query(db).filter(Project.id == proj.id).first()


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(project_id: int, payload: ProjectUpdate, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(proj, field, value)
    proj.updated_at = datetime.now()
    db.commit()
    return _project_query(db).filter(Project.id == project_id).first()


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: int, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    db.delete(proj)
    db.commit()


# ==================== ITENS (IDEIAS / BACKLOG) ====================

@router.post("/{project_id}/items", response_model=ProjectItemResponse, status_code=status.HTTP_201_CREATED)
def create_project_item(project_id: int, payload: ProjectItemCreate, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    now = datetime.now()
    item = ProjectItem(project_id=project_id, **payload.model_dump(), created_at=now, updated_at=now)
    proj.updated_at = now
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.patch("/items/{item_id}", response_model=ProjectItemResponse)
def update_project_item(item_id: int, payload: ProjectItemUpdate, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    item = db.query(ProjectItem).filter(ProjectItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item não encontrado.")
    now = datetime.now()
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, value)
    item.updated_at = now
    if item.project:
        item.project.updated_at = now
    db.commit()
    db.refresh(item)
    return item


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project_item(item_id: int, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    item = db.query(ProjectItem).filter(ProjectItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item não encontrado.")
    if item.project:
        item.project.updated_at = datetime.now()
    db.delete(item)
    db.commit()


@router.post("/items/{item_id}/to-pending")
def send_item_to_dashboard_pending(item_id: int, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    item = (
        db.query(ProjectItem)
        .options(joinedload(ProjectItem.project))
        .filter(ProjectItem.id == item_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Item não encontrado.")

    now = datetime.now()
    proj_name = item.project.name if item.project else "Projeto"
    note_title = f"[{proj_name}] {item.title}"[:180]
    tags_parts = [item.item_type, item.area or ""]
    tags_str = ", ".join([t for t in tags_parts if t])[:240] or None

    if item.pending_note_id:
        existing_note = (
            db.query(models.GeneralNote)
            .filter(models.GeneralNote.id == item.pending_note_id)
            .first()
        )
        if existing_note:
            existing_note.title = note_title
            existing_note.content = item.details or existing_note.content
            existing_note.due_date = item.due_date
            existing_note.is_pending = True
            existing_note.is_done = item.status == "feito"
            existing_note.updated_at = now
            db.commit()
            return {"ok": True, "note_id": existing_note.id, "updated": True}

    note = models.GeneralNote(
        title=note_title,
        category="Projetos",
        tags=tags_str,
        content=item.details or f"Item do projeto {proj_name} (prioridade: {item.priority}).",
        color="violet",
        is_pinned=item.priority == "alta",
        is_pending=True,
        is_done=item.status == "feito",
        due_date=item.due_date,
        created_at=now,
        updated_at=now,
    )
    db.add(note)
    db.flush()
    item.pending_note_id = note.id
    item.updated_at = now
    db.commit()
    return {"ok": True, "note_id": note.id, "updated": False}


# ==================== NOTAS DO PROJETO ====================

@router.post("/{project_id}/notes", response_model=ProjectNoteResponse, status_code=status.HTTP_201_CREATED)
def create_project_note(project_id: int, payload: ProjectNoteCreate, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    now = datetime.now()
    note = ProjectNote(project_id=project_id, **payload.model_dump(), created_at=now, updated_at=now)
    proj.updated_at = now
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@router.patch("/notes/{note_id}", response_model=ProjectNoteResponse)
def update_project_note(note_id: int, payload: ProjectNoteUpdate, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    note = db.query(ProjectNote).filter(ProjectNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Nota não encontrada.")
    now = datetime.now()
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(note, field, value)
    note.updated_at = now
    if note.project:
        note.project.updated_at = now
    db.commit()
    db.refresh(note)
    return note


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project_note(note_id: int, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    note = db.query(ProjectNote).filter(ProjectNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Nota não encontrada.")
    if note.project:
        note.project.updated_at = datetime.now()
    db.delete(note)
    db.commit()


# ==================== LINKS DO PROJETO ====================

@router.post("/{project_id}/links", response_model=ProjectLinkResponse, status_code=status.HTTP_201_CREATED)
def create_project_link(project_id: int, payload: ProjectLinkCreate, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    now = datetime.now()
    link = ProjectLink(project_id=project_id, **payload.model_dump(), created_at=now)
    proj.updated_at = now
    db.add(link)
    db.commit()
    db.refresh(link)
    return link


@router.delete("/links/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project_link(link_id: int, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    link = db.query(ProjectLink).filter(ProjectLink.id == link_id).first()
    if not link:
        raise HTTPException(status_code=404, detail="Link não encontrado.")
    if link.project:
        link.project.updated_at = datetime.now()
    db.delete(link)
    db.commit()


# ==================== IMPORTAÇÃO & EXPORTAÇÃO ====================

@router.post("/import")
def import_project_json(payload: ProjectImportRequest, db: Session = Depends(get_db)):
    _ensure_projects_schema(db)
    raw = payload.data
    if not isinstance(raw, dict):
        raise HTTPException(status_code=400, detail="O JSON precisa ser um objeto com os dados do projeto.")

    now = datetime.now()
    proj: Optional[Project] = None
    created_project = False

    if payload.target_project_id:
        proj = _project_query(db).filter(Project.id == payload.target_project_id).first()
        if not proj:
            raise HTTPException(status_code=404, detail="Projeto de destino não encontrado.")
    else:
        name = str(raw.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="O campo obrigatório 'name' está vazio no JSON.")
        if payload.merge_by_name:
            proj = (
                _project_query(db)
                .filter(Project.name.ilike(name))
                .first()
            )
        if not proj:
            proj = Project(
                name=name[:140],
                description=(str(raw["description"]).strip() if raw.get("description") else None),
                status=_clean_enum(raw.get("status"), VALID_PROJECT_STATUS, "em_andamento"),
                category=(str(raw.get("category") or "Software").strip()[:60] or "Software"),
                stack=(str(raw["stack"]).strip()[:240] if raw.get("stack") else None),
                repo_url=(str(raw["repo_url"]).strip()[:300] if raw.get("repo_url") else None),
                live_url=(str(raw["live_url"]).strip()[:300] if raw.get("live_url") else None),
                is_pinned=bool(raw.get("is_pinned", False)),
                created_at=now,
                updated_at=now,
            )
            db.add(proj)
            db.flush()
            created_project = True

    existing_items = {i.title.strip().lower() for i in (proj.items or [])}
    existing_notes = {n.title.strip().lower() for n in (proj.notes or [])}
    existing_links = {(l.url or "").strip().lower() for l in (proj.links or [])}

    added_items = 0
    for it in raw.get("items") or []:
        if not isinstance(it, dict):
            continue
        title = str(it.get("title") or "").strip()
        if not title or title.lower() in existing_items:
            continue
        db.add(
            ProjectItem(
                project_id=proj.id,
                title=title[:200],
                item_type=_clean_enum(it.get("item_type"), VALID_ITEM_TYPES, "ideia"),
                priority=_clean_enum(it.get("priority"), VALID_PRIORITIES, "media"),
                status=_clean_enum(it.get("status"), VALID_ITEM_STATUS, "ideia"),
                area=(str(it["area"]).strip()[:60] if it.get("area") else None),
                due_date=_parse_optional_date(it.get("due_date")),
                details=(str(it["details"]).strip() if it.get("details") else None),
                created_at=now,
                updated_at=now,
            )
        )
        existing_items.add(title.lower())
        added_items += 1

    added_notes = 0
    for nt in raw.get("notes") or []:
        if not isinstance(nt, dict):
            continue
        title = str(nt.get("title") or "").strip()
        if not title or title.lower() in existing_notes:
            continue
        db.add(
            ProjectNote(
                project_id=proj.id,
                title=title[:180],
                note_type=_clean_enum(nt.get("note_type"), VALID_NOTE_TYPES, "anotacao"),
                content=str(nt.get("content") or ""),
                created_at=now,
                updated_at=now,
            )
        )
        existing_notes.add(title.lower())
        added_notes += 1

    added_links = 0
    for lk in raw.get("links") or []:
        if not isinstance(lk, dict):
            continue
        title = str(lk.get("title") or "").strip()
        url = str(lk.get("url") or "").strip()
        if not title or not url or url.lower() in existing_links:
            continue
        db.add(
            ProjectLink(
                project_id=proj.id,
                title=title[:160],
                category=(str(lk.get("category") or "Referência").strip()[:40] or "Referência"),
                url=url[:500],
                notes=(str(lk["notes"]).strip()[:300] if lk.get("notes") else None),
                created_at=now,
            )
        )
        existing_links.add(url.lower())
        added_links += 1

    proj.updated_at = now
    db.commit()

    return {
        "ok": True,
        "project_id": proj.id,
        "project_name": proj.name,
        "created_project": created_project,
        "added_items": added_items,
        "added_notes": added_notes,
        "added_links": added_links,
    }


@router.get("/{project_id}/export")
def export_project(
    project_id: int,
    fmt: Literal["json", "md"] = Query(default="json"),
    db: Session = Depends(get_db),
):
    _ensure_projects_schema(db)
    proj = _project_query(db).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")

    slug = _slugify(proj.name)

    if fmt == "json":
        export_data = {
            "name": proj.name,
            "description": proj.description,
            "status": proj.status,
            "category": proj.category,
            "stack": proj.stack,
            "repo_url": proj.repo_url,
            "live_url": proj.live_url,
            "is_pinned": proj.is_pinned,
            "exported_at": datetime.now().isoformat(timespec="seconds"),
            "items": [
                {
                    "title": i.title,
                    "item_type": i.item_type,
                    "priority": i.priority,
                    "status": i.status,
                    "area": i.area,
                    "due_date": i.due_date.isoformat() if i.due_date else None,
                    "details": i.details,
                }
                for i in proj.items
            ],
            "notes": [
                {
                    "title": n.title,
                    "note_type": n.note_type,
                    "content": n.content,
                }
                for n in proj.notes
            ],
            "links": [
                {
                    "title": l.title,
                    "category": l.category,
                    "url": l.url,
                    "notes": l.notes,
                }
                for l in proj.links
            ],
        }
        body = json.dumps(export_data, ensure_ascii=False, indent=2)
        return Response(
            content=body,
            media_type="application/json; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="projeto_{slug}.json"'},
        )

    # Exportação em Markdown legível
    lines = [
        f"# {proj.name}",
        "",
        f"- **Status:** {proj.status}",
        f"- **Categoria:** {proj.category}",
    ]
    if proj.stack:
        lines.append(f"- **Stack:** {proj.stack}")
    if proj.repo_url:
        lines.append(f"- **Repositório:** {proj.repo_url}")
    if proj.live_url:
        lines.append(f"- **Link Online:** {proj.live_url}")
    if proj.description:
        lines.extend(["", proj.description])

    lines.extend(["", "## Ideias & Backlog", ""])
    if proj.items:
        for i in proj.items:
            chk = "x" if i.status == "feito" else " "
            meta = f"[{i.item_type} | prioridade: {i.priority} | status: {i.status}"
            if i.area:
                meta += f" | área: {i.area}"
            if i.due_date:
                meta += f" | prazo: {i.due_date.isoformat()}"
            meta += "]"
            lines.append(f"- [{chk}] **{i.title}** {meta}")
            if i.details:
                lines.append(f"  - {i.details}")
    else:
        lines.append("_Nenhum item registrado._")

    lines.extend(["", "## Notas & Decisões", ""])
    if proj.notes:
        for n in proj.notes:
            lines.extend([f"### {n.title} ({n.note_type})", "", n.content or "_Sem conteúdo._", ""])
    else:
        lines.append("_Nenhuma nota registrada._")

    lines.extend(["", "## Links & Referências", ""])
    if proj.links:
        for l in proj.links:
            extra = f" — {l.notes}" if l.notes else ""
            lines.append(f"- [{l.title}]({l.url}) `({l.category})`{extra}")
    else:
        lines.append("_Nenhum link registrado._")

    return Response(
        content="\n".join(lines),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="projeto_{slug}.md"'},
    )