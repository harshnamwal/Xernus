SHELL := /bin/zsh
export PATH := /opt/homebrew/bin:$(PATH)

PNPM := $(shell PATH="/opt/homebrew/bin:$$PATH" command -v pnpm 2>/dev/null)
UV := $(shell PATH="/opt/homebrew/bin:$$PATH" command -v uv 2>/dev/null)
PYTHON_312 := $(shell command -v python3.12 2>/dev/null || echo "/opt/homebrew/opt/python@3.12/bin/python3.12")
VENV_PY := pipeline/.venv/bin/python

.PHONY: setup data test dev build deploy all

setup:
	@command -v pnpm >/dev/null 2>&1 || (echo "Installing pnpm..." && brew install pnpm)
	@command -v uv >/dev/null 2>&1 || (echo "Installing uv..." && brew install uv)
	@if [ ! -f .env ]; then cp .env.example .env; echo "Created .env from .env.example"; fi
	@pnpm install --frozen-lockfile || pnpm install
	@if [ ! -x $(VENV_PY) ]; then uv venv pipeline/.venv --python $(PYTHON_312); fi
	@uv pip install --python $(VENV_PY) -r pipeline/requirements.txt
	@pnpm exec playwright install chromium
	@if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then \
		echo "Starting PostgreSQL 16 via Docker Compose..."; \
		docker compose up -d postgres; \
		for i in $$(seq 1 30); do \
			if docker compose exec -T postgres pg_isready -U josaa -d josaa_finder >/dev/null 2>&1; then break; fi; \
			sleep 1; \
		done; \
	elif command -v pg_isready >/dev/null 2>&1 || [ -x /opt/homebrew/opt/postgresql@16/bin/pg_isready ]; then \
		export PATH="/opt/homebrew/opt/postgresql@16/bin:$$PATH"; \
		if ! pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then \
			echo "Starting local Homebrew PostgreSQL 16..."; \
			brew services start postgresql@16 || pg_ctl -D /opt/homebrew/var/postgresql@16 start; \
			for i in $$(seq 1 20); do \
				if pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then break; fi; \
				sleep 1; \
			done; \
		fi; \
		psql -h 127.0.0.1 -d postgres -tc "SELECT 1 FROM pg_roles WHERE rolname='josaa'" | grep -q 1 || \
			psql -h 127.0.0.1 -d postgres -c "CREATE USER josaa WITH PASSWORD 'josaa_local_pass' CREATEDB;"; \
		psql -h 127.0.0.1 -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='josaa_finder'" | grep -q 1 || \
			psql -h 127.0.0.1 -d postgres -c "CREATE DATABASE josaa_finder OWNER josaa;"; \
	else \
		echo "Error: Neither Docker daemon nor PostgreSQL 16 found." >&2; exit 1; \
	fi
	@pnpm db:generate
	@pnpm db:migrate

data:
	@$(VENV_PY) -m pipeline.fetch_josaa
	@$(VENV_PY) -m pipeline.parse_cutoffs
	@$(VENV_PY) -m pipeline.normalize
	@$(VENV_PY) -m pipeline.validate
	@$(VENV_PY) -m pipeline.load

test:
	@pnpm lint
	@pnpm typecheck
	@pnpm test
	@pipeline/.venv/bin/ruff check pipeline/
	@pipeline/.venv/bin/mypy --config-file pipeline/pyproject.toml pipeline/
	@pipeline/.venv/bin/pytest pipeline/tests/
	@pnpm build
	@pnpm test:e2e

dev:
	@pnpm dev -p 3000

build:
	@pnpm db:generate
	@pnpm build

deploy: test
	@if [ -n "$$VERCEL_TOKEN" ] && command -v vercel >/dev/null 2>&1; then \
		vercel deploy --prod --yes --token "$$VERCEL_TOKEN"; \
	elif [ -n "$$VERCEL_TOKEN" ]; then \
		pnpm dlx vercel deploy --prod --yes --token "$$VERCEL_TOKEN"; \
	elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then \
		docker build -t josaa-finder:latest .; \
		echo "VERCEL_TOKEN unset. Built Docker image josaa-finder:latest."; \
		echo "Run locally: docker run --rm -p 3000:3000 --env-file .env josaa-finder:latest"; \
	else \
		echo "VERCEL_TOKEN unset and Docker daemon unavailable. Skipping remote deploy."; \
		echo "When ready to deploy with Docker: docker build -t josaa-finder:latest . && docker run --rm -p 3000:3000 --env-file .env josaa-finder:latest"; \
	fi

all: setup data test build
