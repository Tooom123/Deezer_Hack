from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from deezy_api import protocol as P
from deezy_api.party import Guest
from deezy_api.services import deezy as dz
from deezy_api.services.sensors import SensorStore
from deezy_api.services.taste import AFFINITY_GENRE, AFFINITY_LIKED, AFFINITY_RELATED, affinity


def _guest(**kw: Any) -> Guest:
    g = Guest(public=P.GuestPublic(id="g1", name="Inès"))
    for k, v in kw.items():
        setattr(g, k, v)
    return g


def test_affinity_rules() -> None:
    g = _guest(liked_ids=[1, 2, 3], hated_id=9, related_ids={4}, genres=["pop"])
    assert affinity(g, 1, "rap") == AFFINITY_LIKED
    assert affinity(g, 4, None) == AFFINITY_RELATED
    assert affinity(g, 5, "pop") == AFFINITY_GENRE
    assert affinity(g, 9, "pop") is None  # détesté = exclu


def test_dna_is_deterministic_and_genre_driven() -> None:
    a = dz.compute_dna("g1", ["Angèle", "Daft Punk"], ["pop", "electro"])
    b = dz.compute_dna("g1", ["Daft Punk", "Angèle"], ["pop", "electro"])
    assert a == b
    c = dz.compute_dna("g2", ["Angèle", "Daft Punk"], ["pop", "electro"])
    assert c.seed != a.seed
    calm = dz.compute_dna("g3", ["Nina Simone"], ["jazz"])
    hype = dz.compute_dna("g3", ["Justice"], ["electro"])
    assert calm.roundness > hype.roundness
    assert hype.bounce > calm.bounce
    assert abs(sum(hype.moves.values()) - 1.0) < 0.01
    assert max(hype.moves, key=lambda m: hype.moves[m]) in ("jump", "armsUp")


def test_levels_and_unlocks() -> None:
    assert dz.level_for(0) == 1
    assert dz.level_for(100) == 2
    assert dz.level_for(300) == 3
    dna = dz.compute_dna("g", [], [], xp=1000)
    assert dna.level == 5 and {"casquette", "etoile"} <= set(dna.accessories)


def test_sensor_store_ignores_duplicates_and_bad_hr() -> None:
    s = SensorStore()
    s.add_motion("g", [(1.0, 0, 0, 1), (2.0, 0, 0, 1), (2.0, 9, 9, 9), (1.5, 0, 0, 0)], False)
    assert len(s.get("g").motion) == 2
    s.add_hr("g", 1000, 300, "ble")
    s.add_hr("g", 1000, 72, "ble")
    assert len(s.get("g").hr) == 1


def _recv_until(ws: Any, mtype: str, pred: Any = lambda d: True) -> dict[str, Any]:
    for _ in range(200):
        msg = ws.receive_json()
        if msg["type"] == mtype and pred(msg["data"]):
            return dict(msg["data"])
    raise AssertionError(f"{mtype} jamais reçu")


def test_onboarding_over_websocket() -> None:
    from deezy_api.main import app

    with TestClient(app) as client:
        code = client.post("/api/parties", json={}).json()["code"]
        with client.websocket_connect(f"/ws/{code}?role=guest") as ws:
            ws.send_json(
                {"v": 1, "type": "hello", "ts": 0, "data": {"role": "guest", "name": "Lucas"}}
            )
            gid = _recv_until(ws, "hello.ack")["guestId"]
            ws.send_json(
                {
                    "v": 1,
                    "type": "deezy.update",
                    "ts": 0,
                    "data": {"name": "Lucas", "shape": "goutte", "primary": "#FF673D"},
                }
            )
            upd = _recv_until(ws, "guest.updated", lambda d: d["guest"]["deezy"] is not None)
            assert upd["guest"]["deezy"]["shape"] == "goutte"
            assert upd["guest"]["deezyId"].startswith("dz")
            ws.send_json(
                {
                    "v": 1,
                    "type": "taste.submit",
                    "ts": 0,
                    "data": {
                        "liked": [{"name": "Daft Punk"}, {"name": "Angèle"}],
                        "hated": {"name": "Jul"},
                    },
                }
            )
            upd = _recv_until(ws, "guest.updated", lambda d: d["guest"]["onboarded"])
            g = upd["guest"]
            assert g["id"] == gid
            assert [a["name"] for a in g["liked"]] == ["Daft Punk", "Angèle"]
            assert g["hated"]["name"] == "Jul"
            assert g["deezy"]["primary"] == "#FF673D"  # le choix de l'invité survit à l'ADN
            ws.send_json(
                {
                    "v": 1,
                    "type": "sensor.status",
                    "ts": 0,
                    "data": {
                        "sensors": {
                            "motion": True,
                            "hr": True,
                            "hrSource": "sim",
                            "motionSource": "device",
                        }
                    },
                }
            )
            upd = _recv_until(ws, "guest.updated", lambda d: d["guest"]["sensors"]["hr"])
            assert upd["guest"]["sensors"]["hrSource"] == "sim"
