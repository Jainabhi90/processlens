# Pending delivery disposition, 28 November 2026 IST

## PR #21 prerequisite

During review, Arya externally merged PR #21 into main at bec4c0152ced3130efb4022726c3a51272f005a3. Main push CI 46167756519 passes. GitHub still has no submitted independent review, so the review-evidence gap and A3 remain open. Codex did not perform this merge. The intake checkpoint below is retained as history.

At review start, PR #21 was open at f7a7819a5ad6806b94f597dd0b54399eedcbec73, with exact-head merge-candidate CI 46167215882 successful and no submitted independent review. Main remains 9dacbbca925a89b9a4ac76e55e3fae6722a30b39. No merge is permitted without the applicable independent approval. A3 remains open.

## AG-03: preserve, HOLD, do not integrate feature delivery

Exact remote head: 31f315afc6f64f57762034445a5c8b0773b1cfb9 on feat/final-optimization-simulation. Merge base is 9dacbbc, not the approved launch. Eight changed production/test files implement the superseded I3/I4 assignment. At intake there was no actual PR and no GitHub Actions run for this head. Local frozen install/typecheck/lint/330 tests/build pass; this is independent reproduction of the report, not feature acceptance.

Compared with the latest published Arya optimization-correction head 2b4844494db4b717f109a68484c40794c5a65bd6: the relevant optimization/simulation/endpoint/page baseline matches main. Published Arya simulation branch 6af2d55997adb95887ced517884c8c62b0a06d4b adds no newer delivered I3/I4 correction. Unpublished owner changes cannot be verified remotely. Arya remains sole I1–I7 production owner; this implementation must not be merged as a competing owner branch. It remains preserved for Arya's later explicit adoption or selective reuse after safety corrections. No production file was changed by this review.

Eight independent probes yield two passes (0% identity/source immutability; actual overlap rejection) and six failures:

1. Delta uses baseline minus projected, contradicting the frozen projected-minus-baseline contract.
2. Simulation accepts a canonical review verdict / REQUIRED_STEP_GAP that isSafeConforming rejects.
3. Null elapsed can enter simulation eligibility.
4. Negative processMin can enter simulation eligibility.
5. Unsupported intervention is not explicitly rejected.
6. Optimization accepts the same unsafe canonical review cohort. Optional selective helper calls are not equivalent to the canonical safe-conformance guard, and the production alternatives route does not pass retained conformance into the new optional argument.

executeSimulation does not re-evaluate conformance after projection; case/SOP inputs are unused. Static inspection also finds unbounded request.json and a simulator POST lacking abort/dataset correlation or result reset across dataset changes. These are inspection findings, not claimed browser race reproductions.

Actual production HTTP: imported the official procurement workbook via multipart, then executed persisted-dataset simulations. 0% identity and all persisted cases unchanged pass. A 50% intervention returns mean delta +104.585 while projected minus baseline is -104.58500000000004. reduceRework returns HTTP 200 instead of an explicit unsupported response. Actual browser at /simulator shows the disabled 'Dataset unavailable (API pending)' selector and asks to select/import a dataset, despite the successful API import. Active-data browser simulation is BLOCKED by workspace wiring; it is not accepted or replaced with injected provider state.

Disposition: HOLD. No PR created for unsafe overlapping feature work, no CI success claimed remotely, no I3/I4 gate checked. Deferred owner decision: Arya must reconcile/reuse only corrected pieces on their authoritative branch; acceptance-only AG-03 may not continue these production edits.

## AG-05: preserve original, salvage only narrow nonduplicated service tests

Exact remote head: 2098874fd6c80cbb474f280ecd5033aa9f0785e0 on feat/final-product-acceptance, based on 9dacbbc. No PR/Actions run existed at this head at intake. Local frozen install/typecheck/lint/341 tests pass (22 added tests). Original commit/branch preserved. The reconciliation branch begins from approved f7a7819 and retains original author attribution by cherry-picking the source commit before narrowing the final tree. Production code is identical to the approved launch.

| Original file label | Canonical gate contribution | Actual level and disposition |
| --- | --- | --- |
| Q1 workbooks/unseen | Q1.1/Q1.2 partial | Direct engine/in-memory SQLite; no HTTP. Duplicates accepted public-scenario and unseen-workbook tests; not re-added. |
| Q2 switching/isolation | Q3.1 backend only | Hand-seeded SQLite queries; no selection, concurrency/race or browser. Existing backend isolation coverage; not re-added. |
| Q3 persistence/restart | Q3.2 partial | Closes/reopens a database connection in one process, not process/server restart. Useful full-snapshot/provenance/health assertions retained and strengthened under AG-01 core-security scope. |
| Q4 filter/export | Q3.2 partial | Service/direct handler calls with injected service, not network HTTP. Useful matrix retained under AG-01 scope, expanded to all seven filter dimensions with valid pageSize=25, complete pagination and a separate contract oracle. Original pageSize=200 bypassed HTTP validation; corrected. Duplicate export-error assertions omitted. |
| Q5 historical/simulation | Q4.1/Q4.2 partial | Pure-function positives miss the known intermediate historical-waiting and shuffled-row failures. Two new independent probes reproduce both failures. Incomplete safety suite not re-added as acceptance. |
| Q6 security/fixture | Q5.1/Q5.2 partial | Serializer/parser/source checks already present; not re-added. These do not establish HTTP upload/resource acceptance. |
| Q7 performance/offline | Q6.1/Q6.2 partial | Times ingestion/reconstruction/conformance only, without persistence/HTTP. Mocking global fetch does not prove app-wide offline behavior. Not re-added as integrated acceptance. |
| Q8 UI/CSS | Q2 component smoke only | renderToStaticMarkup only. No browser, effects, responsive interaction, CSS generation/application or release review. Duplicates existing UI tests; not re-added. No Q8 release evidence. |

Historical probes at the AG-05 head: between an intermediate Complete and a future Start, a finally Completed case is incorrectly marked completed instead of queued; reversing raw event rows changes observed wait/active duration at the same cursor. Original positive assertions therefore cannot establish safety. No accepted tests were weakened or deleted; only superseded additions were excluded from the reconciliation tree.

Reconciled writable files are exclusively tests/acceptance/core-security/ag05-service-parity.test.ts and ag05-database-reopen.test.ts. These are AG-01-owned acceptance paths, not new AG-05 ownership. AG-05 remains performance/offline/release acceptance only. Codex transferred the useful tests as lead integration work; acceptance agents must not edit another scope. No agent worktree was overwritten.

## Evidence and gates

Local review worktrees: work/review-pending-ag03, work/review-pending-ag05 and work/reconciled-delivery-acceptance. Raw negative logs, reproducible probes/hashes, HTTP responses and browser observations: output/pending-deliveries/. Reconciliation full checks are reported with its PR/head after completion. Original branches remain untouched and both agents remain on HOLD pending their next human-controlled disposition. No cross-agent worker was started or feature prompt dispatched.

A3 and Q1–Q8 remain open. Preparation of a test-only PR is not integration or product acceptance; PR #21 approval, authoritative Arya/Goral fixes, exact integrated candidate, independent review and real HTTP/browser/restart/offline/performance evidence are still required. No release tag or direct main push.
