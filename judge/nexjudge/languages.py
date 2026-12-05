"""Compiler / runtime configuration for the seven supported languages.

Each language declares how to compile (optional) and run a single source file.
``{mem_mb}`` in a command is replaced with the problem's memory limit in MB.

Managed runtimes (Java, C#, JavaScript) reserve far more *virtual* memory than
they use, so for them RLIMIT_AS is not applied; their heap is capped through
runtime flags instead and peak RSS is measured after the run.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Language:
    id: str
    name: str
    source_file: str
    compile_cmd: list[str] | None
    run_cmd: list[str]
    limit_address_space: bool = True  # apply RLIMIT_AS (native + Python)
    max_processes: int = 64  # RLIMIT_NPROC per sandbox uid (threads count)
    extra_env: dict[str, str] = field(default_factory=dict)
    version_cmd: list[str] = field(default_factory=list)


LANGUAGES: dict[str, Language] = {
    "python": Language(
        id="python",
        name="Python 3",
        source_file="main.py",
        # Syntax check up front so syntax errors are reported as COMPILATION ERROR.
        compile_cmd=["python3", "-I", "-c", "import ast,sys; ast.parse(open('main.py','rb').read(), 'main.py')"],
        run_cmd=["python3", "-I", "-S", "-B", "main.py"],
        version_cmd=["python3", "--version"],
    ),
    "c": Language(
        id="c",
        name="C (GCC, C17)",
        source_file="main.c",
        compile_cmd=["gcc", "-std=c17", "-O2", "-pipe", "-o", "main", "main.c", "-lm"],
        run_cmd=["./main"],
        version_cmd=["gcc", "--version"],
    ),
    "cpp": Language(
        id="cpp",
        name="C++ (G++, C++17)",
        source_file="main.cpp",
        compile_cmd=["g++", "-std=c++17", "-O2", "-pipe", "-o", "main", "main.cpp"],
        run_cmd=["./main"],
        version_cmd=["g++", "--version"],
    ),
    "csharp": Language(
        id="csharp",
        name="C# (Mono)",
        source_file="Main.cs",
        compile_cmd=["mcs", "-optimize+", "-nologo", "-out:Main.exe", "Main.cs"],
        run_cmd=["mono", "Main.exe"],
        limit_address_space=False,
        max_processes=128,
        extra_env={"MONO_GC_PARAMS": "max-heap-size={mem_mb}m"},
        version_cmd=["mono", "--version"],
    ),
    "java": Language(
        id="java",
        name="Java (OpenJDK)",
        source_file="Main.java",
        compile_cmd=["javac", "-J-Xmx512m", "-encoding", "UTF-8", "Main.java"],
        run_cmd=["java", "-Xmx{mem_mb}m", "-Xss64m", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "-XX:-UsePerfData", "Main"],
        limit_address_space=False,
        max_processes=256,
        version_cmd=["java", "-version"],
    ),
    "javascript": Language(
        id="javascript",
        name="JavaScript (Node.js)",
        source_file="main.js",
        compile_cmd=["node", "--check", "main.js"],
        run_cmd=["node", "--max-old-space-size={mem_mb}", "--stack-size=65500", "main.js"],
        limit_address_space=False,
        max_processes=128,
        version_cmd=["node", "--version"],
    ),
    "rust": Language(
        id="rust",
        name="Rust",
        source_file="main.rs",
        compile_cmd=["rustc", "--edition", "2021", "-O", "-C", "debuginfo=0", "-o", "main", "main.rs"],
        run_cmd=["./main"],
        version_cmd=["rustc", "--version"],
    ),
}
