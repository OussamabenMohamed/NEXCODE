"""HTTP surface of the judge: token auth and request validation."""

import pytest
from fastapi.testclient import TestClient

from nexjudge.main import app

TOKEN = "judge-test-token-0123456789abcdef"
OK = "a, b = map(int, input().split())\nprint(a + b)\n"


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("JUDGE_AUTH_TOKEN", TOKEN)
    return TestClient(app)


def body(**kw):
    data = {"language": "python", "source": OK, "tests": [{"input": "1 2", "expected_output": "3"}]}
    data.update(kw)
    return data


def test_health_is_public(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_run_requires_the_shared_token(client):
    assert client.post("/run", json=body()).status_code == 401
    assert client.post("/run", json=body(), headers={"Authorization": "Bearer wrong"}).status_code == 401


def test_judge_refuses_everything_when_no_token_is_configured(monkeypatch):
    monkeypatch.delenv("JUDGE_AUTH_TOKEN", raising=False)
    assert TestClient(app).post("/run", json=body(), headers={"Authorization": "Bearer "}).status_code == 401


def test_run_accepts_valid_request(client):
    resp = client.post("/run", json=body(), headers={"Authorization": f"Bearer {TOKEN}"})
    assert resp.status_code == 200
    assert resp.json()["verdict"] == "ACCEPTED"


def test_rejects_unknown_language_and_oversized_source(client):
    h = {"Authorization": f"Bearer {TOKEN}"}
    assert client.post("/run", json=body(language="brainfuck"), headers=h).status_code == 422
    assert client.post("/run", json=body(source="x" * 70_000), headers=h).status_code == 422


def test_languages_lists_all_seven(client):
    langs = client.get("/languages", headers={"Authorization": f"Bearer {TOKEN}"}).json()
    assert {l["id"] for l in langs} == {"python", "c", "cpp", "csharp", "java", "javascript", "rust"}
