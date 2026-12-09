from datetime import date, datetime
from sqlalchemy import inspect, text

from app.database import get_db
from app.models import GeneralNote


PENDENCIAS = [
    {
        "title": "Montar a 1ª estante",
        "category": "Casa & Rotina",
        "tags": "casa, hoje",
        "content": "Montar a primeira estante hoje (09/12).",
        "color": "sage",
        "is_pinned": True,
        "is_pending": True,
        "due_date": date(2026, 12, 9),
    },
    {
        "title": "Comprar maconha",
        "category": "Pessoal",
        "tags": "pessoal",
        "content": "Hoje? Não sei ainda.",
        "color": "sage",
        "is_pinned": False,
        "is_pending": True,
        "due_date": date(2026, 12, 9),
    },
    {
        "title": "Comprar presente do Bernardo",
        "category": "Compras",
        "tags": "aniversario, presentes, urgente",
        "content": "Aniversário dele é neste sábado (12/12).",
        "color": "coral",
        "is_pinned": True,
        "is_pending": True,
        "due_date": date(2026, 12, 11),
    },
    {
        "title": "Entrar em contato com a KaBuM!",
        "category": "Pendências",
        "tags": "urgente, compras",
        "content": "Ainda não enviaram o novo código de envio. Resolver meio logo.",
        "color": "amber",
        "is_pinned": True,
        "is_pending": True,
        "due_date": date(2026, 12, 11),
    },
    {
        "title": "Montar a 2ª estante",
        "category": "Casa & Rotina",
        "tags": "casa, fim de semana",
        "content": "Montar a segunda estante no final de semana.",
        "color": "sage",
        "is_pinned": False,
        "is_pending": True,
        "due_date": date(2026, 12, 13),
    },
    {
        "title": "Ligar para a Decolar (arrumar novo voo)",
        "category": "Viagens",
        "tags": "voo, urgente",
        "content": "Ligar para a Decolar para tentar arrumar um novo voo — fazer no máximo até o final da próxima semana (18/12).",
        "color": "sky",
        "is_pinned": True,
        "is_pending": True,
        "due_date": date(2026, 12, 18),
    },
    {
        "title": "Comprar roupa pro Ano Novo",
        "category": "Compras",
        "tags": "ano novo, roupas",
        "content": "Procurar e comprar meio logo.",
        "color": "violet",
        "is_pinned": False,
        "is_pending": True,
        "due_date": date(2026, 12, 19),
    },
    {
        "title": "Comprar presente do Nicolas, Vanessa, Tamires e Vika",
        "category": "Compras",
        "tags": "natal, presentes",
        "content": "Presentes de Natal: Nicolas, Vanessa, Tamires e Vika (antes do Natal).",
        "color": "rose",
        "is_pinned": False,
        "is_pending": True,
        "due_date": date(2026, 12, 23),
    },
    {
        "title": "Americanas (gift card Yohana) + Wepink (Tamires)",
        "category": "Compras",
        "tags": "natal, presentes",
        "content": "Ir na Americanas comprar o gift card para a Yohana e passar na Wepink ver coisa pra Tamires (antes do Natal).",
        "color": "rose",
        "is_pinned": False,
        "is_pending": True,
        "due_date": date(2026, 12, 23),
    },
    {
        "title": "Provar as 3 calças que precisam de ajuste",
        "category": "Casa & Rotina",
        "tags": "roupas, costura",
        "content": "Provar as 3 calças para marcar onde precisa ajustar (ainda sem data definida).",
        "color": "neutral",
        "is_pinned": False,
        "is_pending": True,
        "due_date": None,
    },
    {
        "title": "Ver uma academia aqui por perto",
        "category": "Saúde",
        "tags": "academia",
        "content": "Pesquisar opções de academia perto de casa.",
        "color": "sky",
        "is_pinned": False,
        "is_pending": True,
        "due_date": None,
    },
]


def ensure_columns(db) -> None:
    GeneralNote.__table__.create(bind=db.bind, checkfirst=True)
    inspector = inspect(db.bind)
    cols = {c["name"] for c in inspector.get_columns("general_notes")}
    for col_name, col_type in [
        ("is_pending", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("is_done", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("due_date", "DATE"),
    ]:
        if col_name not in cols:
            db.execute(text(f"ALTER TABLE general_notes ADD COLUMN {col_name} {col_type}"))
            db.commit()


def run() -> None:
    gen = get_db()
    db = next(gen)
    try:
        ensure_columns(db)
        existing_titles = {t.lower() for (t,) in db.query(GeneralNote.title).all()}
        now = datetime.now()
        added = 0
        for item in PENDENCIAS:
            if item["title"].lower() not in existing_titles:
                db.add(
                    GeneralNote(
                        **item,
                        is_done=False,
                        created_at=now,
                        updated_at=now,
                    )
                )
                added += 1
        db.commit()
        print(f"Concluído! {added} pendência(s) adicionada(s).")
    finally:
        gen.close()


if __name__ == "__main__":
    run()