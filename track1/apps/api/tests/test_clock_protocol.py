from __future__ import annotations

import json
import random

import pytest
from fastapi.testclient import TestClient

from deezy_api import protocol as P
from deezy_api.services.clock import PingSample, estimate_offset


def _simulate_ping(true_offset: float, up: float, down: float, t0: float) -> PingSample:
    """Client à t0 (horloge client) ; le serveur a ``true_offset`` ms d'avance."""
    t1 = t0 + up + true_offset
    t2 = t1 + 0.3
    t3 = t2 - true_offset + down
    return PingSample(t0, t1, t2, t3)


def test_offset_symmetric_paths_is_exact() -> None:
    samples = [_simulate_ping(1234.0, 20, 20, 1000.0 + i * 50) for i in range(8)]
    est = estimate_offset(samples)
    assert est.offset_ms == pytest.approx(1234.0, abs=0.01)
    assert est.rtt_ms == pytest.approx(40.0, abs=0.01)


def test_offset_keeps_shortest_rtt_against_jitter() -> None:
    rng = random.Random(7)
    samples = []
    for i in range(8):
        jitter = rng.choice([0, 0, 0, 0, 180, 250, 400, 600])
        samples.append(_simulate_ping(-500.0, 15 + jitter, 15, 2000.0 + i * 100))
    est = estimate_offset(samples)
    # Les 4 meilleurs pings sont symétriques : l'erreur reste sous la milliseconde.
    assert est.offset_ms == pytest.approx(-500.0, abs=1.0)


def test_offset_requires_samples() -> None:
    with pytest.raises(ValueError):
        estimate_offset([])


def test_parse_client_validates() -> None:
    mtype, data = P.parse_client(
        json.dumps({"v": 1, "type": "clock.ping", "ts": 0, "data": {"t0": 12.5}})
    )
    assert mtype == "clock.ping" and isinstance(data, P.ClockPing) and data.t0 == 12.5
    with pytest.raises(P.ProtocolError) as e:
        P.parse_client({"v": 2, "type": "hello", "data": {}})
    assert e.value.code == "bad_version"
    with pytest.raises(P.ProtocolError) as e:
        P.parse_client({"v": 1, "type": "nope", "data": {}})
    assert e.value.code == "unknown_type"
    with pytest.raises(P.ProtocolError) as e:
        P.parse_client({"v": 1, "type": "sensor.hr", "data": {"bpm": "x"}})
    assert e.value.code == "bad_data"


def test_camel_case_on_the_wire() -> None:
    env = P.envelope("hello.ack", P.HelloAck(client_id="c", role="stage", server_ts=1), 1)
    assert env["data"]["clientId"] == "c" and env["data"]["serverTs"] == 1


def test_websocket_roundtrip() -> None:
    from deezy_api.main import app

    with TestClient(app) as client:
        code = client.post("/api/parties", json={}).json()["code"]
        assert len(code) == 4
        with client.websocket_connect(f"/ws/{code}?role=guest") as ws:
            ws.send_json(
                {"v": 1, "type": "hello", "ts": 0, "data": {"role": "guest", "name": "Inès"}}
            )
            seen: dict[str, dict] = {}
            while "state.snapshot" not in seen:
                msg = ws.receive_json()
                seen[msg["type"]] = msg
            ack = seen["hello.ack"]["data"]
            assert ack["guestId"]
            snap = seen["state.snapshot"]["data"]
            assert snap["party"]["code"] == code
            assert any(g["name"] == "Inès" for g in snap["guests"])
            ws.send_json({"v": 1, "type": "clock.ping", "ts": 0, "data": {"t0": 1.0}})
            while True:
                msg = ws.receive_json()
                if msg["type"] == "clock.pong":
                    assert msg["data"]["t0"] == 1.0 and msg["data"]["t2"] >= msg["data"]["t1"]
                    break
            ws.send_json({"v": 1, "type": "bogus", "ts": 0, "data": {}})
            while True:
                msg = ws.receive_json()
                if msg["type"] == "error":
                    assert msg["data"]["code"] == "unknown_type"
                    break


def test_unknown_party_rejected_for_guests() -> None:
    from deezy_api.main import app

    with TestClient(app) as client, client.websocket_connect("/ws/ZZZZ?role=guest") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "error" and msg["data"]["code"] == "no_party"
