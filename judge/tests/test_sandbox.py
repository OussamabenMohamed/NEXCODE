"""Every language x every verdict, plus sandbox-escape attempts.

Requires the seven toolchains (installed in the judge Docker image).
"""

import os

import pytest

from nexjudge.sandbox import RUNNING_AS_ROOT, TestCase, Verdict, judge

TESTS = [TestCase("1 2\n", "3\n"), TestCase("40 2\n", "42\n"), TestCase("-5 5\n", "0\n")]

PROGRAMS = {
    "python": {
        "ok": "a, b = map(int, input().split())\nprint(a + b)\n",
        "wrong": "a, b = map(int, input().split())\nprint(a - b)\n",
        "compile": "def main(:\n    pass\n",
        "runtime": "a, b = map(int, input().split())\nprint(a // 0)\n",
        "tle": "while True:\n    pass\n",
        "mle": "x = []\nwhile True:\n    x.append(bytearray(10**7))\n",
    },
    "c": {
        "ok": '#include <stdio.h>\nint main(){long long a,b;scanf("%lld %lld",&a,&b);printf("%lld\\n",a+b);return 0;}\n',
        "wrong": '#include <stdio.h>\nint main(){long long a,b;scanf("%lld %lld",&a,&b);printf("%lld\\n",a*b);return 0;}\n',
        "compile": "int main(){ return 0 }\n",
        "runtime": "#include <stdio.h>\nint main(){int *p=0; *p=1; return 0;}\n",
        "tle": "int main(){volatile unsigned long x=0; for(;;) x++; }\n",
        "mle": '#include <stdlib.h>\n#include <string.h>\nint main(){for(;;){char*p=malloc(1<<24); if(!p) return 3; memset(p,1,1<<24);} }\n',
    },
    "cpp": {
        "ok": "#include <bits/stdc++.h>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<\"\\n\";}\n",
        "wrong": "#include <bits/stdc++.h>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b+1<<\"\\n\";}\n",
        "compile": "#include <bits/stdc++.h>\nint main(){ undeclared_thing(); }\n",
        "runtime": "#include <bits/stdc++.h>\nint main(){ std::vector<int> v; return v.at(5); }\n",
        "tle": "int main(){volatile unsigned long x=0; for(;;) x++; }\n",
        "mle": "#include <bits/stdc++.h>\nint main(){std::vector<std::vector<char>> v; for(;;) v.emplace_back(1<<24, 1);}\n",
    },
    "csharp": {
        "ok": "using System;class P{static void Main(){var p=Console.ReadLine().Split(' ');Console.WriteLine(long.Parse(p[0])+long.Parse(p[1]));}}\n",
        "wrong": "using System;class P{static void Main(){Console.WriteLine(7);}}\n",
        "compile": "using System;class P{static void Main(){ int x = \"s\"; }}\n",
        "runtime": "using System;class P{static void Main(){int z=0;Console.WriteLine(1/z);}}\n",
        "tle": "class P{static void Main(){long x=0; while(true){x++;}}}\n",
        "mle": "using System;using System.Collections.Generic;class P{static void Main(){var l=new List<byte[]>();while(true){var b=new byte[1<<24];for(int i=0;i<b.Length;i+=4096)b[i]=1;l.Add(b);}}}\n",
    },
    "java": {
        "ok": "import java.util.*;public class Main{public static void main(String[] a){Scanner s=new Scanner(System.in);long x=s.nextLong(),y=s.nextLong();System.out.println(x+y);}}\n",
        "wrong": "public class Main{public static void main(String[] a){System.out.println(\"nope\");}}\n",
        "compile": "public class Main{public static void main(String[] a){ int x = ; }}\n",
        "runtime": "public class Main{public static void main(String[] a){int[] v=new int[1]; System.out.println(v[3]);}}\n",
        "tle": "public class Main{public static void main(String[] a){long x=0; while(true){x++;}}}\n",
        "mle": "import java.util.*;public class Main{public static void main(String[] a){List<long[]> l=new ArrayList<>();while(true)l.add(new long[1<<22]);}}\n",
    },
    "javascript": {
        "ok": "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(BigInt);console.log((a+b).toString());\n",
        "wrong": "console.log('0');\n",
        "compile": "function ( {\n",
        "runtime": "null.boom();\n",
        "tle": "for(;;){}\n",
        "mle": "const a=[];for(;;){a.push(new Array(1e6).fill(1.5));}\n",
    },
    "rust": {
        "ok": "use std::io::*;fn main(){let mut s=String::new();stdin().read_to_string(&mut s).unwrap();let v:Vec<i64>=s.split_whitespace().map(|x|x.parse().unwrap()).collect();println!(\"{}\",v[0]+v[1]);}\n",
        "wrong": "fn main(){println!(\"1\");}\n",
        "compile": "fn main(){ let x: i32 = \"no\"; }\n",
        "runtime": "fn main(){ let v: Vec<i32> = vec![]; let i = std::env::args().count() + 4; println!(\"{}\", v[i]); }\n",
        "tle": "fn main(){ let mut x: u64 = 0; loop { x = x.wrapping_add(1); std::hint::black_box(x); } }\n",
        "mle": "fn main(){ let mut v: Vec<Vec<u8>> = Vec::new(); loop { v.push(vec![1u8; 1<<24]); } }\n",
    },
}

EXPECTED = {
    "ok": Verdict.ACCEPTED,
    "wrong": Verdict.WRONG_ANSWER,
    "compile": Verdict.COMPILATION_ERROR,
    "runtime": Verdict.RUNTIME_ERROR,
    "tle": Verdict.TIME_LIMIT_EXCEEDED,
    "mle": Verdict.MEMORY_LIMIT_EXCEEDED,
}

CASES = [(lang, kind) for lang in PROGRAMS for kind in EXPECTED]


@pytest.mark.parametrize("language, kind", CASES, ids=[f"{l}-{k}" for l, k in CASES])
def test_language_verdicts(language, kind):
    result = judge(
        language=language,
        source=PROGRAMS[language][kind],
        tests=TESTS,
        time_limit_ms=1000,
        memory_limit_kb=128 * 1024,
    )
    assert result["verdict"] == EXPECTED[kind], result
    if kind == "ok":
        assert result["passed_tests"] == 3 == result["total_tests"]
    if kind == "compile":
        assert result["compile_output"]
    if kind in ("wrong", "runtime", "tle", "mle"):
        assert result["failed_test"] == 1


def test_stops_at_first_failing_hidden_test():
    src = "a, b = map(int, input().split())\nprint(a + b if a != 40 else 0)\n"
    result = judge(language="python", source=src, tests=TESTS, time_limit_ms=1000, memory_limit_kb=65536)
    assert result["verdict"] == Verdict.WRONG_ANSWER
    assert (result["passed_tests"], result["failed_test"]) == (1, 2)


def test_trailing_whitespace_is_ignored():
    src = "a, b = map(int, input().split())\nprint(str(a + b) + '   ')\nprint()\n"
    result = judge(language="python", source=src, tests=TESTS, time_limit_ms=1000, memory_limit_kb=65536)
    assert result["verdict"] == Verdict.ACCEPTED


def test_runtime_error_message_never_leaks_hidden_input():
    secret = "TOP_SECRET_HIDDEN_INPUT_123"
    src = "x = input()\nraise ValueError('bad input: ' + x)\n"
    result = judge(language="python", source=src, tests=[TestCase(secret, "x")], time_limit_ms=1000, memory_limit_kb=65536)
    assert result["verdict"] == Verdict.RUNTIME_ERROR
    assert secret not in str(result)
    assert "ValueError" in result["message"]


def test_output_flood_is_cut_off():
    src = "import sys\nwhile True:\n    sys.stdout.write('A' * 65536)\n"
    result = judge(language="python", source=src, tests=TESTS[:1], time_limit_ms=2000, memory_limit_kb=65536)
    assert result["verdict"] in (Verdict.RUNTIME_ERROR, Verdict.TIME_LIMIT_EXCEEDED)


@pytest.mark.skipif(not RUNNING_AS_ROOT, reason="uid isolation needs the judge to run as root inside its container")
class TestIsolation:
    def test_fork_bomb_is_contained(self):
        src = "import os\nwhile True:\n    try:\n        os.fork()\n    except OSError:\n        pass\n"
        result = judge(language="python", source=src, tests=TESTS[:1], time_limit_ms=1000, memory_limit_kb=65536)
        assert result["verdict"] in (Verdict.TIME_LIMIT_EXCEEDED, Verdict.RUNTIME_ERROR, Verdict.WRONG_ANSWER)
        # The judge still works afterwards.
        again = judge(language="python", source=PROGRAMS["python"]["ok"], tests=TESTS, time_limit_ms=1000, memory_limit_kb=65536)
        assert again["verdict"] == Verdict.ACCEPTED

    def test_cannot_kill_the_judge(self):
        src = f"import os, signal\nos.kill({os.getpid()}, signal.SIGKILL)\n"
        result = judge(language="python", source=src, tests=TESTS[:1], time_limit_ms=1000, memory_limit_kb=65536)
        assert result["verdict"] == Verdict.RUNTIME_ERROR  # PermissionError, and we are still alive

    def test_cannot_read_root_only_files(self):
        src = "print(open('/etc/shadow').read())\n"
        result = judge(language="python", source=src, tests=TESTS[:1], time_limit_ms=1000, memory_limit_kb=65536)
        assert result["verdict"] == Verdict.RUNTIME_ERROR
        assert "PermissionError" in result["message"]

    def test_runs_as_unprivileged_uid(self):
        src = "import os\nprint(os.getuid())\n"
        result = judge(language="python", source=src, tests=[TestCase("", "0")], time_limit_ms=1000, memory_limit_kb=65536)
        assert result["verdict"] == Verdict.WRONG_ANSWER  # uid is not 0
