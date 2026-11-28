# Architecture and ownership

Current five-agent boundaries and foundation decisions are maintained in [docs/agent-handoffs.md](docs/agent-handoffs.md) and [docs/contract-decisions.md](docs/contract-decisions.md). Those documents supersede the coarse Abhi ownership below.

ProcessLens uses a local-first Next.js App Router modular monolith. Node 22 provides SQLite via `node:sqlite`; use a single server process, persistent `.data` directory and explicit transactions for immutable normalized dataset and derived snapshot persistence. The core and intelligence layers must remain pure TypeScript independent of React, HTTP and storage.

| Owner | Branch | Paths |
|---|---|---|
| Abhi | `feat/abhi-core-engine` | `src/contracts`, `src/core`, `src/server`, `src/fixtures`, base dataset API, CI, core and integration tests |
| Arya | `feat/arya-intelligence` | `src/intelligence`, `src/components/intelligence`, advanced pages and intelligence API subroutes, intelligence tests |
| Goral | `feat/goral-workspace` | `src/components/workspace`, workspace layout and overview/imports/cases/compliance/benchmark pages, UI tests |

The shared foundation goes through `feat/abhi-bootstrap` and a PR into the verified default branch. All three feature branches begin at the resulting commit. Shared dependencies and contracts are maintained by Abhi. Each module consumes the same dataset-scoped snapshot.

## Security and runtime

Bind development and production to loopback. Ignore uploaded spreadsheets, environment secrets and persistence. Validate all incoming data; limit uploads to 10 MB and enforce archive structure, expanded size, allowed sheet names and row limits at ingestion. Avoid executing workbook content. Use dataset IDs as database keys, not file names. Separate validation errors from sanitized internal errors. The scaffold exposes a health endpoint and reserved dataset routes that return HTTP 501 until implemented. Implement these checks alongside the corresponding ingestion and dataset endpoints. Hosted deployment is outside the local-first MVP; build verification runs in CI.
