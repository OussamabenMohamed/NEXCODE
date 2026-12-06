"""Language-agnostic code fingerprints for similarity review (MOSS-style winnowing).

Normalization removes what cheaters change cheaply: comments, whitespace,
identifier names, literal values. Structure (keywords, operators, punctuation,
token order) is kept. Similarity is the Jaccard index of winnowed k-gram hashes.

Short or textbook programs naturally look alike, so results are signals for a
human reviewer, never proof.
"""

from __future__ import annotations

import hashlib
import re

K = 5  # tokens per k-gram
WINDOW = 4  # winnowing window
MIN_TOKENS = 30  # below this, similarity is meaningless

KEYWORDS = frozenset(
    """
    if else elif for while do switch case default break continue return def class struct fn let mut const
    static void int long short char float double bool boolean true false null nullptr none None True False
    new delete public private protected using namespace import from include package var function in of
    try catch except finally throw throws raise lambda yield async await match impl pub use mod self this
    unsigned signed auto string String vector Vec println print printf scanf cin cout input range len
    """.split()
)

_COMMENT_RE = re.compile(r"//[^\n]*|/\*.*?\*/|#[^\n]*", re.S)
_STRING_RE = re.compile(r"\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'")
_TOKEN_RE = re.compile(r"[A-Za-z_]\w*|\d+(?:\.\d+)?|==|!=|<=|>=|&&|\|\||<<|>>|\+\+|--|->|::|[^\s\w]")


def tokenize(source: str) -> list[str]:
    text = _COMMENT_RE.sub(" ", source)
    text = _STRING_RE.sub(' "S" ', text)
    tokens: list[str] = []
    for tok in _TOKEN_RE.findall(text):
        if tok[0].isdigit():
            tokens.append("N")
        elif tok[0].isalpha() or tok[0] == "_":
            tokens.append(tok if tok in KEYWORDS else "V")
        else:
            tokens.append(tok)
    return tokens


def fingerprint(source: str) -> list[int]:
    tokens = tokenize(source)
    if len(tokens) < MIN_TOKENS:
        return []
    hashes = [
        int.from_bytes(hashlib.blake2b(" ".join(tokens[i : i + K]).encode(), digest_size=6).digest(), "big")
        for i in range(len(tokens) - K + 1)
    ]
    picked: set[int] = set()
    for i in range(max(1, len(hashes) - WINDOW + 1)):
        picked.add(min(hashes[i : i + WINDOW]))
    return sorted(picked)


def similarity(fp_a: list[int], fp_b: list[int]) -> float:
    if not fp_a or not fp_b:
        return 0.0
    a, b = set(fp_a), set(fp_b)
    return len(a & b) / len(a | b)
