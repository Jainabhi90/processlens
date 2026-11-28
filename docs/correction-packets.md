# Correction packets and integration dependencies

Verified 2026-11-28, Asia/Kolkata. Base: `9167f6968a84fe5020a4c805f43ddd8a1e767895`.
This is a correction plan and review record, not acceptance or authorization to launch workers.

## Checkpoint and review control

- PR #21 head `f7a7819a5ad6806b94f597dd0b54399eedcbec73`, externally merged as `bec4c0152ced3130efb4022726c3a51272f005a3`.
- PR #25 head `399bfdca965ec0d095150af69fb573c2d02fdc14`, externally self-merged by Arya as `355c478f7a71a70191e5ef04de1d321a533aac63`. Exact-head [CI passes](https://github.com/Jainabhi90/processlens/actions/runs/46169692541). Independent reviews: zero.
- PR #24 head `65011029d71d849bedb770dedd1dd9ab112d1cf5`, externally merged by Arya as current main `9167f6968a84fe5020a4c805f43ddd8a1e767895`. Exact-head [CI passes](https://github.com/Jainabhi90/processlens/actions/runs/46168496275); current main verify also passes. Independent reviews: zero.
- #21 and #24 already request Goral/Arya review, but no review was submitted. A merge is not approval. Request Goral's independent, recorded retrospective review through this open documentation PR; it cannot retroactively make the original merges reviewed. Record any defects as follow-up correction PRs. A3 remains open until review and correction requirements are satisfied.
- Latest published Goral head remains `e051ff432ad309ae856e3f390125ae5c583a4127`, already in main. Latest Arya production correction is #25. It changes only optimization/index.ts and its tests. No published workspace, historical backend, intelligence UI or simulation adoption/correction supersedes the recorded deliveries. Unpublished work remains unknown.
- #22 remains at `03f6913fe92744b90b8050cfd23fd625a5a6a8d8`; #23 at `9d1e8959f48f1dff1db83328b4ffb586a2de188a`; AG-03 at `31f315afc6f64f57762034445a5c8b0773b1cfb9`; AG-04 at `5e76d1dc3da9e8005001f171c4b0a6cb7d920b28`; original AG-05 at `2098874fd6c80cbb474f280ecd5033aa9f0785e0`. Preserve all.

## PR #25 disposition: FAIL acceptance; already externally merged

The delta improves physical timestamp overlap rejection, flag recognition and all-present-input approval classification. Targeted exact-head optimization/compliance tests plus independent probes: **52 pass, 2 fail (54 total)**. New overlap probe passes. Two negative probes fail: canonical review/REQUIRED_STEP_GAP cohort and canonical control-gap cohort are both approved when cached case flags look safe. The four-argument optimizer never consumes canonical ConformanceResult. Require canonical safe-conforming enforcement in production call sites, not another parallel flag classifier.

AG-03 probe mapping: original probes 1–5 target executeSimulation/isCaseEligibleForSimulation and the simulate API, absent from #25's delta and absent in that form at its base. They remain unaddressed on unchanged AG-03; they were not rerun or declared fixed. Probe 6 (canonical optimizer rejection) was adapted to #25 and fails. Original positive overlap behavior was independently verified against #25; zero-percent identity/source immutability evidence is reused from unchanged AG-03, not newly accepted on main. Do not merge AG-03 over #25: it would also undo newer optimizer guard changes.

## Ownership and safe resume

Production: Goral W1–W7; Arya I1–I7. Codex owns shared contracts, integration tests/configuration and review control. No feature correction is reassigned to AG-01–05. Original feature branches stay HOLD.

All five agents may resume **test-only** work in their existing exclusive prefixes from docs/final-agent-launch.md, against the stated current main SHA in an isolated checkout. Existing worktrees remain preserved at their prior launch base; do not reset or move a teammate's worktree. Reconcile a private acceptance branch to current main before claiming current-base results. Do not add failing defect tests to an otherwise green acceptance PR; preserve red probes as evidence or submit them with the responsible owner's correction.

- AG-01 core-security/backend: regressions for shared schema/HTTP validation.
- AG-02 intelligence-algorithms: red regression fixtures for optimizer, simulation, historical/replay.
- AG-03 workbooks: official/unseen HTTP fixtures and independent expected outcomes.
- AG-04 browser: browser scripts/assertions; playback/races blocked until provider and API corrections integrate.
- AG-05 release: performance/offline/release evidence preparation; full Q signoff remains HOLD.

## AG-01 packet (source #22; Goral fixes production)

Files: `tests/ui/workspace/workspaceIntegration.test.ts`; `src/components/workspace/compliance/adapter.ts`; `src/app/(workspace)/cases/page.tsx`; `src/app/(workspace)/benchmark/page.tsx`; provider `src/components/workspace/navigation/ConnectedWorkspaceLayout.tsx`.

| ID/status | Exact reproduction and expected result | Required regression |
| --- | --- | --- |
| C01 FAIL | At 03f6913 run pnpm typecheck: test :250 lacks DiscoverySummary.sopSteps; :277 invents Activity.stepInstance. Use canonical complete typed fixtures; zero errors. | Typecheck plus tests using actual shared types, no casts weakening them. |
| C02 BLOCKED | #22 conflicts with accepted A1 compliance adapter from #21. Inspect incremental merge diff against 9167f69; retain canonical producer and accepted unknown/null/zero semantics. | Goral adoption/reconciliation PR; accepted adapter regression suite and clean merge candidate. |
| C03 FAIL | Browser import PS03_2_Procure_to_Pay.xlsx: overview/export 125 cases, cases and benchmark show 100 with no search/pagination. Both pages request page=1&pageSize=100 and discard total. | Traverse all 125 by canonical pagination; filters/search agree with total and export, including final 25. |
| C04 FAIL | Adapt quality=unknown hypothesis with no case/conformance: evidenceCompleteness is partial. Expected null/unknown. | Existing ag01-adapter probe 1; preserve unknown/zero distinctions. |
| C05 FAIL | Same input produces findingStatus=final. Expected null until evidence establishes final. | Existing probe 2 plus known final/lower-bound positives. |
| C06 FAIL | categorizeFinding(unclassified hypothesis) returns mandatory_gaps. Expected uncategorized/review, never fabricated control gap. | Existing probe 3 and actual mandatory-gap positive. |

W1.2/Q3.1 delayed dataset-list/switch race remains NOT RUN. Provider lacks list-request generation/cancellation by inspection; Goral must own any correction. AG-04 should test old list response completing after import/new selection. Typed UI aliases alone are permitted; do not resurrect the discarded probe that forbade them.

## AG-02 packet (source #23; Arya fixes domain/routes, Codex shared schema)

Files: `src/intelligence/replay/index.ts`, `src/intelligence/prediction/index.ts`, `src/app/api/v1/datasets/[id]/risk/route.ts`, `src/app/api/v1/datasets/[id]/replay/route.ts`, shared `src/contracts/handoff.ts`.

Fixture: C openedAtMs=0, input status Completed, Standard SOP A Mandatory then B Required. A Start=1000/Complete=2000, B Start=4000/Complete=5000 milliseconds. Exact source: output/remaining-deliveries/ag02-independent.test.ts.

| ID/status | Exact reproduction and expected result | Required regression |
| --- | --- | --- |
| C07 FAIL | Single-step A prefix at cursor=3000 is completed; append future A Start=9000, same cursor becomes waiting. Future rows must not change past state. | Prefix invariance before/after future append; HTTP replay same cursor. |
| C08 FAIL | Full fixture seek 6000 then 9000: completed elapsed grows .1 to .15. Expected fixed 5000/60000 from opening to terminal completion. | Forward/backward seeks retain completed duration, intermediate 3000 remains waiting. |
| C09 FAIL | In-progress C, mandatory A Start=1000 only, asOf=1500 and mandatoryActivities=['A']: controlRisk none. Expected pending_control, never satisfied without Complete. | Start-only/past Complete/future Complete tests, production wrapper derives mandatory controls from SOP. |
| C10 FAIL | Persist real procurement upload, GET risk asOfMs=1.5, 9007199254740992, repeated 1&2, or unexpected=yes; replay cursor=1.5, blank, repeated 1&2 all return 200. Expected 400 canonical errors. | Real HTTP tests for each invalid query, plus valid zero/epoch, unknown dataset and isolation controls. |
| C11 FAIL by schema inspection | Runtime z.custom with Finding parameter accepts malformed records; finite-only timestamp accepts fractional/unsafe values. Expected actual canonical runtime validation. | Codex-owned schema negative tests and route use; do not fork contracts. |

Do not lose two passing independent probes: intermediate waiting with known SOP and shuffled canonical snapshot equality. Additional inspection concerns are NOT accepted: p75 filled from median; cohort default 5 vs documented 10; future-dependent training membership. Arya must resolve against frozen contract and add explicit percentile/minimum/cutoff oracles before I5 acceptance.

## AG-03 packet (unchanged source 31f315af; Arya fixes I3/I4)

Fixture: C Completed/final, complete quality, Standard path A/B, elapsed=4; A [60000,120000], B [180000,240000], waits/process=1 each, four source event IDs; conforming Standard conformance. Reduce B wait by 50%; 5 cloned cases for optimizer cohort. Exact source: output/pending-deliveries/probes/ag03-independent.test.ts.

Files: `src/intelligence/simulation/index.ts`, `src/intelligence/optimization/index.ts`, `src/app/api/v1/datasets/[id]/simulate/route.ts`; simulator client for request/reset handling. Use canonical complianceGuard.isSafeConforming and frozen contracts.

| ID/status | Exact reproduction and expected result | Required regression |
| --- | --- | --- |
| C12 FAIL | executeSimulation fixture gives delta +0.5. Expected projected minus baseline = -0.5, full precision. Real procurement HTTP previously +104.585 versus -104.58500000000004. | Pure domain and persisted HTTP delta oracle; zero-percent identity retained. |
| C13 FAIL | Replace conformance verdict with review and flag REQUIRED_STEP_GAP; simulation eligibility true. Expected false per canonical guard. | Every unsafe canonical verdict/quality/flag excluded even with safe cached case flags. |
| C14 FAIL | Set elapsedMin=null; simulation eligibility true. Expected reject unknown elapsed. | Null/NaN/nonfinite and valid zero distinction; no fabricated projection. |
| C15 FAIL | Set A.processMin=-1; eligibility true. Expected reject unsafe duration. | Negative waits/process and physical overlap; retain actual overlap positive rejection. |
| C16 FAIL | Submit reduceRework fraction=1; returns success and persisted HTTP 200. Expected explicit unsupported-kind rejection/400, no projection. | Domain rejection plus actual bounded HTTP body validation; no silent no-op. |
| C17 FAIL, also reproduced at #25 | Optimizer receives 5 safe-looking cases but canonical review/REQUIRED_STEP_GAP conformance; eligible true. Expected false. #25 additionally ignores canonical MISSING_MANDATORY/control-gap when case flags stale. | Canonical guard matrix in production optimizer call path; conformance must be consumed, not ignored. |

#25 already addresses optimizer physical overlap; do not reassign that as unfixed. All six original failures remain unaddressed by its narrow delta. Source immutability and original overlap tests already pass. Post-projection conformance revalidation and simulate body/request correlation remain inspection gaps, not claimed reproduced browser failures.

## AG-04 packet (source 5e76d1d; Arya fixes UI, Goral provides workspace dependency)

Files: `src/app/(workspace)/intelligence/page.tsx`, `src/components/intelligence/prediction/RiskWarningsPanel.tsx`, `src/components/intelligence/replay/ReplayDashboard.tsx`, `src/app/(workspace)/replay/page.tsx`; root-cause route for validation. Preserve canonical APIs and write typed UI adapters.

| ID/status | Exact reproduction and expected result | Required regression |
| --- | --- | --- |
| C18 FAIL | Feed actual #23 risk response data object to array consumer. Expected read data.risks; send required asOfMs in request. | Real HTTP response through client adapter, checked timestamp and dataset correlation. |
| C19 FAIL | Render canonical RiskRecord in RiskWarningsPanel: TypeError reading undefined controlRisk.status. Expected typed adapter into view model without casts or legacy shared aliases. | Canonical safe/risk/unknown payload renders, evidence/sample/limitations preserved. |
| C20 FAIL | Replay treats data.timeline or data as array; actual canonical data.entries is object envelope. Expected canonical timeline adapter plus snapshot cases/counts mapping. | Actual #23 HTTP timeline and snapshot through client; seek/play/pause/reset/speed/clock in browser. |
| C21 BLOCKED | Open standalone /replay: disabled Dataset unavailable (API pending). Backend /risk and /replay return 501 at this branch. Expected real provider + reviewed backend before functional playback. | Integrated browser dataset selection and non-501 endpoints, no fixture fallback. |
| C22 FAIL HTTP | Root-cause minSampleSize=bad/0/repeated, negative percentile return 200. Expected canonical 400. | HTTP invalid-query matrix, retain full cohort 125 and absent-case 0 positives. |

Filter coverage and replay dataset reset/race defects are inspection findings. Deterministic delayed-response browser probes NOT RUN. Before I1/Q3 acceptance: delay old dataset/cohort timeline/risk responses, switch dataset/filter while playing, assert cleared state and exclusively matching results. Root-cause statistical correctness beyond full/empty cohort also remains NOT RUN.

## AG-05 packet (acceptance-only; original 2098874 remains HOLD)

Two salvaged tests are now externally merged through #24: service/direct-handler parity and database connection reopen. They are not server restart, network HTTP or browser E2E. These are coverage gaps, not newly reproduced implementation defects. Existing scopes: AG-05 only tests/acceptance/release/** and scripts/acceptance/release/** plus private ag05 fixtures.

| ID/status | Reproduction / missing evidence and expected acceptance | Required test and owner boundary |
| --- | --- | --- |
| C23 NOT RUN full Q1 | Original workbooks are engine/in-memory tests; lacks current integrated four official + independently expected unseen HTTP results. | AG-03 workbook tests own fixtures/import HTTP oracle; AG-05 consumes their evidence, does not duplicate tests. |
| C24 NOT RUN full Q2/Q3 | Original switching is service scope, restart only connection reopen, filter parity direct handlers, UI SSR. Expected actual browser races, actual HTTP parity and process/server restart. | AG-01 network/restart acceptance, AG-04 browser dataset races; AG-05 records links/exact SHAs. |
| C25 BLOCKED Q4/Q5 | Original positive historical/simulation assertions miss known red probes and mandatory routes remain unavailable. Expected all canonical negatives pass and no required 501/fixture fallback. | AG-02 domain negatives, AG-01 HTTP/security; Arya correction precedes green integration. |
| C26 NOT RUN Q6 | Original timing omits persistence/HTTP and offline mocks fetch. Expected measured actual local pipeline against 3s, whole-app offline and applied CSS/console. | AG-05 release timing/offline harness; AG-04 supplies browser/applied-CSS evidence; preserve accepted A2 unchanged evidence. |
| C27 BLOCKED Q7/Q8 | No final combined exact-head approval/PRD matrix/issue acceptance. Expected clean candidate checks, independent review, F01–F10/T01–T24 and #11/#14 evidence. | AG-05 consolidates report, Codex owns review gate, CI/config/contracts and release. No unit-test-count signoff. |

## Integration order and independent review checklist

1. Goral reviews #21 canonical adapter/CSS delta and #24 two-test salvage against linked original heads, plus #25 optimizer change. Submit an actual independent review on this open review packet; attach per-PR findings. Original absence of pre-merge reviews stays recorded.
2. Arya fixes canonical optimizer rejection on current main without reverting #25; Codex reviews shared schemas. #25 cannot be accepted while the two independent probes fail.
3. Goral reconciles #22 onto corrected base with accepted adapter and complete pagination. Arya reconciles #23 historical/routes; these owner tracks may progress in their disjoint files, without AG feature duplication.
4. Arya adopts only useful AG-03/04 changes after backend/provider contracts settle. Preserve newer overlap hardening. UI playback depends on reviewed backend and workspace.
5. Acceptance agents run only their exclusive tests against exact combined candidate. Q gates stay open until required HTTP/browser/negative/performance/review evidence passes.

- [ ] Independent retrospective review of #21 recorded.
- [ ] Independent retrospective review of #24 recorded.
- [ ] Independent review of #25 and correction recorded.
- [ ] C01–C27 resolved or accepted with exact evidence at integrated candidate.
- [ ] A3 and Q1–Q8 fully accepted before release.

No worker launch, production rewrite, force push or direct main push is authorized by this packet. The plan does not claim future teammate work has started.

