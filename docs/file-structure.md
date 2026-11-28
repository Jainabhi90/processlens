# Starter file structure

Each module has a reserved entrypoint so developers can begin on their own branch. Route placeholders return HTTP 501 until their APIs are implemented. Workspace pages display development status.

| Owner | Directory | Modules |
| --- | --- | --- |
| Abhi child agents | `src/core/` | ingestion, validation, reconstruction, compliance, evidence, benchmark |
| Abhi | `src/server/datasets/` | Persistence and dataset service |
| Abhi | `src/app/api/v1/datasets/` | Collection, detail, cases, case detail, export routes |
| Arya | `src/intelligence/` | discovery, analytics, root-cause, optimization, simulation, prediction, replay |
| Arya | `src/components/intelligence/` | Graph, analytics, optimization, simulation, prediction, replay, root-cause components |
| Arya | `src/app/(workspace)/` | process, intelligence, simulator, replay pages |
| Arya | `src/app/api/v1/datasets/[id]/` | analytics, alternatives, risk, replay, simulate routes |
| Goral | `src/components/workspace/` | navigation, overview, imports, cases, evidence, compliance, benchmark components |
| Goral | `src/app/(workspace)/` | layout, overview (`/`), imports, cases, cases/[caseId], compliance, benchmark pages |

Shared contracts are in `src/contracts/index.ts`. Use `src/fixtures/synthetic.ts` for visibly labeled local fixtures. Place tests in the matching `tests/core`, `tests/intelligence`, `tests/ui`, or `tests/integration` module directory.

The detailed current ownership matrix is [agent-handoffs.md](agent-handoffs.md). src/contracts/handoff.ts publishes function interfaces and src/fixtures/foundation.ts provides a manually calculated, cloned DatasetSnapshot. Fixtures are never production fallback data.
