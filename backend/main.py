from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.routers.payments import router as payments_router
from backend.routers.review import router as review_router

WEB_DIR = Path(__file__).resolve().parent / "web"

# FastAPI app ka main entry point — yahan se saare routes connect hote hain.
app = FastAPI()
app.include_router(review_router)
app.include_router(payments_router)

# CSS/JS files /static pe serve hongi aur HTML pages clean URLs pe milenge.
app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")


@app.get("/", response_class=FileResponse, include_in_schema=False)
def home():
    return FileResponse(WEB_DIR / "index.html")


@app.get("/how-it-works", response_class=FileResponse, include_in_schema=False)
def how_it_works():
    return FileResponse(WEB_DIR / "how-it-works.html")


@app.get("/history", response_class=FileResponse, include_in_schema=False)
def history_page():
    return FileResponse(WEB_DIR / "history.html")


@app.get("/health")
def health():
    # Simple health check — iske liye GitHub ya Groq keys nahi chahiye.
    return {"status": "ok"}
