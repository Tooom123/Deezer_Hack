"""Connexion Deezer PKCE et relais Pipe (transport Deezer simulé, aucun réseau)."""

from __future__ import annotations

import base64
import hashlib
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from deezy_api import deezer_auth as da
from deezy_api.main import app


class FakeDeezer:
    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, Any], str | None]] = []
        self.challenge = ""
        self.n = 0

    async def __call__(
        self, url: str, body: dict[str, Any], token: str | None
    ) -> tuple[int, dict[str, Any]]:
        self.calls.append((url, body, token))
        if url == da.TOKEN_URL:
            if body["grant_type"] == "authorization_code":
                digest = hashlib.sha256(body["code_verifier"].encode()).digest()
                expected = base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
                if body["code"] != "good-code" or expected != self.challenge:
                    return 400, {"error": "invalid_grant"}
            self.n += 1
            return 200, {"access_token": f"jwt-{self.n}", "expires_in": 3600, "refresh_token": "r1"}
        if url == da.PIPE_URL:
            return 200, {"data": {"me": {"user": {"id": "42"}}}, "token_seen": token}
        raise AssertionError(url)


@pytest.fixture
def fake() -> FakeDeezer:
    f = FakeDeezer()
    da.reset_for_tests(da.DeezerAuth("client-test", "672323", transport=f))
    yield f
    da.reset_for_tests(None)


def _login(client: TestClient, fake: FakeDeezer) -> str:
    info = client.get("/api/deezer/session").json()
    assert info["authenticated"] is False and info["configured"] and info["appId"] == "672323"
    res = client.post(
        "/api/deezer/login",
        headers={"X-CSRF-Token": info["csrf"]},
        json={},
        follow_redirects=False,
    )
    assert res.status_code == 303
    loc = urlsplit(res.headers["location"])
    assert f"{loc.scheme}://{loc.netloc}{loc.path}" == da.AUTHORIZE_URL
    q = parse_qs(loc.query)
    assert q["redirect_uri"] == ["http://localhost:3000/callback"]
    assert q["scope"] == ["all"] and q["code_challenge_method"] == ["S256"]
    fake.challenge = q["code_challenge"][0]
    cb = client.get(
        f"/api/deezer/callback?state={q['state'][0]}&code=good-code", follow_redirects=False
    )
    assert cb.status_code == 303 and cb.headers["location"].startswith("/")
    info = client.get("/api/deezer/session").json()
    assert info["authenticated"] is True
    return str(info["csrf"])


def test_pkce_login_then_pipe_relay(fake: FakeDeezer) -> None:
    client = TestClient(app)
    csrf = _login(client, fake)
    res = client.post(
        "/api/deezer/pipe",
        headers={"X-CSRF-Token": csrf},
        json={"query": "query { me { user { id } } }"},
    )
    assert res.status_code == 200
    assert res.json()["data"]["me"]["user"]["id"] == "42"
    assert fake.calls[-1][2] == "jwt-1"  # le jeton part vers Pipe, jamais vers le navigateur
    tok = client.post("/api/deezer/token", headers={"X-CSRF-Token": csrf}, json={})
    assert tok.json() == {"access_token": "jwt-1"}


def test_csrf_and_session_required(fake: FakeDeezer) -> None:
    client = TestClient(app)
    csrf = _login(client, fake)
    assert client.post("/api/deezer/pipe", json={"query": "q"}).status_code == 403
    bad = client.post("/api/deezer/pipe", headers={"X-CSRF-Token": "x"}, json={"query": "q"})
    assert bad.status_code == 403
    other = TestClient(app)  # autre navigateur, sans cookie
    assert (
        other.post("/api/deezer/pipe", headers={"X-CSRF-Token": csrf}, json={"query": "q"})
    ).status_code == 403


def test_callback_rejects_wrong_state(fake: FakeDeezer) -> None:
    client = TestClient(app)
    info = client.get("/api/deezer/session").json()
    client.post(
        "/api/deezer/login", headers={"X-CSRF-Token": info["csrf"]}, json={}, follow_redirects=False
    )
    res = client.get("/api/deezer/callback?state=pirate&code=good-code", follow_redirects=False)
    assert res.status_code == 400
    assert not any(c[0] == da.TOKEN_URL for c in fake.calls)


def test_refresh_and_party_query(fake: FakeDeezer) -> None:
    import asyncio

    client = TestClient(app)
    csrf = _login(client, fake)
    assert client.post("/api/deezer/refresh", headers={"X-CSRF-Token": csrf}, json={}).json() == {
        "refreshed": True
    }
    assert fake.calls[-1][1]["grant_type"] == "refresh_token"
    data = asyncio.run(da.deezer_auth().party_query("query { me { user { id } } }"))
    assert data == {"me": {"user": {"id": "42"}}}


def test_party_query_without_login(fake: FakeDeezer) -> None:
    import asyncio

    assert asyncio.run(da.deezer_auth().party_query("query { x }")) is None


@pytest.mark.parametrize(
    ("url", "rng", "ok"),
    [
        ("https://cdnt-stream.dzcdn.net/media/1/abc_def.mp3?hdnea=sig", "", True),
        ("https://cdnt-stream.dzcdn.net/media/1/abc.mp3?hdnea=sig", "bytes=0-1023", True),
        (
            "https://f-cdnt-stream.dzcdn.net/media/1/1/4/c/d/39/4cd7.mp3?hdnea=exp=1~acl=x~hmac=y",
            "",
            True,
        ),
        ("https://x-cdnt-stream.dzcdn.net/media/1/abc.mp3?hdnea=sig", "", False),
        ("https://evil.example/media/1/abc.mp3?hdnea=sig", "", False),
        ("http://cdnt-stream.dzcdn.net/media/1/abc.mp3?hdnea=sig", "", False),
        ("https://cdnt-stream.dzcdn.net/media/1/abc.mp3", "", False),
        ("https://cdnt-stream.dzcdn.net/media/1/abc.mp3?hdnea=sig&x=1", "", False),
        ("https://cdnt-stream.dzcdn.net/media/1/abc.mp3?hdnea=sig", "bytes=9-3", False),
        ("https://cdnt-stream.dzcdn.net/media/../x.mp3?hdnea=sig", "", False),
    ],
)
def test_valid_media(url: str, rng: str, ok: bool) -> None:
    assert da.valid_media(url, rng) is ok


def test_track_duration_with_sdk_player() -> None:
    from deezy_api.adapters.catalog_base import Track
    from deezy_api.services.catalog import CatalogService
    from deezy_api.settings import get_settings

    t = Track(id=1, title="t", artist_id=1, artist_name="a", duration=245)
    base = get_settings()
    preview = CatalogService(base.model_copy(update={"player": "preview"}))
    assert preview.track_info(t).duration_ms == 30_000
    sdk = CatalogService(base.model_copy(update={"player": "sdk", "sdk_track_seconds": 90.0}))
    assert sdk.track_info(t).duration_ms == 90_000
    full = CatalogService(base.model_copy(update={"player": "sdk", "sdk_track_seconds": 0.0}))
    assert full.track_info(t).duration_ms == 245_000


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("/stage/ABCD?rendu=2d", "/stage/ABCD?rendu=2d"),
        ("https://evil.example", "/"),
        ("//evil.example", "/"),
        ("/stage/<script>", "/"),
        (None, "/"),
    ],
)
def test_safe_return_path(value: object, expected: str) -> None:
    assert da.safe_return_path(value) == expected


def test_sessions_survive_restart(tmp_path: Any) -> None:
    """Un redémarrage de l'API (--reload) ne doit pas forcer à se reconnecter à Deezer."""
    import asyncio
    import stat

    store = tmp_path / "secrets" / "deezer_sessions.json"
    fake = FakeDeezer()
    a = da.DeezerAuth("client-test", "1", transport=fake, store=store)
    sid, sess, _ = a.get_or_create(None)
    url = a.login_url(sess)
    fake.challenge = parse_qs(urlsplit(url).query)["code_challenge"][0]
    state = parse_qs(urlsplit(url).query)["state"][0]
    asyncio.run(a.callback(sess, state, "good-code"))
    import os

    if os.name == "posix":  # Windows n'a pas de droits 0600 (mode lu : 0o666)
        assert stat.S_IMODE(store.stat().st_mode) == 0o600
    b = da.DeezerAuth("client-test", "1", transport=fake, store=store)  # « redémarrage »
    assert sid in b.sessions and b.sessions[sid].tokens is not None
    assert b.sessions[sid].csrf == sess.csrf
    assert asyncio.run(b.party_query("query { me { user { id } } }")) == {
        "me": {"user": {"id": "42"}}
    }
