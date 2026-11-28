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

Case filters: status, priority, complexity, site, channel, variant, q, page, pageSize (1–100). Null is unknown and zero is measured zero. Times are epoch milliseconds, displayed in IST. All future endpoint implementations require validation, consistent evidence references and dataset IDs. The scaffold implements `/health`. Dataset route entrypoints are reserved and return HTTP 501 until their owners implement them.
