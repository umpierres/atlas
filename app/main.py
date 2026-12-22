import hashlib
import hmac
import os
from pathlib import Path
from urllib.parse import parse_qs

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

import app.models_nexus  # noqa: F401
import app.models_projects  # noqa: F401
import app.models_trips  # noqa: F401
from app.routers import finance, gym, habits, nexus, notes, people, projects, selfcare, studies, trips, vehicles, media

app = FastAPI(title="Atlas — Personal Life & Knowledge Manager", version="0.4.0")

STATIC_DIR = Path("static")
UPLOADS_DIR = Path("uploads")
IS_VERCEL = bool(os.getenv("VERCEL"))

if not IS_VERCEL:
    STATIC_DIR.mkdir(exist_ok=True)
    try:
        (UPLOADS_DIR / "skin").mkdir(parents=True, exist_ok=True)
    except OSError:
        pass

COOKIE_NAME = "atlas_session"


def _get_password() -> str:
    return os.getenv("ATLAS_PASSWORD", "").strip()


def _expected_token(password: str) -> str:
    return hashlib.sha256(f"atlas-auth-v1:{password}".encode("utf-8")).hexdigest()


def _is_authenticated(request: Request) -> bool:
    pwd = _get_password()
    if not pwd:
        return True
    token = request.cookies.get(COOKIE_NAME, "")
    return hmac.compare_digest(token, _expected_token(pwd))


def _login_page(error: str = "") -> str:
    err_html = f'<div class="err">{error}</div>' if error else ""
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Atlas — Acesso</title>
  <style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; }}
    body {{ min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0b0c10; color: #f1f5f9; padding: 16px; }}
    .card {{ width: 100%; max-width: 360px; background: #13151d; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 28px; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }}
    .brand {{ display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }}
    .mark {{ width: 38px; height: 38px; border-radius: 10px; background: linear-gradient(135deg, #7c3aed, #4f46e5); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 1.1rem; color: #fff; }}
    h1 {{ font-size: 1.15rem; font-weight: 600; }}
    p {{ font-size: 0.82rem; color: #94a3b8; margin-top: 2px; }}
    label {{ display: block; font-size: 0.8rem; color: #cbd5e1; margin-bottom: 6px; }}
    input {{ width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: #0d0f15; color: #fff; font-size: 0.95rem; outline: none; margin-bottom: 14px; }}
    input:focus {{ border-color: #7c3aed; }}
    button {{ width: 100%; padding: 10px; border-radius: 8px; border: none; background: #7c3aed; color: #fff; font-weight: 600; font-size: 0.92rem; cursor: pointer; }}
    button:hover {{ background: #6d28d9; }}
    .err {{ background: rgba(239,68,68,0.14); border: 1px solid rgba(239,68,68,0.4); color: #fca5a5; padding: 8px 10px; border-radius: 8px; font-size: 0.82rem; margin-bottom: 14px; }}
  </style>
</head>
<body>
  <form class="card" method="POST" action="/login">
    <div class="brand">
      <div class="mark">A</div>
      <div>
        <h1>Atlas</h1>
        <p>Personal OS · Acesso restrito</p>
      </div>
    </div>
    {err_html}
    <label for="password">Senha</label>
    <input type="password" id="password" name="password" placeholder="Digite sua senha..." autofocus required />
    <button type="submit">Entrar</button>
  </form>
</body>
</html>"""


@app.middleware("http")
async def auth_middleware(request: Request, call_next):
    path = request.url.path
    if path in {"/login", "/logout"} or not _get_password():
        return await call_next(request)

    if not _is_authenticated(request):
        if path.startswith("/api/"):
            return JSONResponse(status_code=401, content={"detail": "Não autorizado."})
        return RedirectResponse(url="/login", status_code=302)

    return await call_next(request)


@app.get("/login", include_in_schema=False)
def login_get(request: Request):
    if _is_authenticated(request):
        return RedirectResponse(url="/", status_code=302)
    return HTMLResponse(_login_page())


@app.post("/login", include_in_schema=False)
async def login_post(request: Request):
    pwd = _get_password()
    if not pwd:
        return RedirectResponse(url="/", status_code=302)

    raw = (await request.body()).decode("utf-8", errors="ignore")
    form = parse_qs(raw)
    submitted = (form.get("password") or [""])[0]

    if not hmac.compare_digest(submitted, pwd):
        return HTMLResponse(_login_page("Senha incorreta."), status_code=401)

    is_https = request.headers.get("x-forwarded-proto", request.url.scheme) == "https"
    resp = RedirectResponse(url="/", status_code=302)
    resp.set_cookie(
        key=COOKIE_NAME,
        value=_expected_token(pwd),
        max_age=60 * 60 * 24 * 30,
        httponly=True,
        secure=is_https,
        samesite="lax",
    )
    return resp


@app.get("/logout", include_in_schema=False)
def logout():
    resp = RedirectResponse(url="/login", status_code=302)
    resp.delete_cookie(COOKIE_NAME)
    return resp


@app.get("/nexus", include_in_schema=False)
def read_nexus():
    return FileResponse(STATIC_DIR / "nexus.html")


app.include_router(studies.router)
app.include_router(habits.router)
app.include_router(selfcare.router)
app.include_router(finance.router)
app.include_router(vehicles.router)
app.include_router(people.router)
app.include_router(gym.router)
app.include_router(notes.router)
app.include_router(nexus.router)
app.include_router(trips.router)
app.include_router(projects.router)
app.include_router(media.router)

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
if UPLOADS_DIR.exists():
    app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")


@app.get("/")
def serve_frontend():
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return {"status": "Atlas API rodando", "docs": "/docs"}
