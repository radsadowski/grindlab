.PHONY: dev dev-api dev-web test test-go test-web build compose-up compose-down e2e fmt swagger

# Toolchain commands (go, swag, air, npm) run in the devbox environment
# automatically. No-op when already inside `devbox shell`/`devbox run` or
# when devbox is not installed (plain host tools). Docker targets use the
# host daemon directly.
ifneq ($(findstring /.devbox/nix/profile,$(PATH)),)
DBX :=
else ifneq ($(shell command -v devbox 2>/dev/null),)
DBX := eval "$$(devbox shellenv)" &&
else
DBX :=
endif

swagger: ## Regenerate the OpenAPI spec from handler annotations.
	cd server && $(DBX) swag init -g cmd/server/main.go --parseInternal

dev: ## Hot loop: postgres via compose + Go API + Vite dev server.
	$(DBX) ./scripts/dev.sh

dev-api: ## Run the Go API with hot reload (air; expects postgres on localhost:5432).
	cd server && $(DBX) air

dev-web: ## Run the Vite dev server only.
	$(DBX) npm run dev --workspace @vcoach/web

test: ## Everything: Go tests, web tests, web build.
	$(MAKE) test-go test-web

test-go: ## Go tests with race detector (needs Docker for testcontainers).
	cd server && $(DBX) go test -race ./...

test-web: ## Web + shared vitest suites and the production build.
	$(DBX) npm test --workspace @vcoach/shared
	$(DBX) npm test --workspace @vcoach/web
	$(DBX) npm run build --workspace @vcoach/web

build: ## Build all docker images.
	docker compose build

compose-up: ## Start the full stack in the background.
	docker compose up --build -d

compose-down: ## Stop the stack.
	docker compose down

e2e: ## Run the end-to-end smoke test against the running stack.
	bash scripts/e2e.sh

fmt: ## gofmt + goimports.
	cd server && $(DBX) go fmt ./...
