# ProcessLens

Local-first process analysis workspace for PS-03. Built with Next.js App Router, Node 22, strict TypeScript, Zod, SQLite and Vitest.

## Start working

1. Clone the repository and switch to your assigned branch.
2. Use Node 22.23.3 (`nvm use`) and pnpm 12.3.4 (`corepack enable`).
3. Run `pnpm install --frozen-lockfile`.
4. Run `pnpm dev` and open http://127.0.0.1:3000.

| Developer | Branch | Primary scope |
| --- | --- | --- |
| Abhi | `feat/abhi-core-engine` | Ingestion, reconstruction, conformance, storage, dataset APIs |
| Arya | `feat/arya-intelligence` | Analytics, graph, optimization, simulation, prediction, replay |
| Goral | `feat/goral-workspace` | Workspace layout, overview, imports, cases, compliance, benchmark |

Before opening a PR, run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`. Abhi child agents target `feat/abhi-core-engine` and synchronize through the integration lead; do not merge unreviewed `main` work into child branches. Shared configuration, dependencies and contracts are maintained by Abhi.

The starter includes a health endpoint at `/api/v1/health`, a SQLite schema, and a labeled synthetic fixture in `src/fixtures`. Feature APIs and pages will be implemented on the assigned branches. No external credentials are required.

See [architecture](ARCHITECTURE.md) and [API contracts](docs/api-contracts.md) for ownership and integration boundaries.

See [starter file layout](docs/file-structure.md) for the module and route locations.

Five-agent execution uses [isolated handoffs](docs/agent-handoffs.md), [frozen contract decisions](docs/contract-decisions.md) and the [engineering ledger](docs/engineering-ledger.md). Read AGENTS.md before editing. Foundation readiness is distinct from feature/release acceptance.

## Hosted workspace

Vercel uses durable Supabase storage. Configure server-only `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, and apply [the private workspace schema](docs/durable-storage.sql). See [deployment and verification notes](docs/product-experience.md) for browser workspace access, platform upload limits, sample data and acceptance checks. Local development uses SQLite when Supabase is not configured.

Hosted workspace storage now uses a connected **private Vercel Blob store** (server-only `BLOB_READ_WRITE_TOKEN`, or `BLOB_STORE_ID` plus OIDC). Supabase is optional. See [durable storage and import behavior](docs/product-experience.md).
