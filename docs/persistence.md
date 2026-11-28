# ProcessLens Persistence and Provenance Architecture

## 1. Overview and Storage Decisions

ProcessLens implements local-first, zero-external-dependency persistence using Node 22's built-in `node:sqlite` (`DatabaseSync`). The database operates in write-ahead logging (`WAL`) mode with explicit foreign-key constraint enforcement (`PRAGMA foreign_keys = ON;`).

Persistent storage is located at `DATA_DIR` (`.data/processlens.sqlite`), with directory permissions set to `0o700` and process-isolated access.

## 2. Relational Schema & Indices

### `datasets`
Stores normalized, immutable source datasets:
- `id`: `TEXT PRIMARY KEY` — Unique dataset identifier (`ds_<uuid>`).
- `sha256`: `TEXT NOT NULL` — SHA-256 cryptographic digest of the raw source workbook.
- `scenario`: `TEXT NOT NULL` — Scenario name (`procurement`, `client-delivery`, `it-incident`, `onboarding`).
- `imported_at`: `INTEGER NOT NULL` — Epoch milliseconds when the dataset was successfully imported.
- `schema_version`: `TEXT NOT NULL` — Contract schema version (`2`).
- `input_json`: `TEXT NOT NULL` — Canonical immutable `NormalizedDataset` serialized as JSON.
- `status`: `TEXT NOT NULL` — Import status (`ready`, `partial`, `rejected`).

### `snapshots`
Stores derived engine analysis results independently:
- `dataset_id`: `TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE`
- `engine_version`: `TEXT NOT NULL` — Engine version producing this snapshot (`0.2.0`).
- `result_json`: `TEXT NOT NULL` — Computed `Snapshot` (canonical `CaseResult[]` and `Finding[]`).
- `computed_at`: `INTEGER NOT NULL` — Epoch milliseconds of computation.
- **Composite Primary Key**: `(dataset_id, engine_version)`.

### `imports`
Tracks import attempts, validation issues, and failure reports:
- `id`: `TEXT PRIMARY KEY` — Import tracking ID (`imp_<uuid>`).
- `dataset_id`: `TEXT REFERENCES datasets(id) ON DELETE CASCADE` — Nullable when upload is rejected before dataset creation.
- `validation_json`: `TEXT NOT NULL` — Serialized `ImportIssue[]`.
- `state`: `TEXT NOT NULL` — Import state (`ready`, `partial`, `rejected`).

### Indices
- `idx_datasets_sha256` ON `datasets(sha256)`
- `idx_datasets_imported_at` ON `datasets(imported_at DESC)`
- `idx_snapshots_dataset` ON `snapshots(dataset_id)`
- `idx_imports_dataset` ON `imports(dataset_id)`

## 3. Initialization and Restart Behavior

1. **Cold Start & Database Open**:
   On application startup, `getDatabase()` ensures `.data/` directory exists, instantiates `DatabaseSync(join(dataDir, 'processlens.sqlite'))`, executes table definitions with `CREATE TABLE IF NOT EXISTS`, applies indexes, and enables WAL and foreign-key enforcement.
2. **Persistence across Restarts**:
   All datasets, snapshots, and import history are fully retained. Database close (`closeDatabase()`) safely checkpoints and closes open file descriptors. Re-opening immediately yields existing datasets.
3. **Engine Version Transitions**:
   When the engine version changes or a query specifies a newer engine version, `DatasetService.getDatasetSnapshot(datasetId, newVersion)` detects the missing `(dataset_id, newVersion)` snapshot, recomputes it from the immutable `input_json` using the current pipeline, and persists the new snapshot row. The original normalized input remains completely unchanged.

## 4. Transaction Boundaries & Atomic Commit Guarantees

All mutative operations execute within immediate transaction boundaries:
- `withTransaction(db, () => { ... })` issues `BEGIN IMMEDIATE`, performs all insertions (`datasets`, `snapshots`, `imports`), and executes `COMMIT`.
- If any step fails or analysis is rejected, `ROLLBACK` executes automatically.
- No partial or corrupted datasets can ever be committed to the database.

## 5. Security & Boundary Enforcement

- **Strict Dataset Isolation**: Every query requires `dataset_id`. A bare `caseId` cannot access or leak cases from another dataset.
- **Parameterized SQL**: All queries use parameterized statements (`stmt.run(...)`, `stmt.get(...)`, `stmt.all(...)`), eliminating SQL injection vulnerabilities.
- **Sanitized Errors**: API responses never leak internal filesystem paths, stack traces, or database internals. Unexpected failures return a clean `500 INTERNAL_ERROR`.
- **Upload Protection**: File uploads are strictly size-capped at `MAX_UPLOAD_MB` (default 10MB) before processing.


## Canonical runtime correction

The production service is exported as datasetService from src/server/datasets/service.ts and implements src/contracts/handoff.ts. getCase replaces the obsolete getCaseDetail API; metadata is obtained from getDatasetSnapshot(id).metadata. The database uses a direct node:sqlite import, verified under next start and Turbopack.

Migrations add datasets.name, snapshots.conformance_json and imports.report_json after inspecting table_info. report_json stores the complete ImportResult with original counters. Legacy health without retained counters is explicitly labeled partial with a limitation. New snapshots merge conformance route, flags, evidence and quality into reconstructed cases before persistence. Only the current engine can recompute a missing version; historical versions remain read-only. The production pipeline is statically wired and does not need injected registration.

Multipart request streams are bounded to MAX_UPLOAD_MB plus 64 KiB envelope overhead before formData parsing. File bytes are separately bounded; scenario identifiers and repeated query fields are validated. Shared src/contracts/filters.ts selects the full cohort before pagination.
