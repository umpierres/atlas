import os
import ssl
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

env_path = Path(__file__).resolve().parent.parent / ".env"
if env_path.exists():
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, val = line.split("=", 1)
            os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))

RAW_DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./atlas.db").strip()
IS_VERCEL = bool(os.getenv("VERCEL"))


def _build_engine():
    url = RAW_DATABASE_URL
    if url.startswith("sqlite"):
        return create_engine(
            url,
            connect_args={"check_same_thread": False},
            pool_pre_ping=True,
        )

    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]

    parts = urlsplit(url)
    filtered_qs = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if k.lower() not in {"pgbouncer", "connection_limit", "pool_timeout"}
    ]
    clean_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(filtered_qs), parts.fragment)
    )

    driver = None
    for mod_name, drv_name in (("psycopg", "psycopg"), ("pg8000", "pg8000"), ("psycopg2", "psycopg2")):
        try:
            __import__(mod_name)
            driver = drv_name
            break
        except ImportError:
            continue

    if driver and clean_url.startswith("postgresql://"):
        clean_url = f"postgresql+{driver}://" + clean_url[len("postgresql://") :]

    if driver == "pg8000":
        ssl_ctx = ssl.create_default_context()
        ssl_ctx.check_hostname = False
        ssl_ctx.verify_mode = ssl.CERT_NONE
        connect_args = {"ssl_context": ssl_ctx}
    elif driver == "psycopg":
        connect_args = {"sslmode": "require", "prepare_threshold": None}
    else:
        connect_args = {"sslmode": "require"}

    if IS_VERCEL:
        return create_engine(clean_url, connect_args=connect_args, poolclass=NullPool)
    return create_engine(
        clean_url,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_timeout=30,
    )


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
