# GrindLab contributor guide

GrindLab is the production brand for vcoach, a personal AI athletic-training coach. The application helps athletes connect training data, choose goals, build versioned plans through one coherent coach conversation, and review recovery and compliance across running, triathlon, HYROX and climbing.

The current product is **not** a fleet of gRPC microservices. Keep application and integration code cohesive and Go-native unless a demonstrated integration boundary requires an external service. The commercial platform target is a managed multi-tenant SaaS; do not describe accounts, billing, production Garmin access, native mobile apps, additional providers or health claims as already implemented.

---

**Repository:** GitHub `radsadowski/vcoach`
**Go module:** `github.com/radosny/vcoach/server`
**Go version:** 1.26.x
**Primary application:** `server/` and `web/`
**Infrastructure:** `infra/`

## Core design

### Application boundaries

```
HTTP request -> REST handler -> domain/service -> repository -> PostgreSQL
```

- **REST handlers** (`server/internal/server/`) parse HTTP input, check identity and route to domain services. They map domain errors to safe HTTP responses through `httpx.WriteError` and expose streaming responses through the shared SSE writer.
- **Domain services** (`server/internal/service/`) own business logic: coaching, goals, plans, climbing logs, profiles, compliance, sync scheduling, provider credentials and summary work. Do not put HTTP-specific status or serialization concerns into services.
- **Repositories** (`server/internal/repository/`) own SQL/data access with `sqlx`. They return entities, not business decisions. Use parameterized, context-aware queries and preserve tenant scoping.
- **Metrics provider** (`server/internal/metrics/` and `server/internal/providers/`) is the in-house adapter contract for normalizing vendor data into shared units and source-aware capability information. It is **not** an Open Wearables stack, Python sidecar, second database or external queue run by another team.
- **Coaching domain tools** are the only writers of coach-generated goals/plans. Tool calls are validated against domain rules and ownership before any side effect is committed. Conversation history remains a single canonical conversation per athlete; plan history stays versioned and append-only.
- **Web UI** (`web/src/`) owns presentation, navigation and user interaction. It uses the shared typed client in `packages/shared/` instead of speaking directly to PostgreSQL or providers.
- **Infrastructure** (`infra/`) uses Terraform and validated secrets/configuration. The application targets Go Lambda behind API Gateway, AWS Cognito Essentials, CloudFront/S3 and Neon. New runtime resources are added only when demonstrated requirements justify them.

### Project layout

```
vcoach/
├── server/
│   ├── cmd/server/                 # Execution, bootstrap and dependency wiring
│   ├── db/migrations/              # Numbered append-only migrations
│   ├── internal/
│   │   ├── config/                 # envconfig-based environment loading and validation
│   │   ├── entities/               # Domain types, IDs, Date and grade scales
│   │   ├── errors/                 # Domain error types
│   │   ├── repository/             # sqlx data access and compliance matching
│   │   ├── server/                 # REST handlers, routers and httpx helpers
│   │   ├── service/                # Business use-cases
│   │   ├── metrics/                # Provider-neutral metrics interface + registry
│   │   ├── providers/              # Concrete HTTP implementations, Garmin first
│   │   └── testing/                # Testcontainers + functional-options fixtures
├── web/
│   ├── src/
│   │   ├── components/             # Shared UI components and charts
│   │   ├── features/               # dashboard, chat, plan, goals, climbing, profile, sync
│   │   └── test/                   # Web test setup
│   ├── index.html / package.json / vite.config.ts
├── packages/shared/               # TypeScript API types + HTTP/SSE clients
├── packages/shared/
├── infra/                         # Terraform state, resources and bootstrap helper
├── scripts/                       # Development and E2E orchestration
├── Makefile
├── docker-compose.yml
├── .env.example
└── .env.production.example
```

### Principal interfaces

| Boundary | Purpose |
|---|---|
| REST API (Go `chi`) | Serve health, athlete/profile, goals, plans, climbing, sync and coaching requests under `/api` plus `/healthz`. |
| SSE stream | Deliver coach token deltas and completion/failure frames; preserve explicit flushes and context/client cancellation semantics. |
| OpenAI-compatible provider | Call an evaluated model through OpenRouter; keep provider path/runtime and callback/direct tool behavior outside the UI contract. |
| `metrics.Provider` | Standardize provider OAuth initiation/completion/revocation, incremental/history sync, canonical normalized records and callback acknowledgements. |
| `metrics.Registry` | Resolve only explicitly registered source clients; duplicate source names are invalid and unknown providers are not silently accepted. |
| Shared TypeScript API | Expose API types and SSE behavior used by the React client, leaving future native applications a reusable seam. |

---

## Development

### Toolchain (Devbox)

The toolchain (Go 1.26, `swag`, `air`, Node 26, GNU make) is pinned in `devbox.json`/`devbox.lock`. `make` targets run their toolchain commands through devbox automatically; use `devbox shell` for an interactive environment. Devbox does not manage Docker — use your host daemon for `docker compose` and testcontainers.

### Common commands

```bash
make dev          # Go API and Vite web development servers
make test         # Go race-enabled suite, web Vitest and web production build
make lint        # Project Go linting/checks
make fix         # Project formatting/fixing
```

Where a direct, narrower command is useful during implementation:

```bash
go test ./...                           # All backend packages
go test ./internal/metrics             # MetricsProvider/protocol suite
go test ./internal/config ./internal/server/httpx
go test -race ./...
npm test --workspace @vcoach/web
npm run build --workspace @vcoach/web
```

### Start local development

```bash
cp .env.example .env
# Fill only locally necessary test/development provider keys locally, never committed.
docker compose up --build
```

Endpoints:
- Web UI: `http://localhost:3000`
- Go API: `http://localhost:8080/healthz`

For AWS/Neon/Terraform work, run `terraform fmt -check -recursive` and `terraform validate` in `infra/`. Do not run `plan`, `apply`, bootstrap state creation or deployment merely because an environment parameter is missing. A real deployment needs an intentionally approved account/profile, DNS, provider credentials and secret-injection path.

Use the installed, pinned `neondatabase/neon` provider version in `infra/main.tf`, not the archived `kislerdm/neon` resource/attribute shape. Follow upstream migration/release guidance rather than guessing a newer field’s semantics.

---

## Configuration and secrets

- **Always load configuration with `github.com/kelseyhightower/envconfig`.** Describe environment fields explicitly as `envconfig` struct tags on the config struct; never introduce ad-hoc `os.Getenv` maps for each new field.
- Read/derive environment-specific settings immediately after `envconfig.Process`. Keep `Environment`, data policy, required URLs, provider client configuration, sync intervals and security gates explicit and centralized rather than duplicated across handlers.
- Keep synchronization interval configuration expressed as integer minutes and translate to `time.Duration`; do not combine seconds as bare numeric strings with `time.ParseDuration` handling meant for `1h`, `30s` or `5m`.
- Never put secrets, private keys or live provider credentials in code, `.env.example`, `terraform.tfvars.example`, output strings or logs. `.env.production.example` documents placeholders only.
- Do not use Garmin Personal API semantics for a hosted multi-user integration. Production authorizer/callback/business client access, scope and historical entitlement come from Garmin’s business/production process.
- Required production configuration must be rejected at startup when absent or unsafe: database connection, IdP/client metadata, HTTPS OAuth redirects, strong webhooks, region policy and the no-training/zero-retention policy.
- Use `t.Setenv` for process-environment fixtures and never `t.Parallel()` in tests that change environment state. Shared environment is not isolated global state, so these tests serialize.
- Return errors rather than treating missing configuration as a valid reason to continue booting.

### Source-specific boundaries

Model/OpenAI-compatible clients, consumer auth (Cognito), billing (Stripe) and device providers are external systems, not inner GrindLab domain interfaces. Authorize them at the backend or provider-defined ingress/egress points; do not forward their credentials into browser code or convert arbitrary client identifiers into tenant identity without verifying the mapping.

`metrics.Provider` handles source integrations. It must not make an absent signal appear healthy. `nil` means unavailable/missing—not a zero temperature, zero HRV, zero score, or permission to invent a value. Normalization does not mean universal quality: provider capabilities, backfill window, timestamp semantics and measurement coverage must remain explicit.

---

## Cohesion and extensibility

- Avoid speculative interfaces. A new provider interface is justified only by a real second adapter or a test double that tests a real integration boundary; otherwise prefer small concrete modules over framework abstractions.
- Keep generic `MetricsProvider` implementations independent of provider-specific raw field names. Normalize at the adapter; do not embed `if provider == Garmin` conditionals throughout planning/coaching.
- Preserve optional capability descriptors (workout/sleep/recovery support, delivery type, historical range, unit and schema information); do not promise every source supplies equivalent training or recovery data.
- Avoid `reflect` except where the current stable dependency or tagged configuration specifically requires it. `registry` rejects duplicates rather than hiding incorrect dependency setup.
- Prefer the simplest pattern that fits existing project conventions instead of adding an entire framework, intermediate data platform or extra managed service for a small direct integration.
- Keep provider callbacks and error-body normalization independent of `time.Duration` arithmetic and service-level business behavior.

---

## Testing

### General model

- Run service and handler suites against the **real repository** PostgreSQL via testcontainers. This checks business logic against meaningful schemas, timestamps and joins, not just mock call shapes. Use `internal/testing/database.SetupDB(t)` and `repository.New(db)`.
- Use actual repository writes with entity builders for setup. Pin values that need explicit timestamps or properties not exposed by the builder with parameterized SQL over the test pool.
- Mock **only external systems**: LLM clients, Garmin/provider HTTP clients and external IdP/billing providers. Do not conceal repository, tenant or data-corruption regressions behind repository mocks.
- Apply provider contract suites to both fake/example adapters and any real provider adapter. Verify identity mapping, OAuth-state behavior, callback signing/token checks, bounded history cursors, canonical units, sparse data, service errors, replay and acknowledgement.

### Functional-options fixtures

Test entity builders live in `internal/testing/entities/<domain>/` and use the functional-options pattern:

```go
input := climbbuilder.NewInput(
    climbbuilder.WithSent("7A"),
)
```

Sandboxes should use provider-independent examples and explicit, non-sensitive fixtures. Do not add a builder literal when a builder exists for the entity being tested; create and export the necessary option when an additional meaningful variant is needed.

### Assertions and structure

- Use `r := require.New(t)` for assertion groups and `require.NoError`, `require.Equal`, `require.Error`, `require.Len` and related typed assertions from `testify/require`.
- Write scenario bodies with `// given`, `// when` and `// then`.
- A top-level test may run in parallel when using independent databases, clocks or isolated fixtures. Subtests sharing a database/process environment/SSE stream run sequentially. Never parallelize `t.Setenv` suites.
- Keep test helpers small, named and package-level. Avoid helper closures and wrappers that hide every meaningful assertion; suite methods should show clearly what record should be found, created or rejected.
- Prefer enriching an existing relevant subtest to inventing a new standalone test per small assertion. New behavior or anti-patterns still require a named regression case.
- For table-driven repository/service cases use named `map[string]struct` entries and iterate with `for testName, tt := range tests`. The table name must explain the behavior, not “case 1” or “happy path also works.”
- For REST-handler/integration tests use `httptest` and an authenticated/test identity. Assert unauthorized/cross-athlete/resource binding failures along with normal behavior. Do not turn these into gRPC-spec or generated-proto tests.
- Do not create duplicate tests for an unexported helper in separate files. Prefer verification through its package's public API or a meaningful fixture-produced result.
- Inspect initial wire protocol, header statements and provider messages through sanitized fixtures only; snapshot no real user content/tokens into tests.

### Coverage expectations

A non-trivial fix must add or update a regression test proving the behavior, including one or more edge cases appropriate to that boundary. Trivial renames, reordered data declarations or isolated formatting need no invented low-value assertion.

Required particularly for:
- Tenant/identity/data-authorization boundaries.
- Subscription/trial state and recurring-billing reconciliations.
- Plan/workout evaluation and recovery/fatigue timing.
- New source adapters, normalization and callback idempotency.
- Streaming interruption, provider timeout, malformed data and replay behavior.

### Testing Go and web

```go
func TestCPipeline(t *testing.T) {
    t.Parallel()
    r := require.New(t)
    db := database.SetupDB(t)
    repo := repository.New(db)

    // given
    connection, err := repo.CreateMetricsConnection(ctx, source, athleteID)
    r.NoError(err)

    // when
    got, err := repo.GetMetricsConnection(ctx, source, connection.ID)

    // then
    r.NoError(err)
    r.Equal(connection.ID, got.ID)
}
```

Use the external test package name (`foo_test`) if importing a generated/domain mock subpackage would otherwise cycle. Do not duplicate that mock in shared production code.

For frontend changes keep user-facing tests in the relevant `web/src/features/` or `web/src/components` suites and run both `npm test --workspace @vcoach/web` and `npm run build --workspace @vcoach/web`.

---

## Observability and streaming

- Include request IDs and the appropriate operation/provider labels in logs, but no raw health payloads, prompts, provider credentials or decrypted connection strings.
- For chat stream events use the shared `EventStream`: set `text/event-stream; charset=utf-8`, disable caching/transformations, keep the connection alive, flush headers and every delta.
- Propagate `context.Context` through HTTP, provider, service, repository and model calls. Do not start work on an already-cancelled request. A transport write failure must stop subsequent stream frames and related work.
- `X-Accel-Buffering: no` is intentional. Do not introduce response buffering that hides stream cancellation or delays initial tokens while appearing faster.
- Log sync age, callback/retry failure, model/provider latency, capped budget use, stream cancellation and migration outcomes in a searchable shape. Omit sensitive identifiers that are not needed to diagnose the problem.

---

## KISS — keep it simple

A change must either:

1. Be supported by tests, or
2. Be logically trivial enough that no new behavior needs testing.

Additional rules:
- Choose the smallest implementation that fully solves the requirement. If the same behavior already exists, use or extend it rather than recreating a parallel helper or framework.
- Split changes whose single rationale cannot be explained in one or two sentences, and resist scope expansion during provider, localization, billing and visualization work.
- Boring, linear, explicit Go code is preferred over clever one-liners, meta-code generation or generic abstractions with no second caller.
- Delete dead paths only when you have traced their callers and tests. Do not preserve compatibility shims “just in case.”
- It is reasonable to keep current working user-facing behavior while restructuring a foundation; avoid unnecessary rewrites.
- A bug fix without an appropriate regression test is unfinished. A feature with no meaningful happy-path or rejection-path coverage is unfinished.
- When a function has more than one obvious responsibility, separate its parser, normalization/repository and application policy layers. Do not centralize all policy in huge “controller” classes.

---

## Code conventions

- Follow existing file/package conventions first. Read before editing; do not rename whole file sets gratuitously or introduce another framework to imitate an unrelated codebase.
- Keep repository functions limited to data access, context-aware parameterized SQL and ownership predicates. Do not add SQL string interpolation from user input.
- Keep business rules in services, while handlers remain translation/routing code. Server code maps service errors rather than embedding personal-health or coaching logic.
- Use domain errors from `server/internal/errors`: validation, not-found and conflict. Handlers should use `httpx.WriteError`/`httpx.MapServiceError` instead of individual handlers inventing status bodies or raw error details.
- Use `context.Context` as the first argument of functions that perform downstream work. Do not create root/background contexts in implementation code; accept the request/job’s cancellation and deadlines.
- Use UUIDs for primary keys and source-scoped identities (`github.com/google/uuid`), not ad-hoc strings.
- Use stable source/athlete/provider names, not vague `id` shadowing. Authenticate user -> athlete mapping, then provider subject -> connection mapping separately; never trust browser-provided identity directly.
- Use `log/slog` for structured application logs, not `fmt.Println`, ad-hoc log packages or `fmt.Printf` for runtime behavior.
- Reuse `packages/shared` types rather than duplicated structs/API clients. No client-specific data may leak from repository/service to web/local persistence accidentally.
- Use `fmt.Errorf("...: %w", err)` when adding context to error chains and `errors.Is`/`errors.As` when checking wrapped conditions. Keep error-facing messages understandable without leaking technical secrets.
- Return errors instead of panicking for expected validation, provider outages, missing auth, bad input, rate limits or data conflicts.
- Use `//go:generate mockgen` plus the GoMock DSL when adding provider-facing interfaces that require generated mocks. Commit generated mocks alongside the interface and use `go generate ./...` (or per-file) to refresh them.
- Do not hand-edit generated protocol/model outputs. Only update data declarations intentionally after regeneration with the generator owned by that dependency.
- Do not add purely decorative section separators or comments explaining what the code already states. Comments belong at public interfaces or non-obvious rationale. Preserve valid explanatory `// given` / `// when` / `// then` markers in tests.
- If the same constraint can be enforced in SQL, push it to SQL instead of eagerly reading and filtering a whole tenant’s data in Go.
- Evaluation/coaching-language variants, health data and labels are presentation concerns. Canonical workout types, metric IDs, units and ownership semantics remain locale-neutral.
