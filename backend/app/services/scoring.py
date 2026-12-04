"""Server-side scoring rules.

    score = max(0, max_points - 100 * floor(elapsed_seconds / 60))   while elapsed < window
    score = 0                                                         once elapsed >= window

With the defaults (500 points, 300-second window):
    0:00-0:59 -> 500 | 1:00-1:59 -> 400 | 2:00-2:59 -> 300
    3:00-3:59 -> 200 | 4:00-4:59 -> 100 | >= 5:00 -> 0
"""

from __future__ import annotations

import math

POINTS_PER_MINUTE_LOST = 100
SECONDS_PER_STEP = 60
DEFAULT_MAX_POINTS = 500
DEFAULT_WINDOW_SECONDS = 300


def compute_available_points(
    elapsed_seconds: float,
    *,
    max_points: int = DEFAULT_MAX_POINTS,
    window_seconds: int = DEFAULT_WINDOW_SECONDS,
) -> int:
    """Points a participant earns for an accepted solution after ``elapsed_seconds``."""
    if elapsed_seconds is None or math.isnan(elapsed_seconds):
        return 0
    elapsed = max(0.0, float(elapsed_seconds))
    if elapsed >= window_seconds:
        return 0
    completed_minutes = math.floor(elapsed / SECONDS_PER_STEP)
    return max(0, int(max_points) - POINTS_PER_MINUTE_LOST * completed_minutes)
