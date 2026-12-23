from unittest.mock import Mock

from fastapi.testclient import TestClient
from github import GithubException

from backend.agent import keywords, reviewer, scorer
from backend.db import store
from backend.main import app
from backend.routers import review

client = TestClient(app)
REPO = {
    "name": "python-api",
    "url": "https://github.com/example/python-api",
    "readme": "python fastapi",
    "structure": ["main.py"],
    "commits": [],
}


def test_review_is_saved_and_can_be_reloaded(monkeypatch):
    monkeypatch.setattr(review, "fetch_profile", Mock(return_value=[REPO]))
    monkeypatch.setattr(keywords, "ask_llm", Mock(return_value="python, fastapi"))
    monkeypatch.setattr(scorer, "ask_llm", Mock(return_value='{"commit_history": 7, "structure": 8, "readme": 9}'))
    monkeypatch.setattr(reviewer, "ask_llm", Mock(return_value="Clean FastAPI project."))
    monkeypatch.setattr(reviewer, "get_file", Mock(return_value="print('hi')"))

    created = client.post("/review", json={"username": "example", "job_input": "Python backend"})
    assert created.status_code == 200

    history = client.get("/reviews")
    assert history.status_code == 200
    items = history.json()
    assert len(items) == 1
    assert items[0]["username"] == "example"
    assert items[0]["job_input"] == "Python backend"
    assert items[0]["review_count"] == 1

    reloaded = client.get(f"/reviews/{items[0]['id']}")
    assert reloaded.status_code == 200
    assert reloaded.json() == created.json()


def test_empty_profile_is_not_saved(monkeypatch):
    monkeypatch.setattr(review, "fetch_profile", Mock(return_value=[]))
    assert client.post("/review", json={"username": "nobody", "job_input": "Python"}).status_code == 200
    assert store.list_reviews() == []


def test_missing_saved_review_returns_404():
    response = client.get("/reviews/999")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_github_401_gives_clear_503(monkeypatch):
    monkeypatch.setattr(review, "fetch_profile", Mock(side_effect=GithubException(401, {"message": "secret"})))
    response = client.post("/review", json={"username": "example", "job_input": "Python"})
    assert response.status_code == 503
    assert "GITHUB_TOKEN" in response.json()["detail"]
    assert "secret" not in response.text
