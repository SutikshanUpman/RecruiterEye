from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

# Local SQLite DB file ka path (Git mein ignore hai via *.db).
DB_PATH = Path(__file__).resolve().parent.parent / "data" / "recruitereye.db"


def _connect() -> sqlite3.Connection:
    """SQLite DB open karta hai aur table nahi hai to bana deta hai."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    # row_factory se column index ki jagah naam se padh sakte hain (e.g. row["username"]).
    conn.row_factory = sqlite3.Row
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
    """Ek completed review DB mein save karke naya row id return karta hai."""
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    conn = _connect()
    try:
        # Parameterized query (?) SQL injection se bachata hai.
        cursor = conn.execute(
            "INSERT INTO reviews (username, job_input, result_json, created_at) VALUES (?, ?, ?, ?)",
            (username, job_input, json.dumps(result), now),
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        # Python 3.10 mein sqlite3 ka `with` connection close nahi karta, isliye finally zaroori hai.
        conn.close()


def list_reviews(limit: int = 10) -> list[dict]:
    """Latest saved reviews ki short summary list return karta hai."""
    conn = _connect()
    try:
        # ORDER BY id DESC se sabse naya review upar aata hai.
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
    """Diye gaye id ka saved review JSON wapas deta hai, warna None."""
    conn = _connect()
    try:
        row = conn.execute(
            "SELECT result_json FROM reviews WHERE id = ?",
            (review_id,),
        ).fetchone()
    finally:
        conn.close()

    return json.loads(row["result_json"]) if row else None
