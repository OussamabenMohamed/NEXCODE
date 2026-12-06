"""NEXJUDGE: isolated HTTP judge service used by the NEXCODE backend.

Only the backend should be able to reach this service (internal Docker network),
and every request must carry the shared ``JUDGE_AUTH_TOKEN``.
"""

from __future__ import annotations

import hmac
import os
import subprocess
from functools import lru_cache

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field

from nexjudge.languages import LANGUAGES
from nexjudge.sandbox import TestCase, judge

MAX_SOURCE_BYTES = 64 * 1024


class TestIn(BaseModel):
    input: str = Field(default="", max_length=2_000_000)
    expected_output: str = Field(max_length=2_000_000)


class RunRequest(BaseModel):
    language: str
    source: str = Field(min_length=1, max_length=MAX_SOURCE_BYTES)
    tests: list[TestIn] = Field(min_length=1, max_length=100)
    time_limit_ms: int = Field(default=2000, ge=100, le=10_000)
    memory_limit_kb: int = Field(default=262_144, ge=16_384, le=1_048_576)


class RunResponse(BaseModel):
    verdict: str
    passed_tests: int
    total_tests: int
    time_ms: int
    memory_kb: int
    failed_test: int | None = None
    message: str = ""
    compile_output: str = ""


def require_token(authorization: str = Header(default="")) -> None:
    expected = os.environ.get("JUDGE_AUTH_TOKEN", "")
    supplied = authorization.removeprefix("Bearer ").strip()
    if not expected or not hmac.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid judge token.")


@lru_cache(maxsize=1)
def language_versions() -> dict[str, str]:
    versions = {}
    for lang in LANGUAGES.values():
        try:
            out = subprocess.run(lang.version_cmd, capture_output=True, text=True, timeout=10)
            text = (out.stdout or out.stderr).strip().splitlines()
            versions[lang.id] = text[0] if text else "unknown"
        except (OSError, subprocess.TimeoutExpired):
            versions[lang.id] = "unavailable"
    return versions


app = FastAPI(title="NEXJUDGE", version="1.0.0", docs_url=None, redoc_url=None)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/languages", dependencies=[Depends(require_token)])
def languages():
    versions = language_versions()
    return [{"id": l.id, "name": l.name, "version": versions.get(l.id, "unknown")} for l in LANGUAGES.values()]


@app.post("/run", response_model=RunResponse, dependencies=[Depends(require_token)])
def run(req: RunRequest):
    if req.language not in LANGUAGES:
        raise HTTPException(status_code=422, detail=f"Unsupported language '{req.language}'.")
    if len(req.source.encode("utf-8")) > MAX_SOURCE_BYTES:
        raise HTTPException(status_code=413, detail="Source code too large.")
    return judge(
        language=req.language,
        source=req.source,
        tests=[TestCase(t.input, t.expected_output) for t in req.tests],
        time_limit_ms=req.time_limit_ms,
        memory_limit_kb=req.memory_limit_kb,
        work_root=os.environ.get("JUDGE_WORK_ROOT") or None,
    )
