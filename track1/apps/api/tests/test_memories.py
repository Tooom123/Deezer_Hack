"""Souvenirs de soirée : présence, Space (photos, cartes), réactions, moment photo."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from fastapi.testclient import TestClient

from deezy_api import memories_db as mdb
from deezy_api import protocol as P
from deezy_api import routes_memories as rm
from deezy_api.party import Party
from deezy_api.services import replay as replay_service
from deezy_api.services.memories import PEAK_HOLD_MS, MemoriesService
from deezy_api.services.session import registry

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
# Photos et bilans vont dans un dossier jetable (fixture ``_isolated_data_dirs`` de conftest).


def _recv_until(ws: Any, mtype: str, pred: Any = lambda d: True) -> dict[str, Any]:
    for _ in range(400):
        msg = ws.receive_json()
        if msg["type"] == mtype and pred(msg["data"]):
            return dict(msg["data"])
    raise AssertionError(f"{mtype} jamais reçu")


def test_night_history_photo_and_reactions() -> None:
    from deezy_api.main import app

    with TestClient(app) as client:
        code = client.post("/api/parties", json={}).json()["code"]
        with client.websocket_connect(f"/ws/{code}?role=guest") as ws:
            ws.send_json(
                {"v": 1, "type": "hello", "ts": 0, "data": {"role": "guest", "name": "Inès"}}
            )
            gid = _recv_until(ws, "hello.ack")["guestId"]
            night_id = _recv_until(ws, "state.snapshot")["party"]["nightId"]
            ws.send_json({"v": 1, "type": "deezy.update", "ts": 0, "data": {"name": "Inès"}})
            deezy_id = _recv_until(ws, "guest.updated", lambda d: d["guest"]["deezyId"])["guest"][
                "deezyId"
            ]

            # La soirée en cours apparaît tout de suite dans l'historique du profil
            feed = client.get(f"/api/deezy/{deezy_id}/feed").json()
            assert feed["profile"]["parties"] == 1
            assert feed["profile"]["handle"].startswith("ines_")
            assert [n["id"] for n in feed["nights"]] == [night_id]
            assert feed["nights"][0]["live"] is True

            # Photo prise depuis la Télécommande : carte dans le Space + annonce à la Scène
            res = client.post(
                f"/api/parties/{code}/photos",
                params={"guestId": gid, "caption": "Le refrain"},
                content=JPEG,
                headers={"content-type": "image/jpeg"},
            )
            assert res.status_code == 200, res.text
            card = res.json()
            assert card["kind"] == "photo" and card["caption"] == "Le refrain"
            assert card["authorId"] == deezy_id and card["nightId"] == night_id
            added = _recv_until(ws, "photo.added")
            assert added["cardId"] == card["id"] and added["nightId"] == night_id
            assert client.get(card["photoUrl"]).content == JPEG
            bad = client.post(
                f"/api/parties/{code}/photos", params={"guestId": gid}, content=b"pas une image"
            )
            assert bad.status_code == 415
            assert (
                client.post(
                    f"/api/parties/{code}/photos", params={"guestId": "inconnu"}, content=JPEG
                ).status_code
                == 403
            )

            # Réaction : comptée, et affichée en direct sur la Scène
            url = f"/api/cards/{card['id']}/reactions"
            on = client.post(url, json={"deezyId": deezy_id, "emoji": "🔥"}).json()
            assert on == {"on": True, "reactions": [{"emoji": "🔥", "count": 1, "mine": True}]}
            assert _recv_until(ws, "reaction")["emoji"] == "🔥"

            night = client.get(f"/api/nights/{night_id}", params={"viewer": deezy_id}).json()
            assert night["member"] is True and night["live"] is True
            assert night["joinCode"] == code and night["photoCount"] == 1
            assert [c["id"] for c in night["cards"]] == [card["id"]]
            assert night["stickers"][0] == "🔥" and len(night["stickers"]) == 3
            assert any(g["deezyId"] == deezy_id for g in night["guests"])

            # Seul l'auteur modifie sa carte ; les stickers invalides sont écartés
            patch_url = f"/api/cards/{card['id']}"
            intruder = client.patch(patch_url, json={"deezyId": "dzintrus", "color": "#FF673D"})
            assert intruder.status_code == 403
            patched = client.patch(
                patch_url,
                json={"deezyId": deezy_id, "color": "#FF673D", "stickers": ["💖", "<script>"]},
            ).json()
            assert patched["color"] == "#FF673D" and patched["stickers"] == ["💖"]

            off = client.post(url, json={"deezyId": deezy_id, "emoji": "🔥"}).json()
            assert off == {"on": False, "reactions": []}

            assert client.delete(patch_url, params={"deezyId": "dzintrus"}).status_code == 403
            assert client.delete(patch_url, params={"deezyId": deezy_id}).json() == {"ok": True}
            assert client.get(card["photoUrl"]).status_code == 404

    # À l'arrêt du serveur : soirée close, bilan archivé sous son identifiant stable
    row = mdb.get_night(night_id)
    assert row is not None and row.ended_at is not None and row.reactions == {"🔥": 1}
    saved = replay_service.load_replay(night_id)
    assert saved is not None and saved["nightId"] == night_id
    assert saved["guests"][0]["deezyId"] == deezy_id


def test_night_writes_require_membership() -> None:
    from deezy_api.main import app

    with TestClient(app) as client:
        outsider = client.post("/api/deezy", json={"name": "Yanis"}).json()["id"]
        code = client.post("/api/parties", json={}).json()["code"]
        party = registry.get(code)
        assert party is not None
        night_id = party.services["memories"].night_id

        res = client.post(
            f"/api/nights/{night_id}/photos", params={"deezyId": outsider}, content=JPEG
        )
        assert res.status_code == 403
        quote = {"deezyId": outsider, "kind": "quote", "text": "  Quelle soirée  "}
        assert client.post("/api/cards", json={**quote, "nightId": night_id}).status_code == 403

        # Hors soirée : carte Mot et photo dans le Space du profil
        card = client.post("/api/cards", json=quote).json()
        assert card["kind"] == "quote" and card["text"] == "Quelle soirée"
        assert card["nightId"] is None
        photo = client.post(f"/api/deezy/{outsider}/photos", content=JPEG).json()
        feed = client.get(f"/api/deezy/{outsider}/feed").json()
        assert {c["id"] for c in feed["cards"]} == {card["id"], photo["id"]}
        assert feed["nights"] == [] and feed["nowPlaying"] is None

        stickers = client.put(
            f"/api/deezy/{outsider}/stickers", json={"stickers": ["🥰", "nope", "💯"]}
        ).json()["stickers"]
        assert stickers[:2] == ["🥰", "💯"] and len(stickers) == 3
        assert client.get(f"/api/deezy/{outsider}/feed").json()["profile"]["stickers"] == stickers

        assert client.get("/api/nights/inconnue").status_code == 404
        assert client.get("/api/deezy/dzinconnu/feed").status_code == 404
        assert client.get("/api/media/photos/..%2F..%2Fdeezy.db").status_code == 404


def test_clean_sticker_and_sniff() -> None:
    assert rm.clean_sticker(" 🔥 ") == "🔥"
    assert rm.clean_sticker("dz:goutte:#FF673D") == "dz:goutte:#FF673D"
    assert rm.clean_sticker("cv:3135556") == "cv:3135556"
    for bad in ("", "abc", "<b>", "dz:carre:#FFFFFF", "cv:abc", "🔥" * 20):
        assert rm.clean_sticker(bad) is None
    assert rm.sniff_image(JPEG) == "jpg"
    assert rm.sniff_image(b"\x89PNG\r\n\x1a\n" + b"\x00" * 8) == "png"
    assert rm.sniff_image(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "webp"
    assert rm.sniff_image(b"GIF89a") is None
    assert rm.handle_for("Inès Ça", "dz0123456789") == "inesca_789"


@pytest.mark.asyncio
async def test_reaction_emoji_is_broadcast_and_counted() -> None:
    party = Party("MEM1")
    guest = await party.add_guest("Lucas", kind="sim")
    sent: list[P.Reaction] = []
    party.bus.subscribe("out.reaction", lambda evt: sent.append(evt["data"]))

    await party.ingest_as(guest.id, "reaction.emoji", P.ReactionEmoji(emoji="🔥"))

    mem: MemoriesService = party.services["memories"]
    assert mem.reactions["🔥"] == 1
    assert [(r.name, r.emoji) for r in sent] == [("Lucas", "🔥")]
    assert party.services["replay"].summarize("x")["reactions"] == [{"emoji": "🔥", "count": 1}]
    # Un invité simulé n'a pas de profil : aucune soirée n'est créée dans l'historique
    assert mem.has_night is False


@pytest.mark.asyncio
async def test_photo_moment_from_console_and_unisson_peak() -> None:
    from deezy_api.services.catalog import catalog
    from deezy_api.services.timeline import Playing

    party = Party("MEM2")
    mem: MemoriesService = party.services["memories"]
    prompts: list[P.PhotoPrompt] = []
    party.bus.subscribe("out.photo.prompt", lambda evt: prompts.append(evt["data"]))

    await party.bus.publish("console.command", {"cmd": "photo.prompt", "args": {}})
    await asyncio.sleep(0.05)  # laisse le DJ annoncer le moment photo
    assert [p.reason for p in prompts] == ["console"]
    snap = party.snapshot()
    assert snap.photo_prompt is not None and snap.photo_prompt.id == prompts[0].id
    assert snap.party.night_id == mem.night_id

    # Pic d'Unisson : il faut un téléphone réel, un titre en cours et 3 s au-dessus du seuil
    mem.prompt = None
    mem._last_prompt_ts = 0
    t0 = 1_000_000
    party.last_tick = P.StateTick(ts=0, u=90.0)
    assert mem._peak_reached(t0) is False  # aucun téléphone
    await party.add_guest("Inès", kind="real")
    cat = catalog()
    track = next(iter(cat.db.tracks.values()))
    party.services["timeline"].current = Playing(track=cat.track_info(track), start_ts=0)
    assert mem._peak_reached(t0) is False  # le maintien commence
    assert mem._peak_reached(t0 + PEAK_HOLD_MS) is True
    party.flags["photo_moments"] = False
    assert mem._peak_reached(t0 + 2 * PEAK_HOLD_MS) is False  # coupé depuis la Console
    party.flags["photo_moments"] = True
    party.last_tick = P.StateTick(ts=0, u=40.0)
    assert mem._peak_reached(t0 + 3 * PEAK_HOLD_MS) is False  # la salle est retombée
