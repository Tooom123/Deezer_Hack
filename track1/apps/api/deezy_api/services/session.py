"""Registre des soirées en mémoire (une instance ``Party`` par code)."""

from __future__ import annotations

import asyncio
import secrets
from typing import TYPE_CHECKING

import structlog

if TYPE_CHECKING:
    from ..party import Party

log = structlog.get_logger("session")

# Pas de caractères ambigus (0/O, 1/I/L) : le code se lit sur une TV et se tape sur un téléphone.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 4


def new_code(existing: set[str] | None = None) -> str:
    taken = existing or set()
    for _ in range(1000):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        if code not in taken:
            return code
    raise RuntimeError("plus de code de soirée disponible")


def normalize_code(code: str) -> str:
    return code.strip().upper()


class PartyRegistry:
    def __init__(self) -> None:
        self._parties: dict[str, Party] = {}
        self._lock = asyncio.Lock()

    def get(self, code: str) -> Party | None:
        return self._parties.get(normalize_code(code))

    def all(self) -> list[Party]:
        return list(self._parties.values())

    async def create(self, host_name: str | None = None, code: str | None = None) -> Party:
        from ..party import Party

        async with self._lock:
            c = normalize_code(code) if code else new_code(set(self._parties))
            if c in self._parties:
                return self._parties[c]
            party = Party(c, host_name=host_name)
            self._parties[c] = party
            await party.start()
            log.info("party.created", code=c)
            return party

    async def get_or_create(self, code: str) -> Party:
        existing = self.get(code)
        if existing is not None:
            return existing
        return await self.create(code=code)

    async def close(self, code: str) -> None:
        party = self._parties.pop(normalize_code(code), None)
        if party is not None:
            await party.stop()

    async def close_all(self) -> None:
        for code in list(self._parties):
            await self.close(code)


registry = PartyRegistry()
