"""Ready-to-use classic algorithm problems for the staff problem library.

These are original statements written for NEXCODE's stdin/stdout judge. They
cover the same classic interview patterns as well-known online judge problems
(pair sums, sliding windows, intervals, grids, and so on) without copying any
third-party problem text. Every entry ships with sample tests and hidden tests
so it can be used in a competition immediately.
"""

from __future__ import annotations

from copy import deepcopy
from typing import Any, Optional

_LIBRARY: list[dict[str, Any]] = [
    {
        "id": "pair-sum-indices",
        "topic": "Arrays · Hash map",
        "summary": "Find the two positions whose values add up to a target.",
        "problem": {
            "title": "Pair Sum Indices",
            "difficulty": "EASY",
            "statement": (
                "You are given a list of n integers and a target value. Exactly one pair of "
                "different positions i and j (with i < j) has values that add up to the target. "
                "Print the two positions in increasing order using 0-based indexing."
            ),
            "input_format": (
                "Line 1: the integer n.\n"
                "Line 2: n integers separated by single spaces.\n"
                "Line 3: the integer target."
            ),
            "output_format": "Two integers i and j separated by a space (i < j).",
            "constraints": (
                "2 <= n <= 200000\n"
                "-10^9 <= each value, target <= 10^9\n"
                "Exactly one valid pair exists."
            ),
            "sample_tests": [
                {
                    "input": "4\n2 7 11 15\n9\n",
                    "expected_output": "0 1\n",
                    "explanation": "The values at positions 0 and 1 are 2 and 7; their sum is 9.",
                },
                {
                    "input": "3\n3 2 4\n6\n",
                    "expected_output": "1 2\n",
                    "explanation": "2 + 4 = 6, at positions 1 and 2.",
                },
            ],
            "hidden_tests": [
                {"input": "2\n3 3\n6\n", "expected_output": "0 1\n"},
                {"input": "5\n-3 4 3 90 1\n0\n", "expected_output": "0 2\n"},
                {"input": "6\n10 20 30 40 50 60\n110\n", "expected_output": "4 5\n"},
                {"input": "8\n1 5 9 12 17 21 30 44\n51\n", "expected_output": "5 6\n"},
            ],
        },
    },
    {
        "id": "palindrome-number",
        "topic": "Math · Digits",
        "summary": "Check whether an integer reads the same in both directions.",
        "problem": {
            "title": "Palindrome Number Check",
            "difficulty": "EASY",
            "statement": (
                "Read one integer and decide whether its decimal form is a palindrome, meaning "
                "it reads the same from left to right and from right to left. A negative number "
                "is never a palindrome because of the minus sign. Print true or false in lowercase."
            ),
            "input_format": "A single integer x.",
            "output_format": "Print true if x is a palindrome, otherwise print false.",
            "constraints": "-2^31 <= x <= 2^31 - 1",
            "sample_tests": [
                {
                    "input": "121\n",
                    "expected_output": "true\n",
                    "explanation": "121 reads the same in both directions.",
                },
                {
                    "input": "-121\n",
                    "expected_output": "false\n",
                    "explanation": "The minus sign breaks the symmetry.",
                },
                {
                    "input": "10\n",
                    "expected_output": "false\n",
                    "explanation": "The reverse of 10 is 01, which is not the same number.",
                },
            ],
            "hidden_tests": [
                {"input": "0\n", "expected_output": "true\n"},
                {"input": "12321\n", "expected_output": "true\n"},
                {"input": "1234567899\n", "expected_output": "false\n"},
                {"input": "2147447412\n", "expected_output": "true\n"},
                {"input": "1000000001\n", "expected_output": "true\n"},
            ],
        },
    },
    {
        "id": "balanced-brackets",
        "topic": "Strings · Stack",
        "summary": "Decide whether a string of brackets is correctly nested.",
        "problem": {
            "title": "Balanced Brackets",
            "difficulty": "EASY",
            "statement": (
                "You are given a string consisting only of the six bracket characters "
                "( ) [ ] { }. Decide whether the brackets are balanced: every closing bracket "
                "must match the most recent unclosed opening bracket of the same type, and no "
                "closing bracket may appear without an opener. Print YES or NO."
            ),
            "input_format": "One line containing the bracket string s.",
            "output_format": "Print YES if the string is balanced, otherwise print NO.",
            "constraints": "1 <= |s| <= 200000",
            "sample_tests": [
                {
                    "input": "()[]{}\n",
                    "expected_output": "YES\n",
                    "explanation": "Each pair is closed in the correct order.",
                },
                {
                    "input": "(]\n",
                    "expected_output": "NO\n",
                    "explanation": "The closing bracket has the wrong type.",
                },
                {
                    "input": "([{}])\n",
                    "expected_output": "YES\n",
                    "explanation": "The brackets nest properly.",
                },
            ],
            "hidden_tests": [
                {"input": "{[]}\n", "expected_output": "YES\n"},
                {"input": "([)]\n", "expected_output": "NO\n"},
                {"input": "(((\n", "expected_output": "NO\n"},
                {"input": "]\n", "expected_output": "NO\n"},
                {"input": "()(\n", "expected_output": "NO\n"},
                {"input": "{[()()]}\n", "expected_output": "YES\n"},
            ],
        },
    },
    {
        "id": "staircase-count",
        "topic": "Dynamic programming",
        "summary": "Count the ways to climb a staircase using steps of 1 or 2.",
        "problem": {
            "title": "Staircase Count",
            "difficulty": "EASY",
            "statement": (
                "A staircase has n steps and you start at the bottom. Each move you may climb "
                "either 1 step or 2 steps. Count the number of different sequences of moves that "
                "reach exactly the top step. Print that count."
            ),
            "input_format": "One integer n.",
            "output_format": "The number of distinct ways to reach step n.",
            "constraints": "1 <= n <= 45",
            "sample_tests": [
                {
                    "input": "2\n",
                    "expected_output": "2\n",
                    "explanation": "Two ways: 1+1 and 2.",
                },
                {
                    "input": "3\n",
                    "expected_output": "3\n",
                    "explanation": "Three ways: 1+1+1, 1+2, and 2+1.",
                },
            ],
            "hidden_tests": [
                {"input": "1\n", "expected_output": "1\n"},
                {"input": "5\n", "expected_output": "8\n"},
                {"input": "10\n", "expected_output": "89\n"},
                {"input": "45\n", "expected_output": "1836311903\n"},
            ],
        },
    },
    {
        "id": "sorted-array-search",
        "topic": "Binary search",
        "summary": "Locate a target in a strictly increasing array in logarithmic time.",
        "problem": {
            "title": "Sorted Array Search",
            "difficulty": "EASY",
            "statement": (
                "You are given an array of n integers sorted in strictly increasing order, and a "
                "target integer. Print the 0-based position of the target in the array, or -1 if "
                "the target does not appear. Your solution should run in O(log n) time."
            ),
            "input_format": (
                "Line 1: the integer n.\n"
                "Line 2: n integers in strictly increasing order.\n"
                "Line 3: the target integer."
            ),
            "output_format": "The 0-based position of the target, or -1 if it is absent.",
            "constraints": (
                "1 <= n <= 200000\n"
                "-10^9 <= each value, target <= 10^9\n"
                "The array is strictly increasing."
            ),
            "sample_tests": [
                {
                    "input": "5\n-4 -1 3 9 12\n9\n",
                    "expected_output": "3\n",
                    "explanation": "The value 9 is at position 3.",
                }
            ],
            "hidden_tests": [
                {"input": "1\n5\n5\n", "expected_output": "0\n"},
                {"input": "1\n5\n4\n", "expected_output": "-1\n"},
                {"input": "6\n1 2 3 4 5 6\n7\n", "expected_output": "-1\n"},
                {"input": "6\n1 2 3 4 5 6\n1\n", "expected_output": "0\n"},
                {"input": "7\n-10 -3 0 4 8 15 22\n15\n", "expected_output": "5\n"},
            ],
        },
    },
    {
        "id": "maximum-contiguous-sum",
        "topic": "Arrays · Dynamic programming",
        "summary": "Find the largest sum of a non-empty contiguous subarray.",
        "problem": {
            "title": "Maximum Contiguous Sum",
            "difficulty": "MEDIUM",
            "statement": (
                "Given a non-empty array of n integers (which may be negative), find the largest "
                "sum obtainable from a contiguous subarray. A subarray must contain at least one "
                "element."
            ),
            "input_format": (
                "Line 1: the integer n.\n"
                "Line 2: n integers separated by single spaces."
            ),
            "output_format": "The maximum sum of a contiguous subarray.",
            "constraints": "1 <= n <= 200000\n-10^9 <= each value <= 10^9",
            "sample_tests": [
                {
                    "input": "9\n-2 1 -3 4 -1 2 1 -5 4\n",
                    "expected_output": "6\n",
                    "explanation": "The subarray [4, -1, 2, 1] has the largest sum, 6.",
                }
            ],
            "hidden_tests": [
                {"input": "1\n-7\n", "expected_output": "-7\n"},
                {"input": "5\n-5 -2 -8 -1 -4\n", "expected_output": "-1\n"},
                {"input": "4\n1 2 3 4\n", "expected_output": "10\n"},
                {"input": "5\n1 -2 3 4 -1\n", "expected_output": "7\n"},
                {"input": "6\n-2 -3 -1 -4 -5 -6\n", "expected_output": "-1\n"},
            ],
        },
    },
    {
        "id": "longest-unique-substring",
        "topic": "Strings · Sliding window",
        "summary": "Measure the longest substring with no repeated character.",
        "problem": {
            "title": "Longest Unique Substring",
            "difficulty": "MEDIUM",
            "statement": (
                "Given a string s with no spaces, find the length of the longest contiguous "
                "substring that does not contain the same character twice."
            ),
            "input_format": "One line containing the string s.",
            "output_format": "The length of the longest substring with all distinct characters.",
            "constraints": "1 <= |s| <= 200000; s contains printable ASCII characters except spaces.",
            "sample_tests": [
                {
                    "input": "abcabcbb\n",
                    "expected_output": "3\n",
                    "explanation": "The longest substring is abc, with length 3.",
                },
                {
                    "input": "bbbbb\n",
                    "expected_output": "1\n",
                    "explanation": "Every substring repeats b, so the best length is 1.",
                },
                {
                    "input": "pwwkew\n",
                    "expected_output": "3\n",
                    "explanation": "The longest substring is wke, with length 3.",
                },
            ],
            "hidden_tests": [
                {"input": "abba\n", "expected_output": "2\n"},
                {"input": "abcdef\n", "expected_output": "6\n"},
                {"input": "a\n", "expected_output": "1\n"},
                {"input": "dvdf\n", "expected_output": "3\n"},
                {"input": "abcdeaf\n", "expected_output": "6\n"},
            ],
        },
    },
    {
        "id": "merge-overlapping-ranges",
        "topic": "Sorting · Intervals",
        "summary": "Merge ranges that overlap or touch and print them in order.",
        "problem": {
            "title": "Merge Overlapping Ranges",
            "difficulty": "MEDIUM",
            "statement": (
                "You are given n closed ranges [l, r] with l <= r. Merge every pair of ranges "
                "that overlap or touch, and print the resulting ranges sorted by their start. "
                "Two ranges [a, b] and [c, d] with a <= c merge when c <= b; the merged range "
                "is [a, max(b, d)]."
            ),
            "input_format": (
                "Line 1: the integer n.\n"
                "Next n lines: two integers l and r separated by a space."
            ),
            "output_format": (
                "One merged range per line as two integers l and r, sorted by l."
            ),
            "constraints": "1 <= n <= 200000\n-10^9 <= l <= r <= 10^9",
            "sample_tests": [
                {
                    "input": "4\n1 3\n2 6\n8 10\n15 18\n",
                    "expected_output": "1 6\n8 10\n15 18\n",
                    "explanation": "[1, 3] and [2, 6] overlap and become [1, 6].",
                }
            ],
            "hidden_tests": [
                {"input": "2\n1 4\n4 5\n", "expected_output": "1 5\n"},
                {"input": "3\n5 6\n1 2\n2 3\n", "expected_output": "1 3\n5 6\n"},
                {"input": "1\n-5 -1\n", "expected_output": "-5 -1\n"},
                {"input": "3\n1 10\n2 3\n4 5\n", "expected_output": "1 10\n"},
                {"input": "4\n8 9\n1 3\n2 2\n10 12\n", "expected_output": "1 3\n8 9\n10 12\n"},
            ],
        },
    },
    {
        "id": "product-except-itself",
        "topic": "Arrays · Prefix products",
        "summary": "Compute every product of all elements except the current one.",
        "problem": {
            "title": "Product Except Itself",
            "difficulty": "MEDIUM",
            "statement": (
                "Given n integers, output n values. The i-th output value must be the product of "
                "all input values except the i-th one. You may not use division. The result always "
                "fits in a signed 64-bit integer."
            ),
            "input_format": (
                "Line 1: the integer n.\n"
                "Line 2: n integers separated by single spaces."
            ),
            "output_format": "n integers separated by single spaces.",
            "constraints": "2 <= n <= 12\n-10 <= each value <= 10",
            "sample_tests": [
                {
                    "input": "4\n1 2 3 4\n",
                    "expected_output": "24 12 8 6\n",
                    "explanation": "For example, the first value is 2 * 3 * 4 = 24.",
                }
            ],
            "hidden_tests": [
                {"input": "2\n5 6\n", "expected_output": "6 5\n"},
                {"input": "3\n0 4 5\n", "expected_output": "20 0 0\n"},
                {"input": "4\n-1 2 -3 4\n", "expected_output": "-24 12 -8 6\n"},
                {"input": "3\n0 0 7\n", "expected_output": "0 0 0\n"},
            ],
        },
    },
    {
        "id": "island-count",
        "topic": "Grids · BFS/DFS",
        "summary": "Count horizontally or vertically connected groups of land cells.",
        "problem": {
            "title": "Island Count",
            "difficulty": "MEDIUM",
            "statement": (
                "A grid with r rows and c columns contains only 0 (water) and 1 (land). An "
                "island is a maximal group of land cells connected horizontally or vertically "
                "(diagonal contact does not count). Count the islands and print the total."
            ),
            "input_format": (
                "Line 1: two integers r and c.\n"
                "Next r lines: a string of c characters, each either 0 or 1."
            ),
            "output_format": "The number of islands in the grid.",
            "constraints": "1 <= r, c <= 500",
            "sample_tests": [
                {
                    "input": "4 5\n11000\n11000\n00100\n00011\n",
                    "expected_output": "3\n",
                    "explanation": "There are two separate islands in the upper area and one at the bottom.",
                }
            ],
            "hidden_tests": [
                {"input": "1 1\n0\n", "expected_output": "0\n"},
                {"input": "1 1\n1\n", "expected_output": "1\n"},
                {"input": "3 3\n111\n010\n111\n", "expected_output": "1\n"},
                {"input": "3 3\n100\n010\n001\n", "expected_output": "3\n"},
                {"input": "3 4\n1100\n0110\n0011\n", "expected_output": "1\n"},
            ],
        },
    },
    {
        "id": "rainwater-trapping",
        "topic": "Arrays · Two pointers",
        "summary": "Compute how many units of rainwater collect between bars.",
        "problem": {
            "title": "Rainwater Trapping",
            "difficulty": "HARD",
            "statement": (
                "You are given n non-negative bar heights, each one unit wide. After it rains, "
                "water collects in the gaps between bars. Compute the total number of water units "
                "trapped. Water above a position is limited by the tallest bar to its left and "
                "the tallest bar to its right."
            ),
            "input_format": (
                "Line 1: the integer n.\n"
                "Line 2: n non-negative integers separated by single spaces."
            ),
            "output_format": "The total number of trapped water units.",
            "constraints": "1 <= n <= 200000\n0 <= each height <= 10^9",
            "sample_tests": [
                {
                    "input": "12\n0 1 0 2 1 0 1 3 2 1 2 1\n",
                    "expected_output": "6\n",
                    "explanation": "The bars trap a total of 6 units of water.",
                }
            ],
            "hidden_tests": [
                {"input": "6\n4 2 0 3 2 5\n", "expected_output": "9\n"},
                {"input": "3\n1 0 1\n", "expected_output": "1\n"},
                {"input": "3\n3 0 3\n", "expected_output": "3\n"},
                {"input": "1\n5\n", "expected_output": "0\n"},
                {"input": "5\n5 4 3 2 1\n", "expected_output": "0\n"},
            ],
        },
    },
]


def list_library() -> list[dict[str, Any]]:
    """Return a deep copy of every library entry."""
    return deepcopy(_LIBRARY)


def get_library_problem(library_id: str) -> Optional[dict[str, Any]]:
    """Return one library entry by id, or None when it does not exist."""
    for entry in _LIBRARY:
        if entry["id"] == library_id:
            return deepcopy(entry)
    return None
