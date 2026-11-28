"""Rattache d'anciennes soirées archivées à un profil, pour qu'il ne parte pas de zéro en démo.

À réserver aux téléphones de l'équipe : les soirées ajoutées sont de vraies sessions
enregistrées (bilans de ``data/cache/replays``), mais le profil n'y était pas.

Usage (depuis ``apps/api``) :
    uv run python scripts/seed_memories.py <deezyId> [nombre de soirées, 3 par défaut]

Le ``deezyId`` se lit dans l'adresse du profil partagé (``/u/<deezyId>``).
Chaque lancement ajoute des soirées de plus, jamais deux fois la même.
"""

from __future__ import annotations

import json
import sys

from deezy_api import db
from deezy_api import memories_db as mdb
from deezy_api.services.replay import REPLAYS_DIR


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    deezy_id = sys.argv[1]
    wanted = int(sys.argv[2]) if len(sys.argv) > 2 else 3
    mdb.ensure_tables()
    prof = db.get_profile(deezy_id)
    if prof is None:
        print(f"Profil {deezy_id} introuvable : ouvre /deezy sur le téléphone une première fois.")
        return 1

    already = {row.night_id for row in mdb.attendance_of(deezy_id, limit=500)}
    files = sorted(REPLAYS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    added = 0
    for path in files:
        if added >= wanted:
            break
        night_id = path.stem
        if night_id in already or "-" not in night_id:
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        # On ne garde que des soirées qui ont vraiment eu lieu : du monde et de la musique
        if len(data.get("playlist") or []) < 2 or len(data.get("guests") or []) < 2:
            continue
        started = int(data.get("startedAt") or data.get("createdAt") or 0)
        ended = int(data.get("createdAt") or started)
        if mdb.get_night(night_id) is None:
            mdb.save_night(
                mdb.Night(
                    id=night_id,
                    code=str(data.get("code") or night_id.split("-")[0]),
                    started_at=started,
                    ended_at=ended,
                )
            )
        if mdb.add_attendance(night_id, deezy_id, "", prof.name, ended):
            added += 1
            print(f"  + soirée {night_id} ({len(data['playlist'])} titres)")

    if added:
        prof.parties += added
        db.save_profile(prof)
    print(f"{added} soirée(s) ajoutée(s) au profil de {prof.name}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
