"""Récap « Wrapped » : top 3 des genres et podium des invités les plus impliqués."""

from __future__ import annotations

from deezy_api import protocol as P
from deezy_api.adapters.catalog_base import Artist
from deezy_api.party import Guest, Party
from deezy_api.services.catalog import catalog
from deezy_api.services.replay import ReplayService, _TrackStat


def _track(tid: int, artist_id: int, artist: str) -> P.TrackInfo:
    return P.TrackInfo(
        id=tid, title=f"t{tid}", artist=artist, artist_id=artist_id, audio_url=f"/a/{tid}"
    )


def test_top_genres_weighted_by_time_played() -> None:
    cat = catalog()
    cat.db.add_artist(Artist(id=9001, name="Testeur Pop", genre="pop"))
    cat.db.add_artist(Artist(id=9002, name="Testeur Rap", genre="rap"))
    cat.db.add_artist(Artist(id=9003, name="Testeur Electro", genre="electro"))
    cat.db.add_artist(Artist(id=9004, name="Testeur Jazz", genre="jazz"))
    svc = ReplayService(Party("7001"))
    svc.tracks = [
        _TrackStat(track=_track(1, 9001, "Testeur Pop"), started_at=0, samples=50),
        _TrackStat(track=_track(2, 9002, "Testeur Rap"), started_at=0, samples=30),
        _TrackStat(track=_track(3, 9001, "Testeur Pop"), started_at=0, samples=10),
        _TrackStat(track=_track(4, 9003, "Testeur Electro"), started_at=0, samples=8),
        _TrackStat(track=_track(5, 9004, "Testeur Jazz"), started_at=0, samples=2),
    ]
    top = svc.top_genres()
    assert [g["genre"] for g in top] == ["pop", "rap", "electro"]
    assert top[0] == {"genre": "pop", "label": "Pop", "share": 60}
    assert top[2]["label"] == "Électro"


def test_podium_top3_with_deezy() -> None:
    party = Party("7002")
    svc = ReplayService(party)
    for gid, name, sync, energy in [
        ("a", "Inès", 0.9, 0.8),
        ("b", "Lucas", 0.5, 0.4),
        ("c", "Camila", 0.7, 0.9),
        ("d", "Yanis", 0.2, 0.1),
    ]:
        party.guests[gid] = Guest(public=P.GuestPublic(id=gid, name=name))
        svc.guest_sync_sum[gid], svc.guest_sync_n[gid] = sync * 10, 10
        svc.guest_energy_sum[gid], svc.guest_energy_n[gid] = energy * 10, 10
    party.guests["e"] = Guest(public=P.GuestPublic(id="e", name="Sans capteur"))
    podium = svc.podium()
    assert [p["name"] for p in podium] == ["Inès", "Camila", "Lucas"]
    assert [p["rank"] for p in podium] == [1, 2, 3]
    assert podium[0]["score"] == 85 and podium[0]["primary"]
    summary = svc.build_summary("7002-test")
    assert summary["podium"][0]["name"] == "Inès" and "topGenres" in summary
