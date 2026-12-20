from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.routers.review import router as review_router

WEB_DIR = Path(__file__).resolve().parent / "web"

app = FastAPI()
app.include_router(review_router)

# Serve CSS and JS from /static while "/" returns the single-page UI.
app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")


@app.get("/", response_class=FileResponse, include_in_schema=False)
def home():
    return FileResponse(WEB_DIR / "index.html")


@app.get("/health")
def health():
    # Simple liveness check; does not require GitHub or Groq credentials.
    return {"status": "ok"}
