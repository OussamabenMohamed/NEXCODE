"""Real-time leaderboard: WebSocket hub + REST snapshot (polling fallback).

* Scores are saved first (scoring.py); only then is ``publish_score_change`` fired,
  so clients never see a score that is not persisted.
* Every snapshot carries a per-competition ``seq``. Clients ignore any message whose
  seq is not newer than the last one they applied, so duplicate or out-of-order
  events can never double-count anything.
* Bursts of score changes are coalesced: at most one snapshot is in flight per
  competition, and it always reflects the latest database state.
* Snapshots contain only rank, username, score, and solved count.

Scaling note: the hub is in-process. Run the API as one worker (fine for a
university contest), or put Redis pub/sub / MongoDB change streams in front of
``publish_score_change`` before running several backend instances.
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from pymongo.database import Database

from app.api.deps import get_db
from app.core.database import get_database
from app.core.events import on_score_change
from app.core.security import utc_now
from app.services.competition_service import get_competition_doc_or_404
from app.services.scoring import get_rankings

logger = logging.getLogger(__name__)
PING_SECONDS = 25


class LeaderboardEntry(BaseModel):
    rank: int
    username: str
    total_score: int
    solved_count: int


class LeaderboardSnapshot(BaseModel):
    type: str = "leaderboard"
    competition_id: str
    seq: int
    generated_at: str
    entries: list[LeaderboardEntry]


class LeaderboardHub:
    def __init__(self) -> None:
        self.connections: dict[str, set[WebSocket]] = defaultdict(set)
        self.seq: dict[str, int] = defaultdict(int)
        self._pending: set[str] = set()
        self.loop: Optional[asyncio.AbstractEventLoop] = None

    def snapshot(self, db: Database, competition_id: str) -> dict[str, Any]:
        return LeaderboardSnapshot(
            competition_id=competition_id,
            seq=self.seq[competition_id],
            generated_at=utc_now().isoformat(),
            entries=get_rankings(db, competition_id=competition_id),
        ).model_dump()

    # Called from worker threads (judging runs outside the event loop).
    def notify(self, competition_id: str) -> None:
        self.seq[competition_id] += 1
        loop = self.loop
        if loop is None or loop.is_closed() or not self.connections.get(competition_id):
            return
        if competition_id in self._pending:
            return  # a snapshot is already on its way; it will read the latest state
        self._pending.add(competition_id)
        asyncio.run_coroutine_threadsafe(self._broadcast(competition_id), loop)

    async def _broadcast(self, competition_id: str) -> None:
        self._pending.discard(competition_id)
        payload = await run_in_threadpool(self.snapshot, get_database(), competition_id)
        dead = []
        for ws in list(self.connections.get(competition_id, ())):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.connections[competition_id].discard(ws)


hub = LeaderboardHub()
on_score_change(hub.notify)

router = APIRouter(tags=["leaderboard"])


def _published_or_404(db: Database, competition_id: str) -> dict[str, Any]:
    comp = get_competition_doc_or_404(db, competition_id)
    if not comp.get("is_published", False):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competition not found.")
    return comp


@router.get("/api/v1/competitions/{competition_id}/leaderboard", response_model=LeaderboardSnapshot)
def read_leaderboard(competition_id: str, db: Database = Depends(get_db)):
    """Current standings (also the polling fallback when WebSockets are unavailable)."""
    _published_or_404(db, competition_id)
    return hub.snapshot(db, competition_id)


@router.websocket("/ws/competitions/{competition_id}/leaderboard")
async def leaderboard_socket(websocket: WebSocket, competition_id: str):
    db = get_database()
    try:
        await run_in_threadpool(_published_or_404, db, competition_id)
    except HTTPException:
        await websocket.close(code=4404)
        return

    await websocket.accept()
    hub.loop = asyncio.get_running_loop()
    hub.connections[competition_id].add(websocket)
    try:
        await websocket.send_json(await run_in_threadpool(hub.snapshot, db, competition_id))
        while True:
            try:
                await asyncio.wait_for(websocket.receive_text(), timeout=PING_SECONDS)
            except asyncio.TimeoutError:
                await websocket.send_json({"type": "ping"})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        hub.connections[competition_id].discard(websocket)
