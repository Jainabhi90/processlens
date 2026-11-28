# API contract

Prefix `/api/v1`. Dataset reads use `/datasets/:id`. All dataset responses have `{data,meta}` or `{error:{code,message,details?}}`. `meta` includes datasetId, schemaVersion and engineVersion. Return 400 malformed, 404 unknown, 413 oversized, 422 invalid workbook and sanitized 500. Shared types live in `src/contracts/index.ts`.

| Method and path | Owner |
|---|---|
| POST /datasets | Abhi |
| GET /datasets | Abhi |
| GET /datasets/:id | Abhi |
| GET /datasets/:id/cases | Abhi |
| GET /datasets/:id/cases/:caseId | Abhi |
| GET /datasets/:id/export | Abhi |
| GET /datasets/:id/analytics | Arya |
| GET /datasets/:id/alternatives | Arya |
| GET /datasets/:id/risk?asOfMs= | Arya |
| GET /datasets/:id/replay | Arya |
| POST /datasets/:id/simulate | Arya |

Case filters: status, priority, complexity, site, channel, variant, q, page, pageSize (1–100). Case list returns CasePage, detail returns CaseDetail, metadata returns DatasetMetadata. The collection list returns DatasetMetadata[] and meta.datasetId=null. Export uses the same case predicate without page/pageSize. Unknown filters reject. No deviation filter is currently published.

POST /datasets returns ImportResult with ready/partial/rejected states and event disposition counts. Rejection uses HTTP 422 and error.details=ImportResult; ready/partial uses 201. Imports must finish analysis and commit atomically before claiming readiness.

Null is unknown and zero is measured zero. Times are epoch milliseconds, displayed in IST. All future endpoint implementations require validation, consistent evidence references and dataset IDs. The scaffold implements `/health`. Dataset route entrypoints remain HTTP 501 until their owners implement them. No production fixture fallback is permitted.

Intelligence response types are Analytics, AlternativesResult, RiskResponse, ReplayTimeline or ReplaySnapshot, and SimulationResult in src/contracts/handoff.ts. Risk requires asOfMs; replay accepts optional cursor. SimulationRequest is the interventions-array object, not the legacy single-activity helper schema. BenchmarkExport and BenchmarkRow define JSON export; CSV serializes the same rows. See [contract decisions](contract-decisions.md) for exact filter, timing, evidence and failure semantics, and [handoffs](agent-handoffs.md) for five-agent ownership.
