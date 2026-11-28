# Five-agent handoff

The final acceptance-only assignment is docs/final-agent-launch.md. Its exclusive test scopes and published Notion launch SHA supersede the historical Antigravity module scopes below. Arya personally completes I1–I7 and Goral personally completes W1–W7; no acceptance agent may modify their production code.

The integration lead owns AB-01/AB-06. Antigravity agents implement AB-02 through AB-05 in isolated directories, not this integration checkout. Read the complete Master PRD and named assignment PDFs before starting. Source originals on this machine are `/Users/abhijain/Downloads/ProcessLens_Master_PRD_v2.pdf` and `/Users/abhijain/Downloads/ProcessLens_Developer_Module_Assignment.pdf`. All four official workbooks are in `/Users/abhijain/Documents/ChatGPT/hackathon/sources/participant-pack`. Do not commit uploads or private files.

All five child branches must start at the foundation commit recorded in docs/engineering-ledger.md. Existing branches with unrelated work must be preserved and reported as blocked until their author coordinates the foundation merge. Never reset them. Technical readiness does not replace required human review.

| Agent | Branch | Owned implementation and test paths | Public exports and contracts | Dependency status |
| --- | --- | --- | --- | --- |
| AG-01 | feat/abhi-ingestion | src/core/ingestion/**, src/core/validation/**; tests/core/ingestion/**, tests/core/validation/** | ingestWorkbook: IngestWorkbook; validateDataset: ValidateDataset | Independent: XLSX bytes -> IngestionOutput. No persistence calls. |
| AG-02 | feat/abhi-reconstruction | src/core/reconstruction/**; tests/core/reconstruction/** | reconstructCases: ReconstructCases | Independent: ReconstructionInput -> CaseResult[]. Use synthetic normalized events. |
| AG-03 | feat/abhi-conformance | src/core/compliance/**, src/core/evidence/**; tests/core/compliance/**, tests/core/evidence/** | evaluateConformance: EvaluateConformance; resolveEvidence: ResolveEvidence | Independent: ConformanceInput -> ConformanceResult[]. Use manually calculated CaseResult fixture. |
| AG-04 | feat/abhi-api-storage | src/server/** except src/server/export/** and lead-owned config.ts/http.ts; base API routes listed below; tests/core/api/** | datasetService: DatasetService from src/server/datasets | Storage/HTTP independently testable with injected domain functions. Full import waits for AG-01/02/03. |
| AG-05 | feat/abhi-benchmark-export | src/core/benchmark/**, src/server/export/** if needed, dataset export route; tests/core/benchmark/**, tests/core/regression/** | buildBenchmarkExport: BuildBenchmarkExport; serializeBenchmarkCsv: SerializeBenchmarkCsv | Pure export and independent fixture tests are independent. HTTP wiring waits for DatasetService. |

AG-04 base API route files are `src/app/api/v1/datasets/route.ts`, `[id]/route.ts`, `[id]/cases/route.ts`, `[id]/cases/[caseId]/route.ts`. It owns migrations under src/server/migrations. All handlers must run in Node runtime; export `runtime='nodejs'` in implemented route files. AG-05 owns only `[id]/export/route.ts`. Arya owns analytics, alternatives, risk, replay and simulate subroutes. Prefixes in this paragraph are relative to src/app/api/v1/datasets unless otherwise stated.

Canonical entrypoints use ingestion, validation, reconstruction, compliance, evidence and benchmark. The original empty ingest/reconstruct/conformance/data-quality/export placeholders were renamed during AB-01 to remove contradictory module names. No feature implementation was removed.

## Shared handoff

- src/contracts/index.ts: exact canonical PRD objects and boundary schemas.
- src/contracts/handoff.ts: DatasetSnapshot, DatasetService, pure function signatures, intelligence and benchmark contracts.
- src/fixtures/foundation.ts: getFoundationFixture(), labeled cloned input/result/conformance fixture, with manual chapter 16 timing answers.
- src/fixtures/synthetic.ts: preserved small example; no production imports.
- docs/contract-decisions.md: normative implementation choices for fields the PRD leaves unspecified.
- docs/api-contracts.md: endpoint behavior and ownership.

Required test focus: AG-01 T07-T09/T12 and T21 backend; AG-02 T01/T02/T05-T07/T10; AG-03 T03-T05/T20; AG-04 T11/T14/T20; AG-05 T14/T23 and independent T01-T12 regression. T12 runs through the actual engine on all supplied files, not a parser-only inspection. Procurement expected values remain regression constants in tests, never runtime branches.

AG-04 may provide dependency injection only in explicit test/development composition. Incomplete production upstream dependencies return explicit NOT_IMPLEMENTED/501. Never persist synthetic snapshots for real imports. AG-05 independent tests must calculate expected results separately from engine outputs. Missing upstream implementation must be reported without delaying independent pure-function work.

## Completion and integration

Before coding, report pwd, branch, base SHA, dirty state and owned paths. Before handoff, report head SHA, actual command outputs, unresolved issues and PR URL. Commit only owned changes, push your branch if permitted, and create a draft PR targeting feat/abhi-core-engine. Dependency/shared contract updates require lead review.

Only the lead integrates, in order AG-01, AG-02, AG-03, AG-04, AG-05. Each review fetches remote, verifies head/base, inspects incremental diff and ownership, tests algorithms/security and checks exact-head CI. After core acceptance Arya reviews Abhi core, then the lead merges the reviewed core PR into main before Arya/Goral integration. No release tag before actual release gates.


## Accepted core takeover checkpoint, 28 November 2026 IST

AG-01 through AG-05 have been reviewed and merged through their existing PRs #4-#8 into feat/abhi-core-engine. Core code checkpoint: 50013c613c5b46d02a29c1ba544c9ff3b6295a4d. Canonical service exports datasetService from src/server/datasets/service.ts. Consumers use getDatasetSnapshot(id), listCases(id, filters) and getCase(id, caseId), with explicit selected dataset identity. See src/contracts/handoff.ts for exact return shapes; full health and conformance are now persisted. Shared filters are src/contracts/filters.ts. Production composition requires no registration.

All 198 core tests and build pass; official and actual unseen XLSX imports, exports, filter parity, evidence isolation and restart have HTTP evidence. Teammates should consume this accepted core checkpoint rather than historical candidate worktrees. Main publication still requires independent Arya review, Goral Issue #13 canonical Finding compatibility, Arya Issues #11/#14 and remaining UI/intelligence product gates. Latest-main candidate retains 11 Finding type errors and three independent optimization guard failures. No main merge or release tag is authorized by these internal acceptance results.
