"""Bus d'événements interne (pub/sub asyncio) entre services d'une soirée."""

from __future__ import annotations

import asyncio
import inspect
from collections import defaultdict
from collections.abc import Awaitable, Callable
from typing import Any

import structlog

log = structlog.get_logger("bus")

Handler = Callable[[dict[str, Any]], Awaitable[None] | None]


class EventBus:
    def __init__(self) -> None:
        self._subs: dict[str, list[Handler]] = defaultdict(list)
        self.history: list[tuple[str, dict[str, Any]]] = []

    def subscribe(self, topic: str, handler: Handler) -> Callable[[], None]:
        self._subs[topic].append(handler)

        def unsubscribe() -> None:
            if handler in self._subs[topic]:
                self._subs[topic].remove(handler)

        return unsubscribe

    async def publish(self, topic: str, payload: dict[str, Any] | None = None) -> None:
        data = payload or {}
        self.history.append((topic, data))
        if len(self.history) > 500:
            del self.history[:100]
        for handler in [*self._subs.get(topic, []), *self._subs.get("*", [])]:
            try:
                result = handler({"topic": topic, **data})
                if inspect.isawaitable(result):
                    await result
            except Exception:  # un abonné ne doit jamais casser la soirée
                log.exception("bus.handler_failed", topic=topic)

    def publish_nowait(self, topic: str, payload: dict[str, Any] | None = None) -> None:
        asyncio.get_event_loop().create_task(self.publish(topic, payload))
