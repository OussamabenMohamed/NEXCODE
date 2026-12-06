"""In-process event hooks (score changes -> live leaderboard broadcaster).

Kept dependency-free so services can publish without importing the WebSocket layer.
"""

from __future__ import annotations

import logging
from typing import Callable

logger = logging.getLogger(__name__)
_score_listeners: list[Callable[[str], None]] = []


def on_score_change(listener: Callable[[str], None]) -> None:
    if listener not in _score_listeners:
        _score_listeners.append(listener)


def publish_score_change(competition_id: str) -> None:
    for listener in list(_score_listeners):
        try:
            listener(competition_id)
        except Exception:  # a broken listener must never break judging
            logger.exception("score-change listener failed")
