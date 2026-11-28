# ProcessLens Workspace Demo & QA Guide

- **Branch**: `feat/goral-workspace-integration` (reconciled with `origin/main` `9167f69`)
- **Scope**: Integrated workspace shell, dataset provider, real workbook import, Overview, Case Explorer, Case Detail, and Benchmark Lab (W1–W4, W6, W7)

---

## 1. Local Startup Instructions

### Prerequisites
- **Node.js**: `22` (see `.nvmrc` and `package.json` `engines.node`: `>=22 <23`)
- **pnpm**: `12.3.4` (see `package.json` `packageManager`: `pnpm@12.3.4`)

### Install, Build & Run
```bash
nvm use 22
corepack enable
pnpm install --frozen-lockfile
pnpm build
DATA_DIR=/tmp/processlens-demo-data pnpm start
```

Open **`http://127.0.0.1:3000`** in Chrome.

---

## 2. Integrated Workspace Walkthrough

| Route | Integrated Behavior |
| --- | --- |
| **Header Dataset Selector (W1)** | Loads persisted datasets from `GET /api/v1/datasets`, preserves valid selection across refresh via `sessionStorage`, shows `loading` / `empty` / `error` / `ready` states, clears stale case state on switch, and aborts/ignores superseded requests. |
| **`/imports` (W2)** | Checks `GET /api/v1/health`, submits multipart `file` + `scenario` (`procurement`, `client-delivery`, `it-incident`, `onboarding`) to `POST /api/v1/datasets`, prevents double submission, renders `Ready` / `Partial` / `Rejected` disposition counts and sheet/row/reason issues (including HTTP 422, 400, 413, and sanitized 500), refreshes dataset history on accepted imports, and preserves selection on rejection. |
| **`/` Overview (W3)** | Reads active dataset metadata (`GET /api/v1/datasets/:id`), analytics (`GET /api/v1/datasets/:id/analytics`), and process variants (`GET /api/v1/datasets/:id/process`). Displays Total, Completed, Incomplete, Final vs Observed Median Elapsed Time, Leading Bottlenecks, and Top Variants. Links Completed/Incomplete cards to `/cases?status=Completed` and `/cases?status=In%20progress`. Missing backend `mandatoryGaps` renders as `Unknown`. |
| **`/cases` & `/cases/[caseId]` (W4)** | Queries `GET /api/v1/datasets/:id/cases` and `cases/:caseId` with URL-synced canonical filters (`q`, `status`, `priority`, `complexity`, `site`, `channel`, `variant`), server pagination (`25` default / `100` max), dataset-scoped case links, IST timestamps, ordered activities, observed/completed/expected SOP paths, case attributes, issues, and source event row references. |
| **`/benchmark` (W6)** | Reuses W2 import (`uploadWorkbookToApi` + `refreshDatasets`), W4 case listing (`fetchCaseListPage`), and canonical `GET /api/v1/datasets/:id/export?format=csv|json` (without pagination params) so exports contain the complete filtered cohort. |
| **`/compliance` (W5)** | Displays honest empty state (`No compliance findings yet`) until the backend compliance/findings endpoint is published. |

---

## 3. Verification Results

- **375×812 `/benchmark` Long-ID `StatusLabel` Retest (`ds_b35ff89e-b610-432d-9309-bad9367231e6`) — PASS**:
  - Top context pill (`Benchmark dataset: w7-long-dataset-name-rete...`): `x=14, width=347` (`right=361px <= 375px`) with ellipsis truncation.
  - Results header pill (`Dataset: w7-long-dataset-name-retest.xlsx (d...`): `x=35, width=305` (`right=340px <= 375px`) with ellipsis truncation.
  - Zero horizontal viewport scrolling (`html` and `body` width `375px`, horizontal wheel scroll unchanged).

## 4. Remaining Work

| Open Item | Owner | Dependency | Retest Steps |
| --- | --- | --- | --- |
| **W5 Compliance live wiring** (`/compliance`) | Abhi / Codex (backend API) + Goral (UI wiring) | Publish canonical `GET /api/v1/datasets/:id/compliance` (or `.../findings`) returning dataset-level `Finding[]`, category totals (`mandatory_gaps`, `unauthorized_routes`, `review_rework`, `incomplete_cases`, `evidence_gaps`), denominators, and `pending`/`final` status for `toComplianceFindingRecord`. | 1. Import a workbook with combined flags, incomplete cases, and evidence gaps.<br>2. Open `/compliance`, verify category totals/denominators reconcile with server response, filter by category, and click `/cases/[caseId]?datasetId=...` drilldowns. |
| **W3 Mandatory Gaps count on Overview** (`/`) | Abhi / Codex (backend API) + Goral (Overview wiring) | Expose `mandatoryGaps` count on `DatasetMetadata` (`GET /api/v1/datasets/:id`) or `ProcessAnalyticsSummary` (`GET /api/v1/datasets/:id/analytics`), plus a matching `/cases` filter if KPI linking is desired. | 1. Import a workbook with mandatory SOP gaps.<br>2. Open `/` and confirm `Mandatory Gaps` matches the server count (keeping `0` distinct from `Unknown`). |
