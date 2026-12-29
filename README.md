# Personal Finance Tracker — Level 27: Global Error Handlers

A production-ready **Java 21 / Spring Boot 3.4.4** reference service demonstrating centralized exception handling (`@RestControllerAdvice`), correlation tracing (`MDC` + `X-Trace-Id`), strict input hygiene, deterministic 75,000-record seeding with `System.nanoTime()` latency budgets, and automated JUnit 5 + MockMvc verification.

An interactive **Express + React workbench** is also bundled in this repository so you can exercise every endpoint, trigger every error path, inspect MDC-formatted logs, and browse all Java source files directly in the browser without requiring a local JDK.

---

## Quick Start (Spring Boot Service)

```bash
chmod +x run.sh
./run.sh          # Runs MockMvc tests, packages JAR, and starts on :8080
./run.sh test     # Runs JUnit 5 + MockMvc verification suite only
./run.sh build    # Packages target/personal-finance-tracker.jar
./run.sh run      # Starts JAR using external config/application.properties
```

Override defaults with environment variables:

```bash
SERVER_PORT=9090 APP_DATASET_DEFAULT_SIZE=75000 APP_BUDGET_QUERY_MS=150 ./run.sh run
```

---

## Architecture & Project Structure

| File | Purpose |
| --- | --- |
| `pom.xml` | Maven build targeting Java 21 & Spring Boot 3.4.4 (`web`, `validation`, `test`) |
| `config/application.properties` | Externalized server port, dataset size (`75000`), cap (`100000`), query clamp (`64`), budgets, log levels |
| `src/main/resources/logback-spring.xml` | Structured console & rolling file logs with `[traceId=%X{traceId:-none}]` and CR/LF replacement |
| `config/AppProperties.java` | Validated immutable `@ConfigurationProperties(prefix = "app")` record |
| `config/TraceIdFilter.java` | `OncePerRequestFilter` validating inbound `X-Trace-Id`, binding SLF4J `MDC`, echoing header, clearing in `finally` |
| `exception/ErrorCode.java` | Stable enum mapping domain codes to `HttpStatus` and safe default messages |
| `exception/InvalidFilterException.java` | 400 domain exception carrying structured field details |
| `exception/RecordNotFoundException.java` | 404 domain exception carrying missing `recordId` |
| `exception/DatasetLimitExceededException.java` | 413 domain exception carrying `requested` vs `maxAllowed` |
| `exception/GlobalExceptionHandler.java` | Centralized `@RestControllerAdvice` mapping domain, validation, JSON, type-mismatch, 404, 405, and fallback 500 errors |
| `service/InputHygiene.java` | Control-char stripping, whitespace normalization, length clamping, CWE-117 log sanitization, non-negative `BigDecimal` checks |
| `service/LedgerService.java` | Deterministic 75,000-record seeding, filtering, `BigDecimal` income/expense/net aggregation, `System.nanoTime()` timings |
| `controller/LedgerController.java` | REST endpoints (`/api/ledger/summary`, `/records/{id}`, `POST /records`, `POST /seed`, `/health`) |
| `src/test/.../LedgerErrorHandlerTest.java` | JUnit 5 + MockMvc tests covering happy paths, determinism, budgets, hygiene, and every error path |
| `.github/workflows/ci.yml` | GitHub Actions workflow running `mvn -B verify` on JDK 21 with Maven caching |

---

## REST API & Error Contract

### Endpoints
- `GET /api/ledger/summary?q=&type=&category=&minAmount=&maxAmount=&limit=` — Aggregates all matching records with `seedMs` and `queryMs`.
- `GET /api/ledger/records/{id}` — Fetches a single record or returns `404 RECORD_NOT_FOUND`.
- `POST /api/ledger/records` — Creates a validated record (`201 Created`) or returns `400 VALIDATION_FAILED`.
- `POST /api/ledger/seed?size=75000` — Re-seeds deterministically or returns `413 DATASET_LIMIT_EXCEEDED`.
- `GET /api/ledger/health` — Returns `{ "status": "UP", "traceId": "..." }`.

### Unified `ApiErrorResponse`
```json
{
  "timestamp": "2026-04-01T12:00:00.123Z",
  "status": 400,
  "error": "Bad Request",
  "code": "INVALID_FILTER",
  "message": "minAmount must be non-negative.",
  "path": "/api/ledger/summary",
  "traceId": "tr-neg-amount-001",
  "details": {
    "minAmount": "Received negative value; minimum allowed is 0.00"
  }
}
```

### Status Code Mapping
| Exception | HTTP Status | `ErrorCode` | Log Level |
| --- | --- | --- | --- |
| `InvalidFilterException` | `400 Bad Request` | `INVALID_FILTER` | `WARN` |
| `MethodArgumentNotValidException` / `ConstraintViolationException` | `400 Bad Request` | `VALIDATION_FAILED` | `WARN` |
| `HttpMessageNotReadableException` | `400 Bad Request` | `MALFORMED_REQUEST` | `WARN` |
| `MethodArgumentTypeMismatchException` | `400 Bad Request` | `TYPE_MISMATCH` | `WARN` |
| `RecordNotFoundException` | `404 Not Found` | `RECORD_NOT_FOUND` | `INFO` |
| `NoHandlerFoundException` | `404 Not Found` | `ENDPOINT_NOT_FOUND` | `INFO` |
| `HttpRequestMethodNotSupportedException` | `405 Method Not Allowed` | `METHOD_NOT_ALLOWED` | `WARN` |
| `DatasetLimitExceededException` | `413 Payload Too Large` | `DATASET_LIMIT_EXCEEDED` | `WARN` |
| Fallback `Exception` | `500 Internal Server Error` | `INTERNAL_ERROR` | `ERROR` (internal stack trace only) |

---

## Measured Timings & Latency Budgets

Configured budgets in `config/application.properties`:
- `app.budgets.seed-ms=1500` (75,000 deterministic records)
- `app.budgets.query-ms=150` (full scan + filter + `BigDecimal` aggregation)

| Runtime | Dataset Size | Seed Time | Query Time (Full Scan) | Budget Check |
| --- | --- | --- | --- | --- |
| Mirrored Node.js / Express workbench (`hrtime.bigint()`) | 75,000 | **66.02 ms** | **5.53 ms** | Within budget |
| Java 21 / Spring Boot 3.4.4 target (run `./run.sh test` locally) | 75,000 | Budget ≤ 1500 ms | Budget ≤ 150 ms | Verified by `LedgerErrorHandlerTest` |

> *Note:* JDK 21 and Maven are not pre-installed in the browser preview container, so Java compilation/MockMvc execution runs via `./run.sh test` or GitHub Actions (`.github/workflows/ci.yml`). The bundled Node/Express backend executes the exact deterministic algorithm and nanosecond timing contract live.

---

## Exception & Logging Design Notes

1. **Deterministic Trace Correlation**: `TraceIdFilter` executes at `Ordered.HIGHEST_PRECEDENCE`. Inbound `X-Trace-Id` headers are accepted only if they match `^[a-zA-Z0-9._-]{8,64}$`; otherwise a safe `tr-<16-hex>` token is generated. The value is stored in SLF4J `MDC`, echoed in `X-Trace-Id`, copied into `ApiErrorResponse.traceId`, and always removed in `finally` to prevent ThreadLocal bleed across pooled servlet threads.
2. **Noise-Calibrated Log Levels**: Expected client lookup misses (`404`) log at `INFO`; validation/filter/malformed payloads (`400`, `405`, `413`) log at `WARN` without noisy stack traces; only unhandled exceptions (`500`) log at `ERROR` with the full diagnostic stack trace kept strictly server-side.
3. **Spring MVC 404 Routing**: `spring.mvc.throw-exception-if-no-handler-found=true` and `spring.web.resources.add-mappings=false` ensure unknown routes pass through `GlobalExceptionHandler` instead of returning Spring Boot's default whitelabel error JSON.

---

## Security Check

- **No Stack-Trace Leaks**: `server.error.include-stacktrace=never`, `include-exception=false`, and `include-message=never` reinforce `GlobalExceptionHandler`, which returns only `ApiErrorResponse` fields. Verified explicitly in `LedgerErrorHandlerTest.assertNoStackTraceLeak(...)`.
- **Sanitized Logs (CWE-117 Mitigation)**: Both `InputHygiene.safeForLog(...)` and Logback's `%replace(%msg){'[\r\n\t]+',' '}` neutralize carriage returns, line feeds, and tabs before writing to stdout or rolling log files.
- **Bounded Inputs**: Query strings are trimmed, stripped of control/zero-width characters, and clamped to `app.query.max-length=64`. Dataset seeding is capped at `100,000`, page size is capped at `100`, and amounts require non-negative `BigDecimal` values with at most 2 fractional digits.
- **No Hardcoded Secrets**: All tunables are externalized in `config/application.properties` with environment variable overrides; no credentials, tokens, or keys exist in source control.

---

## Trade-offs Report

| Decision | Benefit | Trade-off |
| --- | --- | --- |
| In-memory immutable `List.copyOf` ledger | Zero database setup, sub-25ms full scans, lock-free reads via `AtomicReference` | Data resets on restart; writes copy the backing list (acceptable for demo/read-heavy workload, swap to JDBC/PostgreSQL for heavy writes) |
| Full scan aggregation per query | Simple, bug-free, exact `BigDecimal` precision across arbitrary filter combinations | O(n) CPU per query; at 75k records well within 150 ms, but pre-aggregated indexes would be required beyond ~1M records |
| Strict `ApiErrorResponse` contract | Predictable client integration, zero accidental internal leakage | Slightly less ad-hoc debugging info in HTTP body; developers use `traceId` to correlate with server logs |
| External `config/application.properties` | Adjust caps, ports, and log levels without rebuilding the JAR | Must supply `--spring.config.location=file:./config/application.properties` (handled by `run.sh`) |
