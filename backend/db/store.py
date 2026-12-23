from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

# Local SQLite database file (ignored by Git via *.db).
DB_PATH = Path(__file__).resolve().parent.parent / "data" / "recruitereye.db"


def _connect() -> sqlite3.Connection:
    """Opens the SQLite DB and creates the reviews table if it is missing."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # lets us read columns by name, e.g. row["username"]
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL,
            job_input TEXT NOT NULL,
            result_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    return conn


def save_review(username: str, job_input: str, result: dict) -> int:
    """Saves one completed review and returns its new row id."""
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    conn = _connect()
    try:
        cursor = conn.execute(
            "INSERT INTO reviews (username, job_input, result_json, created_at) VALUES (?, ?, ?, ?)",
            (username, job_input, json.dumps(result), now),
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def list_reviews(limit: int = 10) -> list[dict]:
    """Returns short summaries of the newest saved reviews."""
    conn = _connect()
    try:
        # ORDER BY id DESC shows the newest reviews first.
        rows = conn.execute(
            "SELECT id, username, job_input, result_json, created_at FROM reviews ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    finally:
        conn.close()

    return [
        {
            "id": row["id"],
            "username": row["username"],
            "job_input": row["job_input"],
            "created_at": row["created_at"],
            "review_count": len(json.loads(row["result_json"]).get("reviews", [])),
        }
        for row in rows
    ]


def get_review(review_id: int) -> dict | None:
    """Returns one saved review result dict, or None if not found."""
    conn = _connect()
    try:
        row = conn.execute(
            "SELECT result_json FROM reviews WHERE id = ?",
            (review_id,),
        ).fetchone()
    finally:
        conn.close()

    return json.loads(row["result_json"]) if row else None
