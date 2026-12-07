"""Process sandbox: compile and run untrusted code with hard resource limits.

Defence in depth (outermost first):

1. Docker container (see judge/Dockerfile + docker-compose): read-only root FS,
   tmpfs work dir, no capabilities except CHOWN/SETUID/SETGID/KILL,
   no-new-privileges, pids/memory/CPU caps, and an *internal* network that has
   no route to the internet or to MongoDB.
2. Every run executes as a dedicated, unprivileged uid taken from a pool, so one
   submission can never signal or read another one (or the judge server).
3. setrlimit: CPU seconds, address space (native code + Python), processes,
   output file size, no core dumps.
4. Own session / process group, killed as a whole on wall-clock timeout.
5. Minimal environment; no hidden test data ever appears in responses
   (stderr of hidden tests is reduced to an error *type*).
"""

from __future__ import annotations

import glob
import math
import os
import queue
import re
import resource
import shutil
import signal
import subprocess
import tempfile
import threading
import time
from dataclasses import dataclass
from typing import Optional

from nexjudge.languages import LANGUAGES, Language

MAX_OUTPUT_BYTES = 8 * 1024 * 1024  # stdout cap per test (bigger -> output limit exceeded)
MAX_STDERR_BYTES = 64 * 1024
COMPILE_CPU_SECONDS = 30
COMPILE_WALL_SECONDS = 45
COMPILE_OUTPUT_CHARS = 4000


def _build_safe_path() -> str:
    standard = ["/usr/local/sbin", "/usr/local/bin", "/usr/sbin", "/usr/bin", "/sbin", "/bin"]
    extra: list[str] = []
    user_home = os.path.expanduser("~")
    for known in [
        f"{user_home}/.cargo/bin",
        f"{user_home}/.jdk-21/bin",
        f"{user_home}/.dotnet",
    ]:
        if os.path.isdir(known) and known not in standard and known not in extra:
            extra.append(known)
    for nvm_bin in glob.glob(f"{user_home}/.nvm/versions/node/*/bin"):
        if os.path.isdir(nvm_bin) and nvm_bin not in standard and nvm_bin not in extra:
            extra.append(nvm_bin)
    for p in os.environ.get("PATH", "").split(os.pathsep):
        if p and p not in standard and p not in extra and os.path.isdir(p):
            extra.append(p)
    return os.pathsep.join(standard + extra)


SAFE_PATH = _build_safe_path()

MEMORY_MARKERS = (
    "MemoryError",
    "OutOfMemoryError",
    "OutOfMemoryException",
    "heap out of memory",
    "std::bad_alloc",
    "memory allocation of",
    "Cannot allocate memory",
)


class Verdict:
    ACCEPTED = "ACCEPTED"
    WRONG_ANSWER = "WRONG ANSWER"
    TIME_LIMIT_EXCEEDED = "TIME LIMIT EXCEEDED"
    MEMORY_LIMIT_EXCEEDED = "MEMORY LIMIT EXCEEDED"
    RUNTIME_ERROR = "RUNTIME ERROR"
    COMPILATION_ERROR = "COMPILATION ERROR"


@dataclass
class ExecResult:
    exit_code: Optional[int]
    term_signal: Optional[int]
    cpu_ms: int
    wall_ms: int
    max_rss_kb: int
    stdout: bytes
    stderr: bytes
    timed_out: bool
    output_truncated: bool


@dataclass
class TestCase:
    __test__ = False  # not a pytest test class

    input: str
    expected_output: str


# --------------------------------------------------------------------------- uid pool

class UidPool:
    """Hands out distinct unprivileged uids so concurrent runs are isolated from each other."""

    def __init__(self, first_uid: int, size: int):
        self._q: "queue.Queue[int]" = queue.Queue()
        for uid in range(first_uid, first_uid + size):
            self._q.put(uid)
        self.size = size

    def acquire(self, timeout: float = 120) -> int:
        return self._q.get(timeout=timeout)

    def release(self, uid: int) -> None:
        self._q.put(uid)


RUNNING_AS_ROOT = os.geteuid() == 0
UID_POOL = UidPool(int(os.environ.get("JUDGE_FIRST_UID", "20001")), int(os.environ.get("JUDGE_WORKERS", "4")))


# --------------------------------------------------------------------------- execution

def _make_preexec(uid: int, cpu_seconds: int, address_space: Optional[int], nproc: int, fsize: int):
    def _preexec() -> None:  # runs in the child between fork and exec
        os.setsid()
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds + 1))
        resource.setrlimit(resource.RLIMIT_FSIZE, (fsize, fsize))
        resource.setrlimit(resource.RLIMIT_NOFILE, (256, 256))
        if address_space is not None:
            resource.setrlimit(resource.RLIMIT_AS, (address_space, address_space))
        if RUNNING_AS_ROOT:
            resource.setrlimit(resource.RLIMIT_NPROC, (nproc, nproc))
            os.setgroups([])
            os.setgid(uid)
            os.setuid(uid)
        os.umask(0o077)

    return _preexec


def _drain(stream, cap: int, sink: list, truncated: list) -> None:
    total = 0
    while True:
        chunk = stream.read(65536)
        if not chunk:
            break
        if total < cap:
            sink.append(chunk[: cap - total])
        total += len(chunk)
        if total > cap:
            truncated.append(True)
    stream.close()


def execute(
    cmd: list[str],
    *,
    cwd: str,
    uid: int,
    stdin: bytes,
    cpu_seconds: int,
    wall_seconds: float,
    address_space: Optional[int],
    nproc: int,
    fsize: int = 64 * 1024 * 1024,
    env: Optional[dict[str, str]] = None,
    max_output: int = MAX_OUTPUT_BYTES,
) -> ExecResult:
    child_env = {"PATH": SAFE_PATH, "HOME": cwd, "TMPDIR": cwd, "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"}
    child_env.update(env or {})

    started = time.monotonic()
    proc = subprocess.Popen(
        cmd,
        cwd=cwd,
        env=child_env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        preexec_fn=_make_preexec(uid, cpu_seconds, address_space, nproc, fsize),
        close_fds=True,
    )

    out_chunks: list[bytes] = []
    err_chunks: list[bytes] = []
    out_trunc: list[bool] = []
    err_trunc: list[bool] = []
    readers = [
        threading.Thread(target=_drain, args=(proc.stdout, max_output, out_chunks, out_trunc), daemon=True),
        threading.Thread(target=_drain, args=(proc.stderr, MAX_STDERR_BYTES, err_chunks, err_trunc), daemon=True),
    ]
    for t in readers:
        t.start()

    def _feed() -> None:
        try:
            if stdin:
                proc.stdin.write(stdin)
        except (BrokenPipeError, OSError):
            pass
        finally:
            try:
                proc.stdin.close()
            except OSError:
                pass

    threading.Thread(target=_feed, daemon=True).start()

    timed_out = threading.Event()

    def _kill_group() -> None:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass

    def _on_timeout() -> None:
        timed_out.set()
        _kill_group()

    timer = threading.Timer(wall_seconds, _on_timeout)
    timer.start()
    _pid, status, usage = os.wait4(proc.pid, 0)
    timer.cancel()
    wall_ms = int((time.monotonic() - started) * 1000)
    proc.returncode = os.waitstatus_to_exitcode(status)
    _kill_group()  # leftover grandchildren must not outlive the run
    for t in readers:
        t.join(timeout=2)

    exit_code = os.WEXITSTATUS(status) if os.WIFEXITED(status) else None
    term_signal = os.WTERMSIG(status) if os.WIFSIGNALED(status) else None
    return ExecResult(
        exit_code=exit_code,
        term_signal=term_signal,
        cpu_ms=int((usage.ru_utime + usage.ru_stime) * 1000),
        wall_ms=wall_ms,
        max_rss_kb=int(usage.ru_maxrss),
        stdout=b"".join(out_chunks),
        stderr=b"".join(err_chunks),
        timed_out=timed_out.is_set(),
        output_truncated=bool(out_trunc),
    )


# --------------------------------------------------------------------------- comparison & reporting

def outputs_match(actual: bytes, expected: str) -> bool:
    """Token-insensitive to trailing whitespace on each line and trailing blank lines."""

    def norm(text: str) -> list[str]:
        lines = [line.rstrip() for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
        while lines and lines[-1] == "":
            lines.pop()
        return lines

    return norm(actual.decode("utf-8", errors="replace")) == norm(expected)


_ERROR_TYPE = re.compile(r"([A-Za-z_][\w.]*(?:Error|Exception|Overflow|panicked))")


def summarize_runtime_error(res: ExecResult) -> str:
    """Describe a crash WITHOUT echoing program output (which may contain hidden input)."""
    if res.term_signal:
        try:
            name = signal.Signals(res.term_signal).name
        except ValueError:
            name = f"signal {res.term_signal}"
        hint = {"SIGSEGV": " (invalid memory access or stack overflow)", "SIGFPE": " (e.g. division by zero)",
                "SIGABRT": " (aborted)", "SIGXFSZ": " (output file too large)"}.get(name, "")
        return f"Program killed by {name}{hint}."
    tail = res.stderr.decode("utf-8", errors="replace").strip().splitlines()[-3:]
    for line in reversed(tail):
        if "panicked" in line:
            return "Program panicked (Rust)."
        match = _ERROR_TYPE.search(line)
        if match:
            return f"{match.group(1).split('.')[-1]} (exit code {res.exit_code})."
    return f"Program exited with code {res.exit_code}."


def _sanitize_compiler_output(text: str, workdir: str) -> str:
    text = text.replace(workdir + "/", "").replace(workdir, ".")
    if len(text) > COMPILE_OUTPUT_CHARS:
        text = text[:COMPILE_OUTPUT_CHARS] + "\n… (output truncated)"
    return text


# --------------------------------------------------------------------------- judging

def judge(
    *,
    language: str,
    source: str,
    tests: list[TestCase],
    time_limit_ms: int,
    memory_limit_kb: int,
    work_root: Optional[str] = None,
) -> dict:
    lang: Language = LANGUAGES[language]
    uid = UID_POOL.acquire()
    if work_root:
        os.makedirs(work_root, exist_ok=True)
    workdir = tempfile.mkdtemp(prefix="run-", dir=work_root)
    try:
        os.chmod(workdir, 0o700)
        src_path = os.path.join(workdir, lang.source_file)
        with open(src_path, "w", encoding="utf-8") as fh:
            fh.write(source)
        if RUNNING_AS_ROOT:
            os.chown(workdir, uid, uid)
            os.chown(src_path, uid, uid)

        mem_mb = max(16, memory_limit_kb // 1024)
        if lang.id == "csharp" and not (shutil.which("mcs") and shutil.which("mono")):
            rc_path = os.path.join(workdir, "Main.runtimeconfig.json")
            with open(rc_path, "w", encoding="utf-8") as fh:
                fh.write('{"runtimeOptions":{"tfm":"net8.0","framework":{"name":"Microsoft.NETCore.App","version":"8.0.0"}}}')
            if RUNNING_AS_ROOT:
                os.chown(rc_path, uid, uid)

        env = {k: v.format(mem_mb=mem_mb, mem_hex=f"{memory_limit_kb * 1024:X}") for k, v in lang.extra_env.items()}

        if lang.compile_cmd:
            comp = execute(
                lang.compile_cmd, cwd=workdir, uid=uid, stdin=b"", cpu_seconds=COMPILE_CPU_SECONDS,
                wall_seconds=COMPILE_WALL_SECONDS, address_space=None, nproc=512, env=env,
                max_output=256 * 1024,
            )
            if comp.timed_out or comp.exit_code != 0:
                raw = (comp.stderr + b"\n" + comp.stdout).decode("utf-8", errors="replace").strip()
                return _result(Verdict.COMPILATION_ERROR, 0, len(tests), 0, 0,
                               compile_output=_sanitize_compiler_output(raw or "Compilation timed out.", workdir))

        run_cmd = [part.format(mem_mb=mem_mb) for part in lang.run_cmd]
        cpu_limit = max(1, math.ceil(time_limit_ms / 1000))
        address_space = (memory_limit_kb * 1024 + 64 * 1024 * 1024) if lang.limit_address_space else None
        max_time = max_mem = 0

        for index, test in enumerate(tests, start=1):
            res = execute(
                run_cmd, cwd=workdir, uid=uid, stdin=test.input.encode("utf-8"), cpu_seconds=cpu_limit,
                wall_seconds=time_limit_ms / 1000 * 3 + 1, address_space=address_space,
                nproc=lang.max_processes, env=env,
            )
            max_time = max(max_time, res.cpu_ms)
            max_mem = max(max_mem, res.max_rss_kb)
            stderr_text = res.stderr.decode("utf-8", errors="replace")
            crashed = res.exit_code != 0 or res.term_signal is not None

            if res.timed_out or res.cpu_ms > time_limit_ms or res.term_signal == signal.SIGXCPU:
                return _result(Verdict.TIME_LIMIT_EXCEEDED, index - 1, len(tests), max_time, max_mem, failed=index,
                               message=f"Exceeded {time_limit_ms} ms on test {index}.")
            if res.max_rss_kb > memory_limit_kb or (crashed and any(m in stderr_text for m in MEMORY_MARKERS)):
                return _result(Verdict.MEMORY_LIMIT_EXCEEDED, index - 1, len(tests), max_time, max_mem, failed=index,
                               message=f"Exceeded {memory_limit_kb // 1024} MB on test {index}.")
            if res.output_truncated or res.term_signal == signal.SIGXFSZ:
                return _result(Verdict.RUNTIME_ERROR, index - 1, len(tests), max_time, max_mem, failed=index,
                               message=f"Output limit exceeded on test {index}.")
            if crashed:
                return _result(Verdict.RUNTIME_ERROR, index - 1, len(tests), max_time, max_mem, failed=index,
                               message=f"Test {index}: {summarize_runtime_error(res)}")
            if not outputs_match(res.stdout, test.expected_output):
                return _result(Verdict.WRONG_ANSWER, index - 1, len(tests), max_time, max_mem, failed=index,
                               message=f"Wrong output on test {index}.")

        return _result(Verdict.ACCEPTED, len(tests), len(tests), max_time, max_mem)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
        UID_POOL.release(uid)


def _result(verdict, passed, total, time_ms, memory_kb, *, failed=None, message="", compile_output="") -> dict:
    return {
        "verdict": verdict,
        "passed_tests": passed,
        "total_tests": total,
        "time_ms": time_ms,
        "memory_kb": memory_kb,
        "failed_test": failed,
        "message": message,
        "compile_output": compile_output,
    }
