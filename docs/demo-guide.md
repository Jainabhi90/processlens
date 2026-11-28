# ProcessLens Standalone Workspace Demo & QA Guide

- **Branch**: `feat/goral-workspace`
- **Commit SHA tested**: `ec5b3bde5a7a0411838dc47f101f0c088c9101e2` (`ec5b3bd`)
- **Scope**: Standalone, API-independent workspace shell, dataset selector state, and module UIs (GO-01 through GO-06)

---

## 1. Local Startup Instructions

### Prerequisites
- **Node.js**: `22` (see `.nvmrc` and `package.json` `engines.node`: `>=22 <23`)
- **pnpm**: `12.3.4` (see `package.json` `packageManager`: `pnpm@12.3.4`)

### Install & Run
```bash
# 1. Select Node 22 and activate pnpm 12.3.4
nvm use 22
corepack enable

# 2. Install locked dependencies (allow esbuild@0.21.5 build script if prompted by pnpm 12)
pnpm install --frozen-lockfile

# 3. Start the local-first dev server (bound to loopback)
pnpm dev
# Note: if running without a repo pnpm-workspace.yaml after esbuild approval:
# pnpm --config.verify-deps-before-run=false dev
```

Open **`http://127.0.0.1:3000`** in Chrome.

---

## 2. Current Workspace Walkthrough

The workspace shell (`src/app/(workspace)/layout.tsx` and `src/components/workspace/navigation/WorkspaceShell.tsx`) frames all nine App Router destinations in a navy, teal, and neutral palette with visible `:focus-visible` keyboard outlines, a skip link (`#workspace-main`), a persistent desktop sidebar (`>= 960px`), a modal mobile navigation drawer (`< 960px`), and a header `DatasetSelector` backed by `WorkspaceDatasetProvider` (showing `Dataset unavailable (API pending)` on normal routes until `GET /api/v1/datasets` is wired).

| Route | Current UI Behavior | Integration Boundary |
| --- | --- | --- |
| `/` (Overview) | Honest empty state (`No dataset imported yet`) linking to `/imports`; `OverviewDashboardView` ready for prepared metrics (`0` shown as `0`, `null` as `Unknown`). | **Pending integration**: dataset selection, metric calculation, and API wiring. |
| `/imports` (Imports) | Reusable `WorkbookImportForm` with verified `Procurement` scenario selector, single-file `.xlsx` picker (`10 MB` limit), filename/size display, Replace/Clear controls, unsupported-extension errors, disabled `Import workbook` button, and empty `ImportValidationReport`. | **Pending integration**: live workbook import (`POST /api/v1/datasets`), workbook parsing, dataset history, and active-dataset updates. |
| `/cases` (Case Explorer) | Honest empty state linking to `/imports`; `CaseListView` ready for prepared `CaseResult` rows displaying case ID, status, route, elapsed duration/kind, and all flags. | **Pending integration**: server filters (`status`, `priority`, `complexity`, `site`, `channel`, `variant`, `q`), server pagination, and `GET /api/v1/datasets/:id/cases`. |
| `/cases/[caseId]` (Case Detail) | Displays requested case ID and honest unavailable state until dataset persistence and case-detail APIs are integrated; `CaseDetailView` ready for observed/expected paths, ordered IST activity timeline, wait/process minutes, longest wait, flags, data quality, and source event IDs (`Missing evidence` when absent). | **Pending integration**: live case & evidence resolution (`GET /api/v1/datasets/:id/cases/:caseId`). |
| `/compliance` (Compliance) | Honest empty state linking to `/imports`; `ComplianceView` ready for five fixed categories (`Mandatory gaps`, `Unauthorized routes`, `Review / rework`, `Incomplete cases`, `Evidence gaps`) with prepared counts/denominators, `Pending`/`Final`, `Complete evidence`/`Partial evidence`, multiple flags per case, and `/cases/[caseId]` drilldowns. | **Pending integration**: finding classification, totals, filters, and live evidence resolution. |
| `/benchmark` (Benchmark Lab) | Reuses GO-03 `WorkbookImportForm` and GO-04 formatters; displays selected scenario (`Procurement`), dataset badge (`None loaded` until supplied), empty results state, and disabled `Import workbook`, `Download CSV`, and `Download JSON` actions. | **Pending integration**: live workbook import, CSV/JSON downloads (`GET /api/v1/datasets/:id/export`), and accuracy scoring. |
| `/process`, `/intelligence`, `/simulator`, `/replay` | Starter placeholder pages inside the shared workspace shell. | **Pending integration**: intelligence modules & APIs (owned separately). |

### Pending Integration Scope
The following capabilities remain **Pending integration** until backend ingestion, persistence, query, and export APIs are connected:
- **Live workbook import** (`POST /api/v1/datasets`, workbook parsing, and dataset history)
- **Dataset switching** (`GET /api/v1/datasets` and `GET /api/v1/datasets/:id` live wiring)
- **Server filters and pagination** (`status`, `priority`, `complexity`, `site`, `channel`, `variant`, `q`, `page`, `pageSize`)
- **Live evidence resolution** (persisted case detail, source event lookups, and finding classification/totals)
- **CSV/JSON downloads** (`GET /api/v1/datasets/:id/export`)

### Synthetic Fixture Reference
All standalone UI unit tests and local previews use synthetic data from `src/fixtures/synthetic.ts` (for example, `datasetId: 'synthetic-demo'`, `scenario: 'procurement'`, `caseId: 'SYN-1'`, `elapsedMin: 3`, `elapsedKind: 'final'`, `evidenceIds: ['SYN-E1', 'SYN-E2']`) or explicitly labeled synthetic test records, keeping `null` (`Unknown`) distinct from `0` (`0` / `0 min`) and displaying epoch timestamps in IST (`Asia/Kolkata`).

---

## 3. Verification Results on `ec5b3bd`

| Check | Status | Command / Reproduction | Actual Result |
| --- | --- | --- | --- |
| Typecheck | **Pass** | `pnpm --config.verify-deps-before-run=false typecheck` (`tsc --noEmit`) | Exit code `0`; 0 TypeScript errors (verified on `ec5b3bd` implementation). |
| Lint | **Pass** | `pnpm --config.verify-deps-before-run=false lint` (`eslint .`) | Exit code `0`; 0 ESLint errors or warnings (verified on `ec5b3bd` implementation). |
| Unit & Component Tests | **Pass** | `pnpm --config.verify-deps-before-run=false test` (`vitest run`) | Exit code `0`; 7 test files passed, 39 tests passed (`contracts.test.ts`: 2, `overview.test.ts`: 8, `imports.test.ts`: 9, `cases.test.ts`: 7, `compliance.test.ts`: 4, `benchmark.test.ts`: 3, `datasetSelection.test.ts`: 6). |
| Production Build | **Pass** | `pnpm --config.verify-deps-before-run=false build` (`next build --webpack`) | Exit code `0`; compiled cleanly across all workspace routes and `/api/v1/*`. |
| Consolidated GO-07 Desktop Browser Walkthrough (`>= 1280px`) | **User-verified (Pass)** | User ran all 8 checklist items against `http://127.0.0.1:3000` on `ec5b3bd`. | All 8 items passed at desktop width. |
| Consolidated GO-07 `375px` Browser Walkthrough | **User-verified (Pass)** | User ran all 8 checklist items at `375px` against `http://127.0.0.1:3000` on `ec5b3bd`. | All 8 items passed at `375px` with no horizontal overflow. |

### Earlier Module-by-Module User-Verified Browser Results
The following browser checks were explicitly confirmed as passed by the user at each preceding commit on `feat/goral-workspace`:
- **GO-01 Shell (`c8a43cc`) — User-verified**: Desktop navigation across all 9 sidebar links, **Cases** active highlight at `/cases/CASE-101`, and `375px` mobile drawer horizontal fit, `Tab`/`Shift+Tab` focus trapping, and `Escape` close + focus return.
- **GO-02 (`e0205ff`) — User-verified**: Overview empty state (`/`) with `/imports` link and temporary synthetic populated preview (`0`, `Unknown`, long variant path) at desktop width and `375px`.
- **GO-03 (`c679506`) — User-verified**: `/imports` keyboard access, `.xlsx` selection/clearing, unsupported-file error, disabled `Import workbook` action, and temporary synthetic partial validation report (`Partial` badge, `0`, `Unknown`, sheet/row/reason) at desktop width and `375px`.
- **GO-04 (`708a8ff`) — User-verified**: `/cases` empty state, `/cases/[caseId]` unavailable state, and temporary synthetic populated case list and detail views at desktop width and `375px`.
- **GO-05 (`605009d`) — User-verified**: `/compliance` empty state and temporary synthetic Compliance preview (multiple flags, pending finding, evidence labels, and case drilldown) at desktop width and `375px`.
- **GO-06 (`e2184db`) — User-verified**: `/benchmark` empty state and temporary synthetic populated Benchmark preview at desktop width and `375px`.
- **GO-01 Dataset Selector (`ec5b3bd`) — User-verified**: Temporary `/dataset-preview` keyboard dataset switching, stale case selection clearing, and return to `/cases` on switch from `/dataset-preview/cases/SYN-1` at desktop width and `375px`.

---

## 4. QA Checklist (Desktop & `375px`)

Verified on `ec5b3bd` at desktop width (`>= 1280px`) and mobile width (`375px × 812px`) against `http://127.0.0.1:3000`:

1. **Navigation** — **User-verified (Pass on `ec5b3bd`)**
   - Visit `/`, `/imports`, `/cases`, `/compliance`, `/benchmark`, `/process`, `/intelligence`, `/simulator`, and `/replay`.
   - Confirm only the matching sidebar link has active styling (`aria-current="page"`).
   - Visit `http://127.0.0.1:3000/cases/SYN-1` and confirm **Cases** remains highlighted.

2. **Mobile Keyboard Access (`375px`)** — **User-verified (Pass on `ec5b3bd`)**
   - Confirm `document.documentElement.scrollWidth <= window.innerWidth` (no horizontal overflow).
   - Press `Tab` to reach the header menu button, press `Enter`/`Space` to open the drawer.
   - Press `Tab` and `Shift+Tab` across all controls inside the drawer and confirm focus wraps within the dialog without escaping behind the backdrop.
   - Press `Escape` and confirm the drawer closes and focus returns to the menu toggle button.

3. **Overview (`/`)** — **User-verified (Pass on `ec5b3bd`)**
   - Confirm `Overview` heading, `No dataset loaded` badge, honest empty state (`No dataset imported yet`), and working `Go to Imports` link to `/imports`.
   - Verify no horizontal overflow at `375px`.

4. **Workbook Selection & Clearing (`/imports`)** — **User-verified (Pass on `ec5b3bd`)**
   - Use `Tab` and arrow keys to focus the **Scenario** `<select>` (`Procurement`) and `.xlsx` `<input type="file">`.
   - Select a `.xlsx` file and confirm filename + size appear, then test **Replace file** and **Clear file** (confirm focus returns to the file input on clear).
   - Select a non-`.xlsx` file (e.g., `.csv` via All Files) and confirm the `Invalid file` error banner appears without staging the file.
   - Confirm `Import service is pending` notice is visible and **Import workbook** stays `disabled`.
   - Confirm empty `No validation report yet` state and zero horizontal overflow at `375px`.

5. **Case Explorer (`/cases` and `/cases/[caseId]`)** — **User-verified (Pass on `ec5b3bd`)**
   - On `/cases`: confirm honest empty state with working `Go to Imports` link and no search/filter/pagination controls.
   - On `/cases/SYN-1`: confirm `Case SYN-1` heading, `Case data unavailable` state, **Back to Cases** (`/cases`), `Return to Cases`, and `Go to Imports` links, and zero horizontal overflow at `375px`.

6. **Compliance (`/compliance`)** — **User-verified (Pass on `ec5b3bd`)**
   - Confirm `Compliance` heading, `No dataset loaded` badge, honest empty state (`No compliance findings yet`) with working `Go to Imports` link, and zero horizontal overflow at `375px`.

7. **Benchmark Lab (`/benchmark`)** — **User-verified (Pass on `ec5b3bd`)**
   - Confirm `Scenario: Procurement` and `Benchmark dataset: None loaded` badges, reused `WorkbookImportForm` (`.xlsx` picker + clear/replace), `Export pending` notice, empty `No benchmark results yet` panel, and **Import workbook**, **Download CSV**, and **Download JSON** all `disabled`.
   - Verify zero horizontal overflow at `375px`.

8. **Dataset Selector API Pending State** — **User-verified (Pass on `ec5b3bd`)**
   - Confirm the header dataset selector is `disabled`, displays `Dataset unavailable (API pending)` (`API pending` pill at `>= 768px`), and fits cleanly inside the `375px` header without horizontal scrolling.
