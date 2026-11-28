# Architecture and ownership

ProcessLens uses a local-first Next.js App Router modular monolith. Node 22 provides SQLite via `node:sqlite`; use a single server process, persistent `.data` directory and explicit transactions for immutable normalized dataset and derived snapshot persistence. The core and intelligence layers must remain pure TypeScript independent of React, HTTP and storage.

| Owner | Branch | Paths |
|---|---|---|
| Abhi | `feat/abhi-core-engine` | `src/contracts`, `src/core`, `src/server`, `src/fixtures`, base dataset API, CI, core and integration tests |
| Arya | `feat/arya-intelligence` | `src/intelligence`, `src/components/intelligence`, advanced pages and intelligence API subroutes, intelligence tests |
| Goral | `feat/goral-workspace` | `src/components/workspace`, workspace layout and overview/imports/cases/compliance/benchmark pages, UI tests |

An existing scaffold is already on main. AB-01 completion is isolated on feat/abhi-core-engine, with five child implementation branches based on its verified foundation commit. Shared dependencies and contracts are maintained by the central integration lead. Each module consumes the same dataset-scoped snapshot. [Five-agent ownership and handoffs](agent-handoffs.md) supersedes the coarse Abhi row above; [contract decisions](contract-decisions.md) freezes unspecified interface details.

## Security and runtime

Bind development and production to loopback. Ignore uploaded spreadsheets, environment secrets and persistence. Validate all incoming data; limit uploads to 10 MB and enforce archive structure, expanded size, allowed sheet names and row limits at ingestion. Avoid executing workbook content. Use dataset IDs as database keys, not file names. Separate validation errors from sanitized internal errors. The scaffold exposes a health endpoint and reserved dataset routes that return HTTP 501 until implemented. Implement these checks alongside the corresponding ingestion and dataset endpoints. Hosted deployment is outside the local-first MVP; build verification runs in CI.
