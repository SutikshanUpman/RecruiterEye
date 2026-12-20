import re

from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_home_page_serves_review_ui():
    response = client.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    html = response.text
    assert "/static/styles.css" in html
    assert "/static/form.js" in html
    assert "Form preview" not in html
    assert "coming soon" not in html.lower()
    for element_id in (
        "review-form",
        "username",
        "job-input",
        "loading-panel",
        "error-panel",
        "empty-panel",
        "results-panel",
    ):
        assert f'id="{element_id}"' in html


def test_styles_are_white_and_have_no_blue():
    response = client.get("/static/styles.css")
    assert response.status_code == 200
    css = response.text
    assert "--bg: #ffffff;" in css
    for hex_code in re.findall(r"#([0-9a-fA-F]{6})\b", css):
        r, g, b = (int(hex_code[i : i + 2], 16) for i in (0, 2, 4))
        assert not (b > r and b > g), f"Unexpected bluish color #{hex_code}"


def test_form_script_posts_safely():
    response = client.get("/static/form.js")
    assert response.status_code == 200
    js = response.text
    assert 'fetch("/review"' in js
    for unsafe in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write"):
        assert unsafe not in js
