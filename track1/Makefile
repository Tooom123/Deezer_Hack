# Deezy — commandes de développement (à lancer dans WSL / Linux / macOS)
SHELL := /bin/bash
export PATH := $(HOME)/.local/bin:$(PATH)

API := apps/api
WEB := apps/web

.PHONY: help install dev api web edge test test-api test-web e2e lint fmt gen-protocol precompute tunnel certs https clean

help:
	@echo "make install       installe les dépendances (uv + pnpm)"
	@echo "make dev           lance API (:8000) + web (:3000) + proxy unique (:8080) — ouvrir http://localhost:8080"
	@echo "make test          pytest + vitest"
	@echo "make e2e           test Playwright de bout en bout (lance ses propres serveurs)"
	@echo "make lint          ruff + mypy + eslint + tsc + prettier"
	@echo "make fmt           formate tout le code"
	@echo "make gen-protocol  régénère le JSON Schema et les types TS du protocole"
	@echo "make precompute    remplit data/cache depuis l'API publique Deezer + librosa"
	@echo "make tunnel        URL HTTPS publique (cloudflared) pour les téléphones"
	@echo "make certs         certificats locaux (mkcert) pour le réseau local"

# Jeton du registre privé du SDK Deezer, lu dans .env (jamais affiché)
JFROG_TOKEN ?= $(shell grep -E '^JFROG_TOKEN=' .env 2>/dev/null | cut -d= -f2-)
export JFROG_TOKEN

install:
	cd $(API) && uv sync
	pnpm install

dev:
	pnpm exec concurrently -k -n api,web,edge -c magenta,cyan,yellow \
		"cd $(API) && uv run uvicorn deezy_api.main:app --reload --host 0.0.0.0 --port 8000" \
		"pnpm --filter web dev" \
		"node scripts/edge-proxy.mjs"

api:
	cd $(API) && uv run uvicorn deezy_api.main:app --reload --host 0.0.0.0 --port 8000

web:
	pnpm --filter web dev

edge:
	node scripts/edge-proxy.mjs

test: test-api test-web

test-api:
	cd $(API) && uv run pytest -q

test-web:
	pnpm --filter web test

e2e:
	pnpm --filter web e2e

lint:
	cd $(API) && uv run ruff check . && uv run ruff format --check . && uv run mypy deezy_api
	pnpm --filter web lint
	pnpm --filter web typecheck
	pnpm exec prettier --check "apps/web/src/**/*.{ts,tsx,css}"

fmt:
	cd $(API) && uv run ruff check --fix . && uv run ruff format .
	pnpm exec prettier --write "apps/web/src/**/*.{ts,tsx,css}"

gen-protocol:
	cd $(API) && uv run python -m deezy_api.protocol_export ../../packages/protocol/schema.json
	node packages/protocol/gen.mjs

precompute:
	cd $(API) && uv run python -m deezy_api.precompute $(ARGS)

tunnel:
	bash scripts/tunnel.sh

certs:
	bash scripts/certs.sh

https:
	bash scripts/https-local.sh

clean:
	rm -rf $(WEB)/.next $(API)/.pytest_cache $(API)/.mypy_cache $(API)/.ruff_cache
