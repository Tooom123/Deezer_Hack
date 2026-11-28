"""Playlist « Notre soirée » enregistrée sur le compte Deezer de la Scène (GraphQL Pipe).

Mutations vérifiées par introspection le 28/11 :
- ``createPlaylist(input: {title, description, isPrivate, isCollaborative})`` → ``{ playlist { id } }``
- ``addTracksToPlaylist(input: {playlistId, trackIds: [String!]!})`` → union
  ``PlaylistAddTracksOutput { addedTrackIds … }`` | ``PlaylistAddTracksError { isNotAllowed }``
"""

from __future__ import annotations

from typing import Any

import structlog

from ..deezer_auth import DeezerError, deezer_auth

log = structlog.get_logger()

CREATE = """mutation CreatePlaylist($input: PlaylistCreateMutationInput!) {
  createPlaylist(input: $input) { playlist { id } }
}"""

ADD_TRACKS = """mutation AddTracks($input: PlaylistAddTracksMutationInput!) {
  addTracksToPlaylist(input: $input) {
    __typename
    ... on PlaylistAddTracksOutput { addedTrackIds }
    ... on PlaylistAddTracksError { isNotAllowed }
  }
}"""

DELETE = """mutation DeletePlaylist($input: PlaylistDeleteMutationInput!) {
  deletePlaylist(input: $input) { deleteStatus }
}"""


class PlaylistError(RuntimeError):
    pass


def playlist_url(playlist_id: str) -> str:
    return f"https://www.deezer.com/playlist/{playlist_id}"


async def save_party_playlist(
    title: str, description: str, track_ids: list[int], *, private: bool = False
) -> dict[str, Any]:
    """Crée la playlist et y ajoute les titres ; renvoie ``{id, url, added}``."""
    auth = deezer_auth()
    if auth.party_session() is None:
        raise PlaylistError("Connectez Deezer sur la Scène pour enregistrer la playlist.")
    ids = list(dict.fromkeys(str(t) for t in track_ids if t))[:200]
    if not ids:
        raise PlaylistError("Aucun titre joué pendant la soirée.")
    try:
        created = await auth.party_query(
            CREATE,
            {
                "input": {
                    "title": title[:100],
                    "description": description[:500],
                    "isPrivate": private,
                    "isCollaborative": False,
                }
            },
        )
        playlist_id = (((created or {}).get("createPlaylist") or {}).get("playlist") or {}).get(
            "id"
        )
        if not playlist_id:
            raise PlaylistError("Deezer n'a pas créé la playlist.")
        added = await auth.party_query(
            ADD_TRACKS, {"input": {"playlistId": str(playlist_id), "trackIds": ids}}
        )
    except DeezerError as exc:
        raise PlaylistError(f"Deezer indisponible ({exc.code}).") from exc
    result = (added or {}).get("addTracksToPlaylist") or {}
    if result.get("__typename") == "PlaylistAddTracksError":
        raise PlaylistError("Deezer refuse l'ajout des titres à la playlist.")
    count = len(result.get("addedTrackIds") or [])
    log.info("deezer.playlist_created", tracks=count)
    return {"id": str(playlist_id), "url": playlist_url(str(playlist_id)), "added": count}


async def delete_playlist(playlist_id: str) -> bool:
    data = await deezer_auth().party_query(DELETE, {"input": {"playlistId": playlist_id}})
    return bool(((data or {}).get("deletePlaylist") or {}).get("deleteStatus"))
