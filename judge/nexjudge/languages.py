"""Compiler / runtime configuration for the seven supported languages.

Each language declares how to compile (optional) and run a single source file.
``{mem_mb}`` in a command is replaced with the problem's memory limit in MB.

Managed runtimes (Java, C#, JavaScript) reserve far more *virtual* memory than
they use, so for them RLIMIT_AS is not applied; their heap is capped through
runtime flags instead and peak RSS is measured after the run.
"""

from __future__ import annotations

import glob
import os
import shutil
from dataclasses import dataclass, field


def _find_dotnet_csharp() -> tuple[list[str], list[str], dict[str, str], list[str]] | None:
    """Detect .NET SDK + Roslyn csc.dll when Mono (mcs/mono) is not installed."""
    dotnet = shutil.which("dotnet") or os.path.expanduser("~/.dotnet/dotnet")
    if not os.path.isfile(dotnet):
        return None
    # /usr/bin/dotnet is often a symlink; DOTNET_ROOT covers split installs.
    dotnet = os.path.realpath(dotnet)
    dotnet_root = os.environ.get("DOTNET_ROOT") or os.path.dirname(dotnet)
    csc_matches = sorted(glob.glob(os.path.join(dotnet_root, "sdk", "*", "Roslyn", "bincore", "csc.dll")))
    rt_matches = sorted(glob.glob(os.path.join(dotnet_root, "shared", "Microsoft.NETCore.App", "*")))
    if not csc_matches or not rt_matches:
        return None
    csc_dll = csc_matches[-1]
    rt_dir = rt_matches[-1]
    refs = [
        f"-r:{os.path.join(rt_dir, fn)}"
        for fn in sorted(os.listdir(rt_dir))
        if fn.endswith(".dll") and (fn.startswith("System.") or fn in ("mscorlib.dll", "netstandard.dll"))
    ]
    compile_cmd = [dotnet, csc_dll, "-nologo", "-optimize+", "-out:Main.dll", *refs, "Main.cs"]
    run_cmd = [dotnet, "Main.dll"]
    extra_env = {
        "DOTNET_GCHeapHardLimit": "{mem_hex}",
        "DOTNET_CLI_TELEMETRY_OPTOUT": "1",
        "DOTNET_NOLOGO": "1",
        # Main.runtimeconfig.json targets .NET 8; let a newer runtime satisfy it.
        "DOTNET_ROLL_FORWARD": "LatestMajor",
        # The sandbox caps RLIMIT_FSIZE; .NET's W^X double mapping creates a
        # huge sparse memfd that trips SIGXFSZ during compilation.
        "DOTNET_EnableWriteXorExecute": "0",
    }
    return compile_cmd, run_cmd, extra_env, [dotnet, "--version"]


def _csharp_config() -> tuple[str, list[str], list[str], dict[str, str], list[str]]:
    if shutil.which("mcs") and shutil.which("mono"):
        return (
            "C# (Mono)",
            ["mcs", "-optimize+", "-nologo", "-out:Main.exe", "Main.cs"],
            ["mono", "Main.exe"],
            {"MONO_GC_PARAMS": "max-heap-size={mem_mb}m"},
            ["mono", "--version"],
        )
    dotnet_cfg = _find_dotnet_csharp()
    if dotnet_cfg is not None:
        compile_cmd, run_cmd, extra_env, version_cmd = dotnet_cfg
        return ("C# (.NET)", compile_cmd, run_cmd, extra_env, version_cmd)
    return (
        "C# (Mono)",
        ["mcs", "-optimize+", "-nologo", "-out:Main.exe", "Main.cs"],
        ["mono", "Main.exe"],
        {"MONO_GC_PARAMS": "max-heap-size={mem_mb}m"},
        ["mono", "--version"],
    )


_CSHARP_NAME, _CSHARP_COMPILE, _CSHARP_RUN, _CSHARP_ENV, _CSHARP_VERSION = _csharp_config()


def _rust_env() -> dict[str, str]:
    """Give a rustup proxy its toolchain when the sandbox replaces HOME.

    Distributions install a real ``rustc`` (no extra env needed), while rustup
    proxies live in ``~/.cargo/bin`` and locate toolchains through
    ``RUSTUP_HOME``/``CARGO_HOME`` instead of ``HOME``.
    """
    rustc = shutil.which("rustc")
    if not rustc:
        return {}
    cargo_bin = os.path.dirname(os.path.abspath(rustc))
    cargo_home = os.path.dirname(cargo_bin)
    rustup_home = os.environ.get("RUSTUP_HOME") or os.path.join(os.path.dirname(cargo_home), ".rustup")
    if os.path.basename(cargo_bin) != "bin" or os.path.basename(cargo_home) != ".cargo" or not os.path.isdir(rustup_home):
        return {}
    return {"CARGO_HOME": cargo_home, "RUSTUP_HOME": rustup_home}


_RUST_ENV = _rust_env()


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
        name=_CSHARP_NAME,
        source_file="Main.cs",
        compile_cmd=_CSHARP_COMPILE,
        run_cmd=_CSHARP_RUN,
        limit_address_space=False,
        max_processes=128,
        extra_env=_CSHARP_ENV,
        version_cmd=_CSHARP_VERSION,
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
        extra_env=_RUST_ENV,
        version_cmd=["rustc", "--version"],
    ),
}
