"""Les Deezy : ADN musical déterministe, profil persistant, XP et accessoires."""

from __future__ import annotations

import random
import secrets
import zlib
from collections import Counter, defaultdict
from typing import TYPE_CHECKING

from .. import db
from .. import protocol as P
from .catalog import GENRE_ENERGY
from .clock import now_ms

if TYPE_CHECKING:
    from ..party import Client, Guest, Party

SHAPES: tuple[P.Shape, ...] = ("bulle", "haricot", "goutte")
EYES = ("rond", "amande", "endormi")
DEFAULT_PRIMARY = "#A238FF"

# Signature de danse par famille : poids des mouvements préférés.
GENRE_MOVES: dict[str, dict[str, float]] = {
    "electro": {"jump": 1.0, "armsUp": 0.9, "bounce": 0.6},
    "rap": {"headbang": 0.9, "bounce": 1.0, "sway": 0.3},
    "funk": {"bounce": 0.9, "sway": 0.8, "spin": 0.6},
    "rock": {"headbang": 1.0, "jump": 0.8, "armsUp": 0.5},
    "pop": {"sway": 0.8, "spin": 0.7, "armsUp": 0.7},
    "mpb": {"sway": 1.0, "spin": 0.5, "bounce": 0.4},
    "chanson": {"sway": 1.0, "bounce": 0.3},
    "jazz": {"sway": 1.0, "spin": 0.3},
    "autre": {"bounce": 0.7, "sway": 0.7},
}

# Accessoires débloqués : id → (libellé, condition lisible)
ACCESSORIES: dict[str, tuple[str, str]] = {
    "couronne": ("Couronne", "vainqueur d'un blind test"),
    "casque": ("Casque", "le plus dans le rythme d'une soirée"),
    "lunettes": ("Lunettes", "meilleure dédicace"),
    "micro": ("Micro d'or", "a lancé la chorale"),
    "casquette": ("Casquette", "niveau 3"),
    "etoile": ("Étoile", "niveau 5"),
}


def seed_of(guest_id: str, liked_names: list[str]) -> int:
    key = guest_id + "|" + "|".join(sorted(n.lower() for n in liked_names))
    return zlib.crc32(key.encode("utf-8"))


def level_for(xp: int) -> int:
    """Niveaux : 0, 100, 300, 600, 1000, 1500… (paliers croissants)."""
    lvl, need, step = 1, 100, 200
    while xp >= need:
        lvl += 1
        need += step
        step += 100
    return lvl


def compute_dna(
    guest_id: str,
    liked_names: list[str],
    genres: list[str],
    shape: P.Shape | None = None,
    primary: str | None = None,
    accessories: list[str] | None = None,
    xp: int = 0,
    character: P.Character | None = None,
) -> P.DeezyDNA:
    seed = seed_of(guest_id, liked_names)
    rng = random.Random(seed)
    fams = [g for g in genres if g] or ["autre"]
    energy = sum(GENRE_ENERGY.get(g, 0.6) for g in fams) / len(fams)
    moves: defaultdict[str, float] = defaultdict(float)
    for g in fams:
        for m, w in GENRE_MOVES.get(g, GENRE_MOVES["autre"]).items():
            moves[m] += w
    for m in ("bounce", "sway", "armsUp", "spin", "jump", "headbang"):
        moves[m] += rng.uniform(0.05, 0.25)
    total = sum(moves.values()) or 1.0
    ordered_genres = [g for g, _ in Counter(fams).most_common()]
    lvl = level_for(xp)
    acc = list(accessories or [])
    if lvl >= 3 and "casquette" not in acc:
        acc.append("casquette")
    if lvl >= 5 and "etoile" not in acc:
        acc.append("etoile")
    return P.DeezyDNA(
        seed=seed,
        shape=shape or SHAPES[seed % len(SHAPES)],
        character=character or P.CHARACTERS[seed % len(P.CHARACTERS)],  # type: ignore[arg-type]
        primary=primary or DEFAULT_PRIMARY,
        genres=ordered_genres[:3],
        roundness=round(0.55 + 0.4 * (1 - energy) + rng.uniform(-0.05, 0.05), 3),
        height=round(0.86 + 0.28 * energy + rng.uniform(-0.04, 0.04), 3),
        bounce=round(0.35 + 0.6 * energy, 3),
        moves={m: round(w / total, 3) for m, w in sorted(moves.items(), key=lambda kv: -kv[1])},
        eye=EYES[rng.randrange(len(EYES))],
        accessories=acc,
        level=lvl,
        xp=xp,
    )


def refresh_dna(g: Guest) -> None:
    cur = g.public.deezy
    profile = db.get_profile(g.public.deezy_id) if g.public.deezy_id else None
    g.public.deezy = compute_dna(
        g.id if not g.public.deezy_id else g.public.deezy_id,
        [a.name for a in g.public.liked],
        g.genres,
        shape=cur.shape if cur else None,
        primary=cur.primary if cur else None,
        accessories=profile.accessories if profile else (cur.accessories if cur else []),
        xp=profile.xp if profile else (cur.xp if cur else 0),
        character=cur.character if cur else None,
    )


def least_used_character(party: Party, g: Guest) -> P.Character:
    """Le perso le moins porté dans la soirée : chaque téléphone qui scanne en a un, varié."""
    counts = {c: 0 for c in P.CHARACTERS}
    for other in party.guests.values():
        if other is g or other.public.kind == "radio" or other.public.deezy is None:
            continue
        ch = other.public.deezy.character
        if ch in counts:
            counts[ch] += 1
    best = min(counts.values())
    return next(c for c in P.CHARACTERS if counts[c] == best)  # type: ignore[misc]


def ensure_character(party: Party, g: Guest) -> bool:
    """Donne un ADN et un perso à l'invité s'il n'en a pas encore. Renvoie True si changé."""
    fresh = g.public.deezy is None
    if fresh:
        refresh_dna(g)
    assert g.public.deezy is not None
    changed = fresh
    if fresh or g.public.deezy.character not in P.CHARACTERS:
        g.public.deezy.character = least_used_character(party, g)
        changed = True
    return changed


def persist(g: Guest) -> None:
    """Enregistre le profil Deezy (persistant entre soirées)."""
    if not g.public.deezy_id or g.public.kind != "real":
        return
    dna = g.public.deezy
    existing = db.get_profile(g.public.deezy_id)
    prof = existing or db.DeezyProfile(id=g.public.deezy_id, name=g.name, created_at=now_ms())
    prof.name = g.name
    if dna:
        prof.dna_json = dna.model_dump_json(by_alias=True)
    prof.updated_at = now_ms()
    db.save_profile(prof)


def new_deezy_id() -> str:
    return "dz" + secrets.token_hex(5)


def attach(party: Party) -> None:
    async def on_update(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.DeezyUpdate)
        gid = client.guest_id if client else None
        g = party.guests.get(gid or "")
        if g is None:
            return
        if data.name:
            g.public.name = data.name.strip()[:24]
        if data.deezy_id and not g.public.deezy_id:
            g.public.deezy_id = data.deezy_id[:24]
        if not g.public.deezy_id and g.public.kind == "real":
            g.public.deezy_id = new_deezy_id()
        if g.public.deezy is None:
            refresh_dna(g)
        assert g.public.deezy is not None
        if data.shape:
            g.public.deezy.shape = data.shape
        if data.primary:
            g.public.deezy.primary = data.primary
        if data.character:
            g.public.deezy.character = data.character
        if data.intent:
            g.public.intent = data.intent
        ensure_character(party, g)
        g.public.onboarded = bool(g.public.liked) and g.public.deezy is not None
        persist(g)
        await party.update_guest(g)

    async def on_hello(evt: dict[str, object]) -> None:
        """Un invité qui revient retrouve son profil ; tout invité reçoit un perso attitré."""
        g = party.guests.get(str(evt.get("guest_id", "")))
        if g is None or g.public.kind == "radio":
            return
        changed = False
        prof = db.get_profile(g.public.deezy_id) if g.public.deezy_id else None
        if g.public.deezy is None and prof is not None:
            try:
                g.public.deezy = P.DeezyDNA.model_validate_json(prof.dna_json)
                g.public.deezy.xp = prof.xp
                g.public.deezy.level = level_for(prof.xp)
                g.public.deezy.accessories = prof.accessories
                changed = True
            except ValueError:
                pass
        # chaque téléphone qui scanne a un perso attitré dès l'arrivée (modifiable ensuite)
        if ensure_character(party, g):
            changed = True
        if changed:
            await party.update_guest(g)

    party.on("deezy.update", on_update)
    party.bus.subscribe("guest.hello", on_hello)
