import re

import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_home_page_serves_review_ui():
    response = client.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    html = response.text
    for asset in ("/static/styles.css", "/static/common.js", "/static/form.js"):
        assert asset in html
    assert "Form preview" not in html
    assert "coming soon" not in html.lower()
    for element_id in (
        "review-form",
        "username",
        "job-input",
        "loading-panel",
        "pipeline-stepper",
        "error-panel",
        "empty-panel",
        "results-panel",
    ):
        assert f'id="{element_id}"' in html


@pytest.mark.parametrize("path,script,marker", [
    ("/how-it-works", "/static/how.js", 'id="runs-slider"'),
    ("/history", "/static/history.js", 'id="history-search"'),
])
def test_secondary_pages_serve_html(path, script, marker):
    response = client.get(path)
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "/static/styles.css" in response.text
    assert "/static/common.js" in response.text
    assert script in response.text
    assert marker in response.text


def test_styles_are_white_and_have_no_blue():
    response = client.get("/static/styles.css")
    assert response.status_code == 200
    css = response.text
    assert "--bg: #ffffff;" in css
    assert ".grain-overlay" in css
    for hex_code in re.findall(r"#([0-9a-fA-F]{6})\b", css):
        r, g, b = (int(hex_code[i : i + 2], 16) for i in (0, 2, 4))
        assert not (b > r and b > g), f"Unexpected bluish color #{hex_code}"


@pytest.mark.parametrize("script_path", [
    "/static/common.js",
    "/static/form.js",
    "/static/how.js",
    "/static/history.js",
    "/static/game.js",
])
def test_scripts_avoid_unsafe_dom_apis(script_path):
    response = client.get(script_path)
    assert response.status_code == 200
    js = response.text
    for unsafe in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write"):
        assert unsafe not in js


def test_form_script_posts_to_review():
    response = client.get("/static/form.js")
    assert response.status_code == 200
    assert 'fetch("/review"' in response.text
