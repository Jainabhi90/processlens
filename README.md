# ProcessLens

Local-first process analysis workspace for PS-03. Built with Next.js App Router, Node 22, strict TypeScript, Zod, SQLite and Vitest.

## Start working

1. Clone the repository and switch to your assigned branch.
2. Use Node 22 (`nvm use`) and pnpm 12.3.4 (`corepack enable`).
3. Run `pnpm install --frozen-lockfile`.
4. Run `pnpm dev` and open http://127.0.0.1:3000.

| Developer | Branch | Primary scope |
| --- | --- | --- |
| Abhi | `feat/abhi-core-engine` | Ingestion, reconstruction, conformance, storage, dataset APIs |
| Arya | `feat/arya-intelligence` | Analytics, graph, optimization, simulation, prediction, replay |
| Goral | `feat/goral-workspace` | Workspace layout, overview, imports, cases, compliance, benchmark |

Before opening a PR, run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`. Merge the latest `main` before review. Shared configuration, dependencies and contracts are maintained by Abhi.

The starter includes a health endpoint at `/api/v1/health`, a SQLite schema, and a labeled synthetic fixture in `src/fixtures`. Feature APIs and pages will be implemented on the assigned branches. No external credentials are required.

See [architecture](ARCHITECTURE.md) and [API contracts](docs/api-contracts.md) for ownership and integration boundaries.

See [starter file layout](docs/file-structure.md) for the module and route locations.
