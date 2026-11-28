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


# ------------------------------------------------------------ onboarding vocal
import pytest  # noqa: E402

from deezy_api.party import Party  # noqa: E402
from deezy_api.services import taste as taste_service  # noqa: E402


@pytest.mark.parametrize(
    ("phrase", "liked", "hated"),
    [
        (
            "J'adore Daft Punk, Aya Nakamura et Stromae, je déteste Jul",
            ["Daft Punk", "Aya Nakamura", "Stromae"],
            "Jul",
        ),
        (
            "alors euh moi j'aime bien Angèle, Orelsan, PNL mais je supporte pas Booba",
            ["Angèle", "Orelsan", "PNL"],
            "Booba",
        ),
        (
            "Eu amo Anitta, Ludmilla e Marília Mendonça, odeio Pablo Vittar",
            ["Anitta", "Ludmilla", "Marília Mendonça"],
            "Pablo Vittar",
        ),
        ("Daft Punk et Justice", ["Daft Punk", "Justice"], None),
    ],
)
def test_parse_tastes_rules(phrase: str, liked: list[str], hated: str | None) -> None:
    assert taste_service.parse_tastes_rules(phrase) == (liked, hated)


class _FakeLLM:
    def __init__(self, data: dict[str, Any]) -> None:
        self.data = data

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        assert schema is taste_service.TASTE_SCHEMA
        return self.data


@pytest.mark.asyncio
async def test_extract_tastes_uses_llm_then_rules() -> None:
    llm = _FakeLLM({"liked": ["Daft Punk", "Justice"], "hated": "Jul"})
    assert await taste_service.extract_tastes(llm, "dafte punk justisse pas jul") == (
        ["Daft Punk", "Justice"],
        "Jul",
    )
    empty = _FakeLLM({"liked": [], "hated": ""})
    assert await taste_service.extract_tastes(empty, "J'adore Angèle") == (["Angèle"], None)


@pytest.mark.asyncio
async def test_voice_taste_applies_tastes(monkeypatch: pytest.MonkeyPatch) -> None:
    party = Party("VTST")  # Party() branche déjà tous les services
    g = Guest(public=P.GuestPublic(id="g1", name="Inès"))
    party.guests["g1"] = g
    calls: list[tuple[list[str], str | None]] = []

    async def fake_apply(
        _party: Party, guest: Guest, liked: list[P.ArtistRef], hated: P.ArtistRef | None
    ) -> None:
        assert guest is g
        calls.append(([a.name for a in liked], hated.name if hated else None))

    monkeypatch.setattr(taste_service, "apply_tastes", fake_apply)
    await party.bus.publish(
        "voice.taste", {"guest_id": "g1", "text": "j'adore Stromae et Angèle, je déteste Jul"}
    )
    assert calls == [(["Stromae", "Angèle"], "Jul")]


@pytest.mark.asyncio
async def test_empty_tastes_use_deezer_favorites(monkeypatch: pytest.MonkeyPatch) -> None:
    party = Party("FAV1")
    g = Guest(public=P.GuestPublic(id="g1", name="Inès"))
    party.guests["g1"] = g

    async def favorites(limit: int = 12) -> list[P.ArtistRef]:
        return [P.ArtistRef(name="Daft Punk"), P.ArtistRef(name="Angèle"), P.ArtistRef(name="Jul")]

    monkeypatch.setattr(taste_service, "account_favorite_artists", favorites)
    await taste_service.apply_tastes(party, g, [], P.ArtistRef(name="Jul"))
    names = [a.name.lower() for a in g.public.liked]
    assert "daft punk" in names and "angèle" in names
    assert "jul" not in names  # l'artiste banni est retiré des favoris
    assert g.public.onboarded


@pytest.mark.asyncio
async def test_account_favorites_parsing(monkeypatch: pytest.MonkeyPatch) -> None:
    from deezy_api import deezer_auth as da

    class FakeAuth:
        async def party_query(self, query: str, variables: object = None) -> dict[str, object]:
            return {
                "me": {
                    "favorites": {
                        "artists": {
                            "edges": [
                                {"node": {"id": "27", "name": "Daft Punk"}},
                                {"node": {"id": None, "name": "Angèle"}},
                                {"node": {"name": ""}},
                            ]
                        }
                    }
                }
            }

    monkeypatch.setattr(taste_service, "deezer_auth", lambda: FakeAuth())
    monkeypatch.setattr(taste_service, "_favorites_cache", None)
    refs = await taste_service.account_favorite_artists()
    assert [(r.id, r.name) for r in refs] == [(27, "Daft Punk"), (None, "Angèle")]
    assert da.DeezerError  # import utilisé


def test_reachable_url_falls_back_to_lan(monkeypatch: pytest.MonkeyPatch) -> None:
    """Scène sur localhost:3000 (Deezer) : le QR doit quand même viser une adresse joignable."""
    from deezy_api.settings import Settings

    s = Settings(public_url="", edge_port=8080)
    monkeypatch.setattr(Settings, "tunnel_url", lambda self: None)
    monkeypatch.setattr(Settings, "lan_url", lambda self: "http://192.168.1.20:8080")
    assert s.reachable_url() == "http://192.168.1.20:8080"
    monkeypatch.setattr(Settings, "tunnel_url", lambda self: "https://x.trycloudflare.com")
    assert s.reachable_url() == "https://x.trycloudflare.com"
    assert Settings(public_url="https://deezy.example").reachable_url() == "https://deezy.example"


def test_stale_tunnel_file_is_ignored(monkeypatch: pytest.MonkeyPatch, tmp_path: Any) -> None:
    """Tunnel arrêté : data/.tunnel_url reste, mais son nom ne se résout plus → repli réseau local."""
    import socket

    from deezy_api import settings as st

    (tmp_path / ".tunnel_url").write_text(
        "https://dead-tunnel.trycloudflare.com\n", encoding="utf-8"
    )
    monkeypatch.setattr(st, "DATA_DIR", tmp_path)
    monkeypatch.setattr(st, "_resolved", {})

    def no_dns(*_a: Any, **_k: Any) -> Any:
        raise socket.gaierror("introuvable")

    monkeypatch.setattr(socket, "getaddrinfo", no_dns)
    monkeypatch.setattr(st.Settings, "lan_url", lambda self: "http://192.168.1.20:8081")
    s = st.Settings(public_url="")
    assert s.tunnel_url() is None
    assert s.reachable_url() == "http://192.168.1.20:8081"

    monkeypatch.setattr(st, "_resolved", {})
    monkeypatch.setattr(socket, "getaddrinfo", lambda *_a, **_k: [("ok",)])
    assert s.tunnel_url() == "https://dead-tunnel.trycloudflare.com"
