# JobConnect: lệnh chạy tất cả chức năng. Xem danh sách: make help
# Yêu cầu: make, pnpm, Docker. Trên Windows chạy trong Git Bash hoặc WSL.
SHELL := /bin/bash
.DEFAULT_GOAL := help

COMPOSE      ?= docker compose
COMPOSE_TEST ?= docker compose -f docker-compose.test.yml -p jobconnect-test
K6_VERSION   ?= 1.0.0
K6_SCRIPT    ?= tests/load/challenges.js
BASE_URL     ?= http://localhost:3000
EMAIL        ?= admin@school.local
NAME         ?= Quan tri vien

.PHONY: help
help: ## Hiện danh sách lệnh
	@awk 'BEGIN{FS=":.*## "} /^[a-zA-Z0-9_.-]+:.*## /{printf "  \033[31m%-22s\033[0m %s\n",$$1,$$2}' $(MAKEFILE_LIST)

# ---------- Môi trường ----------
.PHONY: setup env docker-check
setup: env install ## Lần đầu: tạo .env, cài package
env: ## Tạo .env từ .env.example nếu chưa có
	@test -f .env || (cp .env.example .env && echo "Đã tạo .env, hãy đổi secret trước khi deploy")
install: ## Cài package bằng pnpm
	pnpm install --frozen-lockfile
docker-check: ## Kiểm tra Docker đang chạy
	@docker version --format '{{.Server.Version}}' >/dev/null 2>&1 || (echo "Docker chưa chạy, hãy bật Docker Desktop" && exit 1)

# ---------- Chạy bằng Docker (đầy đủ: web, worker, postgres, redis, mailpit) ----------
.PHONY: build up down restart logs ps run clean-containers
build: docker-check ## Build image, không dùng cache
	$(COMPOSE) build --no-cache
up: docker-check ## Chạy toàn bộ dịch vụ nền (web http://localhost:3000, mail http://localhost:8025)
	$(COMPOSE) up -d
run: build up ## Build mới rồi chạy
restart: ## Khởi động lại web và worker
	$(COMPOSE) restart web worker
down: ## Dừng và gỡ container (giữ nguyên volume dữ liệu)
	$(COMPOSE) down
logs: ## Xem log (ví dụ: make logs S=worker)
	$(COMPOSE) logs -f --tail=100 $(S)
ps: ## Trạng thái container
	$(COMPOSE) ps

# ---------- Chạy dev trên máy (hạ tầng trong Docker) ----------
.PHONY: infra dev dev-worker dev-all
infra: docker-check ## Chỉ chạy postgres, redis, mailpit, minio (console http://localhost:9001)
	$(COMPOSE) up -d postgres redis mailpit minio minio-init
dev: infra db-migrate ## Chạy web dev (http://localhost:3000)
	pnpm dev
dev-worker: ## Chạy worker (job nền, scheduler, AI)
	pnpm worker
dev-all: infra db-migrate ## Chạy web và worker cùng lúc
	$(MAKE) -j2 dev-web-only dev-worker
dev-web-only:
	pnpm dev

# ---------- Cơ sở dữ liệu ----------
.PHONY: db-generate db-migrate db-seed db-reset db-shell redis-shell school-admin model calibrate
db-generate: ## Sinh migration từ schema
	pnpm db:generate
db-migrate: ## Chạy migration
	pnpm db:migrate
db-seed: ## Nạp dữ liệu mẫu (60 SV, 12 DN, 30 bài toán...); từ chối khi NODE_ENV=production
	pnpm db:seed
db-reset: docker-check ## XÓA database dev rồi migrate và seed lại (hỏi xác nhận)
	@read -p "Xóa toàn bộ dữ liệu database dev? (gõ yes): " a; [ "$$a" = "yes" ] || (echo "Đã hủy" && exit 1)
	$(COMPOSE) exec -T postgres psql -U jobconnect -d postgres -c "DROP DATABASE IF EXISTS jobconnect WITH (FORCE)" -c "CREATE DATABASE jobconnect"
	$(MAKE) db-migrate db-seed
db-shell: ## Mở psql
	$(COMPOSE) exec postgres psql -U jobconnect -d jobconnect
redis-shell: ## Mở redis-cli
	$(COMPOSE) exec redis redis-cli
school-admin: ## Tạo tài khoản nhà trường đầu tiên (EMAIL=... NAME=... SCHOOL_ADMIN_PASSWORD=...)
	pnpm create-school-admin --email "$(EMAIL)" --name "$(NAME)"
model: ## Tải model embedding vào thư mục dự án
	MODEL_DOWNLOAD=1 pnpm tsx scripts/download-model.ts
calibrate: ## Hiệu chỉnh ngưỡng cosine của AI sau khi seed
	pnpm match:calibrate

# ---------- Chất lượng ----------
.PHONY: lint typecheck test test-integration test-ai test-e2e check test-infra test-infra-down
lint: ## ESLint
	pnpm lint
typecheck: ## Kiểm tra kiểu TypeScript
	pnpm typecheck
test: ## Unit test
	pnpm test
test-infra: docker-check ## Bật postgres và redis cho integration test
	$(COMPOSE_TEST) up -d --wait
test-infra-down: ## Tắt hạ tầng test
	$(COMPOSE_TEST) down
test-integration: test-infra ## Integration test (cần Docker)
	DATABASE_URL=postgres://jobconnect:jobconnect@localhost:5432/jobconnect_test REDIS_URL=redis://localhost:6379/15 pnpm test:integration
test-ai: ## Test chất lượng AI (cần model đã tải, chạy lâu)
	pnpm test:ai
test-e2e: ## Playwright E2E (cần app đang chạy: make up db-seed)
	pnpm test:e2e
check: lint typecheck test ## Lint, type-check, unit test

# ---------- Tải (k6, cần app và dữ liệu lớn) ----------
.PHONY: load-test
load-test: docker-check ## Chạy k6 (K6_SCRIPT=tests/load/x.js BASE_URL=http://host.docker.internal:3000)
	docker run --rm -i -v "$$(pwd)/tests/load:/scripts:ro" -e BASE_URL=$(BASE_URL:localhost=host.docker.internal) grafana/k6:$(K6_VERSION) run /scripts/$(notdir $(K6_SCRIPT))

# ---------- Build và dọn dẹp ----------
.PHONY: build-web clean nuke
build-web: ## Build Next.js trên máy
	pnpm build
clean: ## Xóa .next, kết quả test (không đụng dữ liệu)
	rm -rf .next test-results playwright-report .vitest
nuke: docker-check ## Dừng container VÀ XÓA volume dữ liệu (hỏi xác nhận)
	@read -p "Xóa cả volume dữ liệu postgres/redis của dự án? (gõ yes): " a; [ "$$a" = "yes" ] || (echo "Đã hủy" && exit 1)
	$(COMPOSE) down -v
