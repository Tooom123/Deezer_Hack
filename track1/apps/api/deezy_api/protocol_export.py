"""Exporte le protocole en JSON Schema (consommé par packages/protocol/gen.mjs)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from pydantic.json_schema import models_json_schema

from .protocol import CLIENT_MESSAGES, PROTOCOL_VERSION, SERVER_MESSAGES, Msg


def build_schema() -> dict[str, Any]:
    models: list[type[Msg]] = list(
        dict.fromkeys([*CLIENT_MESSAGES.values(), *SERVER_MESSAGES.values()])
    )
    _, defs = models_json_schema(
        [(m, "serialization") for m in models],
        by_alias=True,
        ref_template="#/$defs/{model}",
    )
    all_defs: dict[str, Any] = defs.get("$defs", {})

    def required_of(model: type[Msg]) -> list[str]:
        schema = all_defs.get(model.__name__, {})
        return list(schema.get("required", []))

    return {
        "version": PROTOCOL_VERSION,
        "$defs": all_defs,
        "client": {k: m.__name__ for k, m in CLIENT_MESSAGES.items()},
        "server": {k: m.__name__ for k, m in SERVER_MESSAGES.items()},
        "required": {
            **{k: required_of(m) for k, m in CLIENT_MESSAGES.items()},
            **{k: required_of(m) for k, m in SERVER_MESSAGES.items()},
        },
    }


def main() -> None:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "schema.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps(build_schema(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"schéma écrit dans {out}")


if __name__ == "__main__":
    main()
