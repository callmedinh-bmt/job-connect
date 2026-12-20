# JobConnect: lệnh chạy mọi chức năng. Gõ "make" để xem danh sách.
# Chạy được trên cmd, PowerShell, Git Bash, Linux, macOS (chỉ dùng docker, pnpm, node).
# Yêu cầu: make, pnpm, Node.js, Docker.
.DEFAULT_GOAL := help

COMPOSE      ?= docker compose
COMPOSE_TEST ?= docker compose -f docker-compose.test.yml -p jobconnect-test
K6_VERSION   ?= 1.0.0
K6_SCRIPT    ?= challenges.js
BASE_URL     ?= http://host.docker.internal:3000
EMAIL        ?= admin@school.local
NAME         ?= Quan tri vien
TEST_DB_URL  ?= postgres://jobconnect:jobconnect@localhost:5432/jobconnect_test

.PHONY: help setup env install docker-check
help:
	@echo Danh sach lenh: make ^<ten^>   (xem Makefile de biet them)
	@node -e "console.log(require('fs').readFileSync('Makefile','utf8').split('\n').filter(l=>l.startsWith('#:')).map(l=>l.slice(2)).join('\n'))"

#:  setup              Lan dau: tao .env va cai package
#:  build              Build image Docker, khong dung cache
#:  up                 Build lai image khong cache roi chay toan bo bang Docker, tu migrate + nap du lieu mau (web :3000, mail :8025, minio :9001)
#:  run                Giong up
#:  down               Dung container (giu du lieu)
#:  restart            Khoi dong lai web va worker
#:  logs               Xem log (make logs S=worker)
#:  ps                 Trang thai container
#:  infra              Chi chay postgres, redis, mailpit, minio
#:  dev                Chay web dev tren may (:3000)
#:  dev-worker         Chay worker tren may
#:  dev-all            Chay web va worker cung luc
#:  db-migrate         Chay migration
#:  db-generate        Sinh migration tu schema
#:  db-seed            Nap du lieu mau
#:  db-reset           XOA database dev roi migrate va seed lai
#:  db-shell           Mo psql
#:  redis-shell        Mo redis-cli
#:  school-admin       Tao tai khoan nha truong (EMAIL=.. NAME=..)
#:  model              Tai model embedding
#:  calibrate          Hieu chinh nguong cosine AI
#:  lint               ESLint
#:  typecheck          Kiem tra kieu TypeScript
#:  test               Unit test
#:  test-integration   Integration test (can Docker)
#:  test-ai            Test AI (can model)
#:  test-e2e           Playwright E2E
#:  check              lint + typecheck + test
#:  load-test          Chay k6 (K6_SCRIPT=..)
#:  build-web          Build Next.js tren may
#:  clean              Xoa .next va ket qua test
#:  nuke               Dung va XOA volume du lieu

# ---------- Môi trường ----------
setup: env install
env:
	@node -e "const f=require('fs');if(!f.existsSync('.env')){f.copyFileSync('.env.example','.env');console.log('Da tao .env, hay doi secret truoc khi deploy')}"
install:
	pnpm install --frozen-lockfile
docker-check:
	docker version --format "{{.Server.Version}}"

# ---------- Chạy bằng Docker (web, worker, postgres, redis, mailpit, minio) ----------
.PHONY: build up run restart down logs ps
build: docker-check
	$(COMPOSE) build --no-cache
# Migration chay trong entrypoint cua web; seed chay sau khi stack san sang (idempotent, chay lai khong nhan doi du lieu).
up: docker-check
	$(COMPOSE) build --no-cache
	$(COMPOSE) up -d --wait
	$(COMPOSE) exec -T -e NODE_ENV=development worker pnpm db:seed
run: up
restart:
	$(COMPOSE) restart web worker
down:
	$(COMPOSE) down
logs:
	$(COMPOSE) logs -f --tail=100 $(S)
ps:
	$(COMPOSE) ps

# ---------- Chạy dev trên máy (hạ tầng trong Docker) ----------
.PHONY: infra dev dev-worker dev-all dev-web-only
infra: docker-check
	$(COMPOSE) up -d postgres redis mailpit minio
dev: infra db-migrate
	pnpm dev
dev-worker:
	pnpm worker
dev-web-only:
	pnpm dev
dev-all: infra db-migrate
	$(MAKE) -j2 dev-web-only dev-worker

# ---------- Cơ sở dữ liệu ----------
.PHONY: db-generate db-migrate db-seed db-reset db-shell redis-shell school-admin model calibrate
db-generate:
	pnpm db:generate
db-migrate:
	pnpm db:migrate
db-seed:
	pnpm db:seed
db-reset: docker-check
	node scripts/confirm.mjs "Xoa toan bo database dev?"
	$(COMPOSE) exec -T postgres psql -U jobconnect -d postgres -c "DROP DATABASE IF EXISTS jobconnect WITH (FORCE)" -c "CREATE DATABASE jobconnect"
	$(MAKE) db-migrate db-seed
db-shell:
	$(COMPOSE) exec postgres psql -U jobconnect -d jobconnect
redis-shell:
	$(COMPOSE) exec redis redis-cli
school-admin:
	pnpm create-school-admin --email "$(EMAIL)" --name "$(NAME)"
model: export MODEL_DOWNLOAD := 1
model:
	pnpm exec tsx --env-file-if-exists=.env scripts/download-model.ts
calibrate:
	pnpm match:calibrate

# ---------- Chất lượng ----------
.PHONY: lint typecheck test test-integration test-ai test-e2e check test-infra test-infra-down
lint:
	pnpm lint
typecheck:
	pnpm typecheck
test:
	pnpm test
test-infra: docker-check
	$(COMPOSE_TEST) up -d --wait
test-infra-down:
	$(COMPOSE_TEST) down
test-integration: export DATABASE_URL := $(TEST_DB_URL)
test-integration: export REDIS_URL := redis://localhost:6379/15
test-integration: export STORAGE_DRIVER := local
test-integration: test-infra
	pnpm test:integration
test-ai:
	pnpm test:ai
test-e2e:
	pnpm test:e2e
check: lint typecheck test

# ---------- Tải (k6, cần app và dữ liệu lớn) ----------
.PHONY: load-test
load-test: docker-check
	docker run --rm -i -v "$(CURDIR)/tests/load:/scripts:ro" -e BASE_URL=$(BASE_URL) grafana/k6:$(K6_VERSION) run /scripts/$(K6_SCRIPT)

# ---------- Build và dọn dẹp ----------
.PHONY: build-web clean nuke
build-web:
	pnpm build
clean:
	node -e "for(const p of ['.next','test-results','playwright-report','.vitest'])require('fs').rmSync(p,{recursive:true,force:true})"
nuke: docker-check
	node scripts/confirm.mjs "Xoa ca volume du lieu postgres, redis, minio?"
	$(COMPOSE) down -v
