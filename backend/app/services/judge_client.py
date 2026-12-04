"""Clients for the isolated judge. The backend NEVER executes participant code itself.

JUDGE_PROVIDER=nexjudge (default): NEXCODE's own sandbox service in judge/.
JUDGE_PROVIDER=judge0: Judge0 Community Edition (self-hosted).
"""

from __future__ import annotations

import base64
from dataclasses import dataclass
from typing import Optional, Protocol

import httpx

from app.core.config import Settings, get_settings


@dataclass(frozen=True)
class JudgeTest:
    input: str
    expected_output: str


@dataclass(frozen=True)
class JudgeResult:
    verdict: str  # one of the SubmissionStatus final values (except SYSTEM ERROR)
    passed_tests: int
    total_tests: int
    time_ms: int = 0
    memory_kb: int = 0
    message: str = ""
    compile_output: str = ""


class JudgeUnavailable(Exception):
    """The judge could not be reached or returned an unusable response."""


class JudgeClient(Protocol):
    def run(
        self, *, language: str, source: str, tests: list[JudgeTest], time_limit_ms: int, memory_limit_kb: int
    ) -> JudgeResult: ...


class NexJudgeClient:
    def __init__(self, base_url: str, token: str, timeout_seconds: float, transport: Optional[httpx.BaseTransport] = None):
        self._client = httpx.Client(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout_seconds,
            transport=transport,
        )

    def run(self, *, language, source, tests, time_limit_ms, memory_limit_kb) -> JudgeResult:
        try:
            resp = self._client.post(
                "/run",
                json={
                    "language": language,
                    "source": source,
                    "tests": [{"input": t.input, "expected_output": t.expected_output} for t in tests],
                    "time_limit_ms": time_limit_ms,
                    "memory_limit_kb": memory_limit_kb,
                },
            )
        except httpx.HTTPError as exc:
            raise JudgeUnavailable(f"judge request failed: {type(exc).__name__}") from exc
        if resp.status_code != 200:
            raise JudgeUnavailable(f"judge returned HTTP {resp.status_code}")
        data = resp.json()
        return JudgeResult(
            verdict=data["verdict"],
            passed_tests=int(data["passed_tests"]),
            total_tests=int(data["total_tests"]),
            time_ms=int(data.get("time_ms") or 0),
            memory_kb=int(data.get("memory_kb") or 0),
            message=data.get("message", ""),
            compile_output=data.get("compile_output", ""),
        )


class Judge0Client:
    """Judge0 CE adapter: one synchronous submission per test, stops at the first failure."""

    LANGUAGE_IDS = {  # Judge0 CE 1.13 default language ids
        "python": 71, "c": 50, "cpp": 54, "csharp": 51, "java": 62, "javascript": 63, "rust": 73,
    }

    def __init__(self, base_url: str, token: str, timeout_seconds: float, transport: Optional[httpx.BaseTransport] = None):
        headers = {"X-Auth-Token": token} if token else {}
        self._client = httpx.Client(base_url=base_url.rstrip("/"), headers=headers, timeout=timeout_seconds, transport=transport)

    @staticmethod
    def _b64(text: str) -> str:
        return base64.b64encode(text.encode("utf-8")).decode("ascii")

    def run(self, *, language, source, tests, time_limit_ms, memory_limit_kb) -> JudgeResult:
        max_time = max_mem = 0
        for index, test in enumerate(tests, start=1):
            try:
                resp = self._client.post(
                    "/submissions",
                    params={"base64_encoded": "true", "wait": "true"},
                    json={
                        "language_id": self.LANGUAGE_IDS[language],
                        "source_code": self._b64(source),
                        "stdin": self._b64(test.input),
                        "expected_output": self._b64(test.expected_output),
                        "cpu_time_limit": time_limit_ms / 1000,
                        "memory_limit": memory_limit_kb,
                        "enable_network": False,
                    },
                )
            except httpx.HTTPError as exc:
                raise JudgeUnavailable(f"judge0 request failed: {type(exc).__name__}") from exc
            if resp.status_code not in (200, 201):
                raise JudgeUnavailable(f"judge0 returned HTTP {resp.status_code}")
            data = resp.json()
            status_id = int(data.get("status", {}).get("id", 13))
            max_time = max(max_time, int(float(data.get("time") or 0) * 1000))
            max_mem = max(max_mem, int(data.get("memory") or 0))
            if status_id == 3:
                continue
            if status_id == 6:
                out = base64.b64decode(data.get("compile_output") or "").decode("utf-8", errors="replace")
                return JudgeResult("COMPILATION ERROR", 0, len(tests), 0, 0, compile_output=out[:4000])
            verdict, message = {
                4: ("WRONG ANSWER", f"Wrong output on test {index}."),
                5: ("TIME LIMIT EXCEEDED", f"Exceeded {time_limit_ms} ms on test {index}."),
            }.get(status_id, ("RUNTIME ERROR", f"Test {index}: {data.get('status', {}).get('description', 'error')}."))
            if status_id in (13, 14):
                raise JudgeUnavailable(f"judge0 internal error ({status_id})")
            if verdict == "RUNTIME ERROR" and max_mem >= memory_limit_kb * 0.95:
                verdict, message = "MEMORY LIMIT EXCEEDED", f"Exceeded {memory_limit_kb // 1024} MB on test {index}."
            return JudgeResult(verdict, index - 1, len(tests), max_time, max_mem, message=message)
        return JudgeResult("ACCEPTED", len(tests), len(tests), max_time, max_mem)


_client: Optional[JudgeClient] = None


def get_judge_client() -> JudgeClient:
    """FastAPI dependency (overridable in tests) returning the configured judge client."""
    global _client
    if _client is None:
        cfg: Settings = get_settings()
        timeout = float(cfg.judge_timeout_seconds)
        if cfg.judge_provider == "judge0":
            _client = Judge0Client(cfg.judge_api_url, cfg.judge_auth_token, timeout)
        else:
            _client = NexJudgeClient(cfg.judge_api_url, cfg.judge_auth_token, timeout)
    return _client
