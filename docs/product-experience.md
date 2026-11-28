# Product experience and durable storage

The Vercel deployment uses a connected private Vercel Blob store in Mumbai. This removes the unresolved manual Supabase server-key dependency. Supabase remains an optional adapter when no Blob connection is configured. SQLite remains available for local, offline use. Vercel never falls back to a temporary filesystem database. Accepted input, reconstruction, conformance and import health are stored together in one immutable JSON bundle. A small metadata record is published only after the bundle is durable. A retry repairs an interrupted metadata write. Identical inputs share a deterministic owner-scoped ID. Rejected imports do not publish a dataset.

## Configuration

Connect a **private** Blob store to the Vercel project for Preview and Production. The connection provisions `BLOB_READ_WRITE_TOKEN` on the server. The SDK also supports `BLOB_STORE_ID` with Vercel OIDC. Never expose storage credentials through `NEXT_PUBLIC_` variables. No public Blob URLs are sent to clients. Blob is explicitly selected when its connection is configured; an outage does not fall back to another adapter. Dataset listings read the workspace’s small metadata documents, not every analysis bundle. This document storage approach suits immutable workbook analyses; a large collaborative workload would benefit from a database index and quotas.

For optional Supabase storage, apply `docs/durable-storage.sql` to a dedicated Supabase project. It enables RLS, denies client access, and grants the server only SELECT and INSERT. The schema was provisioned in the separate ProcessLens project, Mumbai region. EduOs was not modified.

Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the Vercel project's Preview and Production environments. Use a modern server secret key, mark it sensitive, and never prefix it with `NEXT_PUBLIC_`. The application sends it only in server-to-server headers. `/api/v1/health` checks the configured store and returns HTTP 503 if it cannot be reached.

Direct Vercel uploads are capped at 4 MiB, leaving room below the platform's 4.5 MB request-body limit. Local uploads retain the configured maximum of 10 MiB. The Imports page reads its actual limit from health. Supporting larger hosted workbooks would require a direct-to-storage upload flow.

## Workspace access

An upload creates an unguessable HttpOnly, Secure, SameSite=Strict workspace cookie, valid for one year. Only its SHA-256 hash is stored as the owner key. Every remote read and deduplication query is scoped to that hash. Another browser cannot read an upload by knowing its dataset ID. A new service instance reads the same durable snapshot.

This is a browser-owned workspace, not an account system: clearing cookies loses access, and it does not synchronize across devices. The Imports guide discloses this. Account recovery, collaboration, deletion/retention controls and per-user quotas remain future product work; do not describe this as a fully managed enterprise workspace.

## Sample and onboarding

The built-in Sample · Procurement dataset is authored fictional teaching data. Its workbook is generated deterministically and runs through the same ingestion, validation, reconstruction and conformance pipeline. No test fixtures or uploaded files are imported into production code, and no storage error silently replaces a user's dataset with sample results. The sample is always disclosed in the workspace.

Download `/api/v1/examples/sample` for the exact example workbook, or `/api/v1/examples/template` for one replaceable case and a Read_me sheet. Imports lists all five required sheets and their columns.

## Review checklist

- Fresh browser: sample overview, measured path durations, mandatory-control count and largest-queue investigation link.
- Imports: sample/template downloads, invalid workbook feedback, real import, validation details and overview action.
- Cases/Compliance: source evidence, expected vs observed paths, missing-control disclosure and dataset-scoped links.
- Intelligence: filtered counts and metrics agree; risk explicitly covers the whole dataset.
- Simulator: activities come from the dataset; switching datasets cancels requests; changing inputs clears previous results.
- Discovery: primary observed path establishes reading order; keyboard-selectable nodes; accessible table alternative.
- Replay: timeline controls, labeled seek range and historical state counts.
- Benchmark: paginated rows, real longest-wait values and full-dataset CSV/JSON export.
- New browser/cookie: another workspace's dataset ID returns not found.
- Reload and a new deployment: uploaded data survives, provided the same workspace cookie is retained on the same host.

## Validation boundaries

Unit and integration checks are recorded in the PR. A fake document/HTTP stores exercise failure, isolation and persistence semantics in automated tests; this does not replace real hosted storage acceptance. Verify real import, reload, export and isolation against the deployed preview before promotion. Preserve existing deployment protection and independent review requirements.

## Import interaction

The upload form appears before preparation help. A three-step strip explains the journey. Choosing a file enables **Import & analyze** after connection checks. While submitting, file and scenario changes are locked. A successful upload refreshes and selects its exact dataset before navigating to Overview. Failed selection stays on Imports with a retry action. Connection retries preserve the selected file. Rejections expose sheet/row diagnostics and a template link, without presenting sample metrics as the user’s results. Intelligence cards show the observed finding and next step first; evidence, statistics and limitations remain available through disclosure controls.

Hosted acceptance on preview commit e156a13 imported a separate workbook with three completed cases (E2E-001 through E2E-003), 24 events, and approval timestamps shifted by 17 minutes. The browser automatically selected that dataset and navigated to Overview: median 158 min, largest average queue 100.33 min. Reload retained it; case E2E-001 showed 150 min elapsed and 77 min approval wait. Compliance used a denominator of three with no findings. Simulation at 30% approval wait reduction affected three cases, excluded none, saved 90.3 min, and projected median 133.4 min. Downloaded CSV had exactly the three imported IDs. Discovery showed four activities and three transitions. Replay advanced from 09:00 to the first event at 09:06 and changed E2E-001 from waiting to processing. An incompatible one-sheet workbook was rejected with all five missing required sheets named. Mobile import at 390px had no document overflow.

This run exposed a separate risk presentation defect: completed cases were converted to active waiting records. The subsequent fix excludes cases with terminal evidence from the active risk roster while retaining historical cases for training. A regression runs the real sample pipeline and verifies only its six unfinished cases remain. Exploratory comparisons and case source details now start collapsed.

The hosted HTTP acceptance suite also verified owner-scoped deduplication; metadata, cases, case detail, process, analytics, compliance, alternatives, replay and risk responses; a High-priority cohort of one; simulation; CSV timing parity; 422 rejection; and 404 denial from a new workspace. Final browser acceptance on cbcce6b confirmed completed uploads yield zero active risks, exploratory comparisons start collapsed, and file rejection shows a short missing-sheet list with the full report collapsed. The final feedback pass additionally labels selection without claiming validation, clears stale errors when changing files, distinguishes connecting from unavailable, and focuses the rejection message.
