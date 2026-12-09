from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.database import Base, engine
import app.models_nexus  # noqa: F401
import app.models_trips  # noqa: F401
from app.routers import finance, gym, habits, nexus, notes, people, selfcare, studies, trips, vehicles

app = FastAPI(title="Atlas — Personal Life & Knowledge Manager", version="0.4.0")

STATIC_DIR = Path("static")
STATIC_DIR.mkdir(exist_ok=True)

UPLOADS_DIR = Path("uploads")
(UPLOADS_DIR / "skin").mkdir(parents=True, exist_ok=True)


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

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")


@app.get("/")
def serve_frontend():
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return {"status": "Atlas API rodando", "docs": "/docs"}