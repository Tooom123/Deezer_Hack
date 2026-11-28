"""Connexion Deezer (Authorization Code + PKCE) et relais Pipe / CDN pour le SDK web.

Repris du kit officiel Unaite × Deezer (sample TypeScript, ``src/app.ts`` et ``src/media.ts``),
porté en FastAPI :

- ``POST /api/deezer/login`` → redirection vers ``oauth.deezer.com/authorize`` (PKCE S256,
  ``scope=all``) ; ``GET /callback`` (réécrit par Next vers ``/api/deezer/callback``) échange le
  code. Les jetons restent **côté serveur** (session en mémoire, cookie HttpOnly).
- ``POST /api/deezer/token`` : jeton d'accès pour ``DeezerPlayer.init({getToken})``.
- ``POST /api/deezer/pipe`` : relais GraphQL vers ``pipe.deezer.com/api`` (évite le CORS).
- ``POST /api/deezer/media`` : relais des MP3 signés ``cdnt-stream.dzcdn.net`` (CORS absent).
- Toutes les requêtes POST exigent le cookie de session et l'en-tête ``X-CSRF-Token``.

Contrainte Deezer : le callback enregistré est exactement ``http://localhost:3000/callback`` ;
la Scène doit donc être ouverte sur ``http://localhost:3000`` pour se connecter.
Ne jamais journaliser un jeton, un code ou une URL signée.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlsplit

import httpx
import structlog
from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse

from .settings import DATA_DIR, get_settings

log = structlog.get_logger()

AUTHORIZE_URL = "https://oauth.deezer.com/authorize"
TOKEN_URL = "https://oauth.deezer.com/token"
PIPE_URL = "https://pipe.deezer.com/api"
ORIGIN = "http://localhost:3000"
CALLBACK_URL = f"{ORIGIN}/callback"
# Sessions connectées survivant au redémarrage de l'API (--reload, crash) : fichier 0600, hors git
SESSIONS_FILE = DATA_DIR / "secrets" / "deezer_sessions.json"
COOKIE = "deezy_deezer"
SESSION_TTL_S = 12 * 3600
MAX_BODY = 65_536
MAX_UPSTREAM = 2 * 1024 * 1024
MAX_MEDIA = 32 * 1024 * 1024

Transport = Callable[[str, dict[str, Any], str | None], Awaitable[tuple[int, dict[str, Any]]]]


@dataclass
class Tokens:
    access: str
    expires_at: float
    refresh: str | None = None


@dataclass
class DeezerSession:
    csrf: str
    deadline: float
    generation: int = 0
    pending: tuple[str, str, float] | None = None  # (state, verifier, expires)
    tokens: Tokens | None = None
    last_login: float = 0.0
    return_to: str = "/"
    # session d'un invité (ses goûts) : jamais utilisée pour la musique de la soirée
    guest: bool = False
    lock: Any = field(default=None, repr=False)


class DeezerError(Exception):
    def __init__(self, status: int, code: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code


async def http_transport(
    url: str, body: dict[str, Any], token: str | None
) -> tuple[int, dict[str, Any]]:
    """POST JSON vers une destination fixe (oauth ou pipe), sans suivre de redirection."""
    if url not in (TOKEN_URL, PIPE_URL):
        raise DeezerError(502, "invalid_upstream")
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    async with httpx.AsyncClient(timeout=20.0, follow_redirects=False) as client:
        res = await client.post(url, json=body, headers=headers)
    if len(res.content) > MAX_UPSTREAM:
        raise DeezerError(502, "upstream_too_large")
    try:
        data = res.json()
    except ValueError as exc:
        raise DeezerError(502, "invalid_upstream") from exc
    if not isinstance(data, dict):
        raise DeezerError(502, "invalid_upstream")
    return res.status_code, data


# Hôtes du CDN audio officiel (« f-cdnt-stream » observé en test réel le 28/11, absent du kit)
CDN_HOSTS = ("cdnt-stream.dzcdn.net", "f-cdnt-stream.dzcdn.net")
_MEDIA_PATH = re.compile(r"^/media/[A-Za-z0-9/_-]+\.mp3$")
_RANGE = re.compile(r"^bytes=\d{1,12}-\d{0,12}$")


def valid_media(url: Any, rng: Any = "") -> bool:
    """URL MP3 signée du CDN officiel uniquement (même règle que le kit)."""
    if not isinstance(url, str) or len(url) > 8192 or not isinstance(rng, str):
        return False
    if rng:
        if not _RANGE.match(rng):
            return False
        a, b = rng[6:].split("-")
        if b and int(b) < int(a):
            return False
    try:
        u = urlsplit(url)
    except ValueError:
        return False
    if u.scheme != "https" or u.netloc not in CDN_HOSTS or u.fragment:
        return False
    if not _MEDIA_PATH.match(u.path):
        return False
    params = [p.split("=", 1) for p in u.query.split("&") if p]
    return (
        len(params) == 1 and params[0][0] == "hdnea" and len(params[0]) == 2 and bool(params[0][1])
    )


class DeezerAuth:
    """Sessions Deezer en mémoire (une par navigateur) ; la plus récente sert au serveur."""

    def __init__(
        self,
        client_id: str,
        app_id: str = "",
        *,
        transport: Transport | None = None,
        now: Callable[[], float] = time.time,
        store: Path | None = None,
    ) -> None:
        self.client_id = client_id
        self.app_id = app_id
        self.transport = transport or http_transport
        self.now = now
        self.sessions: dict[str, DeezerSession] = {}
        self.store = store  # fichier de persistance (None = mémoire seule, cas des tests)
        self.load()

    # ------------------------------------------------------------ persistance
    def load(self) -> None:
        """Recharge les sessions connectées (jetons) enregistrées avant un redémarrage."""
        if self.store is None:
            return
        try:
            raw = json.loads(self.store.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        now = self.now()
        for sid, s in (raw.get("sessions") or {}).items():
            tok = s.get("tokens") or {}
            if float(s.get("deadline", 0)) < now or not tok.get("access"):
                continue
            self.sessions[str(sid)] = DeezerSession(
                csrf=str(s["csrf"]),
                deadline=float(s["deadline"]),
                tokens=Tokens(
                    access=str(tok["access"]),
                    expires_at=float(tok.get("expires_at", 0)),
                    refresh=tok.get("refresh"),
                ),
                last_login=float(s.get("last_login", 0)),
                guest=bool(s.get("guest", False)),
            )
        if self.sessions:
            log.info("deezer.sessions_restored", count=len(self.sessions))

    def save(self) -> None:
        if self.store is None:
            return
        data = {
            "sessions": {
                sid: {
                    "csrf": s.csrf,
                    "deadline": s.deadline,
                    "last_login": s.last_login,
                    "guest": s.guest,
                    "tokens": {
                        "access": s.tokens.access,
                        "expires_at": s.tokens.expires_at,
                        "refresh": s.tokens.refresh,
                    },
                }
                for sid, s in self.sessions.items()
                if s.tokens is not None
            }
        }
        try:
            self.store.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.store.with_suffix(".tmp")
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh)
            os.replace(tmp, self.store)
        except OSError as exc:
            log.warning("deezer.sessions_save_failed", error=type(exc).__name__)

    @property
    def configured(self) -> bool:
        return bool(self.client_id)

    # ------------------------------------------------------------ sessions
    def get_or_create(self, sid: str | None) -> tuple[str, DeezerSession, bool]:
        now = self.now()
        for k in [k for k, s in self.sessions.items() if s.deadline < now]:
            self.sessions.pop(k, None)
        if sid and sid in self.sessions:
            return sid, self.sessions[sid], False
        if len(self.sessions) >= 200:
            raise DeezerError(503, "session_limit")
        sid = secrets.token_urlsafe(32)
        sess = DeezerSession(csrf=secrets.token_urlsafe(32), deadline=now + SESSION_TTL_S)
        self.sessions[sid] = sess
        return sid, sess, True

    def check_csrf(self, sess: DeezerSession, csrf: str | None) -> None:
        if not csrf or not hmac.compare_digest(csrf, sess.csrf):
            raise DeezerError(403, "forbidden")

    def party_session(self) -> DeezerSession | None:
        """Dernière session connectée (le laptop de la Scène) pour les appels serveur."""
        live = [
            s
            for s in self.sessions.values()
            if s.tokens and s.deadline >= self.now() and not s.guest
        ]
        return max(live, key=lambda s: s.last_login) if live else None

    # ------------------------------------------------------------ OAuth
    def login_url(self, sess: DeezerSession) -> str:
        if not self.configured:
            raise DeezerError(503, "configure_client_id")
        verifier = secrets.token_urlsafe(48)
        state = secrets.token_urlsafe(32)
        sess.generation += 1
        sess.pending = (state, verifier, self.now() + 600)
        sess.tokens = None
        challenge = (
            base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            .rstrip(b"=")
            .decode()
        )
        query = {
            "client_id": self.client_id,
            "response_type": "code",
            "scope": "all",
            "redirect_uri": CALLBACK_URL,
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        return f"{AUTHORIZE_URL}?{urlencode(query)}"

    def _accept(self, sess: DeezerSession, status: int, data: dict[str, Any]) -> None:
        access = data.get("access_token")
        try:
            expires_in = float(data.get("expires_in", 0))
        except (TypeError, ValueError):
            expires_in = 0
        if status != 200 or not isinstance(access, str) or not access or expires_in <= 0:
            sess.tokens = None
            raise DeezerError(401, "login_required")
        refresh = data.get("refresh_token") or (sess.tokens.refresh if sess.tokens else None)
        sess.tokens = Tokens(access=access, expires_at=self.now() + expires_in, refresh=refresh)
        sess.last_login = self.now()
        self.save()

    async def callback(self, sess: DeezerSession, state: str | None, code: str | None) -> None:
        pending = sess.pending
        if (
            pending is None
            or pending[2] < self.now()
            or not state
            or not hmac.compare_digest(state, pending[0])
            or not code
            or len(code) > 4096
        ):
            raise DeezerError(400, "invalid_callback")
        sess.pending = None  # usage unique, avant tout appel asynchrone
        generation = sess.generation
        status, data = await self.transport(
            TOKEN_URL,
            {
                "grant_type": "authorization_code",
                "client_id": self.client_id,
                "code": code,
                "code_verifier": pending[1],
                "redirect_uri": CALLBACK_URL,
            },
            None,
        )
        if sess.generation != generation:
            raise DeezerError(400, "invalid_callback")
        self._accept(sess, status, data)
        sess.csrf = secrets.token_urlsafe(32)
        self.save()

    async def access_token(self, sess: DeezerSession, force: bool = False) -> str:
        if sess.tokens is None or sess.deadline < self.now():
            raise DeezerError(401, "login_required")
        if force or sess.tokens.expires_at <= self.now() + 30:
            if not sess.tokens.refresh:
                sess.tokens = None
                raise DeezerError(401, "refresh_failed")
            generation = sess.generation
            try:
                status, data = await self.transport(
                    TOKEN_URL,
                    {
                        "grant_type": "refresh_token",
                        "client_id": self.client_id,
                        "refresh_token": sess.tokens.refresh,
                    },
                    None,
                )
                if sess.generation != generation:
                    raise DeezerError(401, "refresh_failed")
                self._accept(sess, status, data)
            except DeezerError:
                sess.tokens = None
                raise DeezerError(401, "refresh_failed") from None
        assert sess.tokens is not None
        return sess.tokens.access

    async def pipe(
        self, sess: DeezerSession, query: str, variables: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        token = await self.access_token(sess)
        body: dict[str, Any] = {"query": query}
        if variables:
            body["variables"] = variables
        status, data = await self.transport(PIPE_URL, body, token)
        if status != 200:
            raise DeezerError(502, "upstream_failed")
        return data

    async def party_query(
        self, query: str, variables: dict[str, Any] | None = None
    ) -> dict[str, Any] | None:
        """GraphQL côté serveur avec le compte de la Scène ; None si personne n'est connecté."""
        sess = self.party_session()
        if sess is None:
            return None
        data = await self.pipe(sess, query, variables)
        if data.get("errors"):
            log.warning("deezer.graphql_errors", count=len(data["errors"]))
        return data.get("data") if isinstance(data.get("data"), dict) else None


_auth: DeezerAuth | None = None


def deezer_auth() -> DeezerAuth:
    global _auth
    if _auth is None:
        s = get_settings()
        _auth = DeezerAuth(s.deezer_client_id, s.deezer_app_id, store=SESSIONS_FILE)
    return _auth


# ------------------------------------------------------------------ routes
router = APIRouter(prefix="/api/deezer")


def _error(exc: DeezerError) -> JSONResponse:
    return JSONResponse(
        {"error": exc.code}, status_code=exc.status, headers={"Cache-Control": "no-store"}
    )


def _set_cookie(res: Response, sid: str) -> None:
    res.set_cookie(COOKIE, sid, max_age=SESSION_TTL_S, httponly=True, samesite="lax", path="/")


def _session(request: Request) -> tuple[str, DeezerSession]:
    sid = request.cookies.get(COOKIE)
    auth = deezer_auth()
    if not sid or sid not in auth.sessions:
        raise DeezerError(403, "forbidden")
    return sid, auth.sessions[sid]


async def _json_body(request: Request) -> dict[str, Any]:
    raw = await request.body()
    if len(raw) > MAX_BODY:
        raise DeezerError(413, "body_too_large")
    ctype = request.headers.get("content-type", "")
    try:
        if ctype.startswith("application/x-www-form-urlencoded"):
            from urllib.parse import parse_qsl

            return dict(parse_qsl(raw.decode()))
        import json

        data = json.loads(raw or b"{}")
    except ValueError as exc:
        raise DeezerError(400, "invalid_json") from exc
    if not isinstance(data, dict):
        raise DeezerError(400, "invalid_json")
    return data


_RETURN = re.compile(r"^/[A-Za-z0-9/_\-]*(?:\?[A-Za-z0-9=&_\-]*)?$")


def safe_return_path(value: Any) -> str:
    """Chemin local uniquement (pas d'URL externe, pas de « // ») pour revenir après connexion."""
    if (
        isinstance(value, str)
        and len(value) <= 200
        and _RETURN.match(value)
        and not value.startswith("//")
    ):
        return value
    return "/"


@router.get("/session")
async def session_info(request: Request) -> Response:
    auth = deezer_auth()
    try:
        sid, sess, created = auth.get_or_create(request.cookies.get(COOKIE))
    except DeezerError as exc:
        return _error(exc)
    res = JSONResponse(
        {
            "authenticated": sess.tokens is not None,
            "csrf": sess.csrf,
            "appId": auth.app_id,
            "configured": auth.configured,
            "expiresAt": int(sess.tokens.expires_at * 1000) if sess.tokens else None,
            "origin": ORIGIN,
        },
        headers={"Cache-Control": "no-store"},
    )
    if created:
        _set_cookie(res, sid)
    return res


@router.post("/login")
async def login(request: Request) -> Response:
    try:
        _sid, sess = _session(request)
        body = await _json_body(request)
        deezer_auth().check_csrf(sess, request.headers.get("x-csrf-token") or body.get("csrf"))
        url = deezer_auth().login_url(sess)
        sess.return_to = safe_return_path(body.get("return"))
        sess.guest = body.get("role") == "guest"
    except DeezerError as exc:
        return _error(exc)
    return RedirectResponse(url, status_code=303)


@router.get("/callback")
async def callback(request: Request, state: str | None = None, code: str | None = None) -> Response:
    auth = deezer_auth()
    try:
        sid, sess = _session(request)
        if (
            len(request.query_params.getlist("state")) != 1
            or len(request.query_params.getlist("code")) != 1
        ):
            raise DeezerError(400, "invalid_callback")
        await auth.callback(sess, state, code)
    except DeezerError as exc:
        return _error(exc)
    # Nouvel identifiant de session après connexion (fixation de session)
    auth.sessions.pop(sid, None)
    new_sid = secrets.token_urlsafe(32)
    auth.sessions[new_sid] = sess
    auth.save()
    sep = "&" if "?" in sess.return_to else "?"
    res = RedirectResponse(f"{sess.return_to}{sep}deezer=connected", status_code=303)
    res.headers["Referrer-Policy"] = "no-referrer"
    _set_cookie(res, new_sid)
    log.info("deezer.connected")
    return res


GUEST_FAVORITES_QUERY = (
    "query Favorites { me { favorites { artists(first: 30) { edges { node { id name "
    "picture { urls(pictureRequest: {width: 120, height: 120}) } } } } } } }"
)


@router.get("/favorites")
async def favorites(request: Request) -> Response:
    """Artistes favoris du compte Deezer connecté dans ce navigateur (un invité, ses goûts)."""
    try:
        _sid, sess = _session(request)
        if sess.tokens is None:
            raise DeezerError(401, "login_required")
        data = await deezer_auth().pipe(sess, GUEST_FAVORITES_QUERY)
        if data.get("errors"):
            # schéma sans images : on redemande juste les noms
            data = await deezer_auth().pipe(
                sess,
                "query Favorites { me { favorites { artists { edges { node { id name } } } } } }",
            )
    except DeezerError as exc:
        return _error(exc)
    edges = (((data.get("data") or {}).get("me") or {}).get("favorites") or {}).get("artists") or {}
    out: list[dict[str, Any]] = []
    for e in edges.get("edges") or []:
        node = (e or {}).get("node") or {}
        name = str(node.get("name") or "").strip()
        if not name:
            continue
        urls = ((node.get("picture") or {}).get("urls")) or []
        try:
            aid: int | None = int(str(node.get("id")))
        except ValueError:
            aid = None
        out.append({"id": aid, "name": name, "picture": urls[0] if urls else None})
    return JSONResponse(out[:30])


async def _authed(request: Request) -> tuple[DeezerSession, dict[str, Any]]:
    _sid, sess = _session(request)
    body = await _json_body(request)
    deezer_auth().check_csrf(sess, request.headers.get("x-csrf-token") or body.get("csrf"))
    return sess, body


@router.post("/token")
async def token(request: Request) -> Response:
    try:
        sess, _ = await _authed(request)
        access = await deezer_auth().access_token(sess)
    except DeezerError as exc:
        return _error(exc)
    return JSONResponse({"access_token": access}, headers={"Cache-Control": "no-store"})


@router.post("/refresh")
async def refresh(request: Request) -> Response:
    try:
        sess, _ = await _authed(request)
        await deezer_auth().access_token(sess, force=True)
    except DeezerError as exc:
        return _error(exc)
    return JSONResponse({"refreshed": True})


@router.post("/logout")
async def logout(request: Request) -> Response:
    try:
        sid, sess = _session(request)
        body = await _json_body(request)
        deezer_auth().check_csrf(sess, request.headers.get("x-csrf-token") or body.get("csrf"))
    except DeezerError as exc:
        return _error(exc)
    deezer_auth().sessions.pop(sid, None)
    deezer_auth().save()
    res = JSONResponse({"loggedOut": True})
    res.delete_cookie(COOKIE, path="/")
    return res


@router.post("/pipe")
async def pipe(request: Request) -> Response:
    try:
        sess, body = await _authed(request)
        query = body.get("query")
        variables = body.get("variables")
        if not isinstance(query, str) or not query.strip():
            raise DeezerError(400, "invalid_query")
        if variables is not None and not isinstance(variables, dict):
            raise DeezerError(400, "invalid_query")
        data = await deezer_auth().pipe(sess, query, variables or None)
    except DeezerError as exc:
        return _error(exc)
    return JSONResponse(data, headers={"Cache-Control": "no-store"})


@router.post("/media")
async def media(request: Request) -> Response:
    try:
        sess, body = await _authed(request)
        await deezer_auth().access_token(sess)  # session connectée obligatoire
        url, rng = body.get("url"), body.get("range") or ""
        if not valid_media(url, rng):
            raise DeezerError(400, "invalid_media")
        headers = {"Range": rng} if rng else {}
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=False) as client:
            r = await client.get(str(url), headers=headers)
        ctype = r.headers.get("content-type", "").split(";")[0]
        if r.status_code not in (200, 206) or ctype not in (
            "audio/mpeg",
            "audio/mp3",
            "application/octet-stream",
        ):
            raise DeezerError(502, "media_failed")
        if len(r.content) > MAX_MEDIA:
            raise DeezerError(502, "media_too_large")
    except DeezerError as exc:
        return _error(exc)
    out_headers = {"Cache-Control": "no-store"}
    crange = r.headers.get("content-range")
    if crange and re.match(r"^bytes \d+-\d+/\d+$", crange):
        out_headers["Content-Range"] = crange
    return Response(r.content, status_code=r.status_code, media_type=ctype, headers=out_headers)


def reset_for_tests(auth: DeezerAuth | None = None) -> None:
    global _auth
    _auth = auth
