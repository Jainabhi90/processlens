# Final correction launch

This assignment supersedes the historical five-agent module ownership in agent-handoffs.md. The human confirmed on 28 November 2026 that Arya and Goral have both stopped editing reassigned files. Codex is the only Notion tracker writer. Preparing worktrees does not start workers; this manager uses zero subagents.

## Frozen base and integration

All five final branches must begin at the same tested A1/A2 correction commit. Its exact SHA, correction PR, CI and absolute worktree paths are published in the existing Notion tracker and output/final-launch/manifest.json. Agents must compare their initial HEAD with that published SHA before editing. The initial immutable SHA remains the launch base after main advances; never reset someone else's checkout.

Correction and agent PRs target main, with the A1/A2 foundation PR integrated first. If the foundation PR awaits independent approval, implementation can proceed from the published base, but no child PR may merge ahead of that dependency. Each PR reports task IDs, initial base, exact head, changed paths, real checks and blockers. No direct main push, force push, automatic merge, test weakening or release tag. Codex reviews incremental diffs, exact-head CI, latest-main compatibility and applicable independent approval before merging. Q1–Q8 remain open until their actual integrated acceptance evidence exists.

## Exclusive editable paths

Paths below are repository-relative. An unlisted path is read-only until the lead explicitly assigns it. UI styling stays with its owning view. Shared files must not be edited in parallel.

| Agent / branch | Task IDs | Exclusive implementation and test paths |
| --- | --- | --- |
| AG-01 / feat/final-ag01-workspace | W1–W7; workspace side of I1 | src/app/(workspace)/{layout.tsx,page.tsx,imports/**,cases/**,compliance/**,benchmark/**,preview/**}; src/components/workspace/** except compliance/{adapter.ts,types.ts,index.ts}; tests/ui/workspace/** except finding-adapter.test.ts and fixtureBoundaryIntegration.test.ts |
| AG-02 / feat/final-ag02-intelligence | I1–I3; its part of I7 | src/intelligence/{analytics,discovery,root-cause,optimization}/**; src/components/intelligence/{analytics,graph,optimization,root-cause}/**; src/app/(workspace)/{process,intelligence}/**; src/app/api/v1/datasets/[id]/{process,analytics,alternatives,root-cause}/**; matching tests/intelligence/{analytics,discovery,root-cause,optimization}/**; tests/integration/lead-optimization.test.ts; tests/ui/workspace/fixtureBoundaryIntegration.test.ts |
| AG-03 / feat/final-ag03-simulation | I4; its part of I7 | src/intelligence/simulation/**; src/components/intelligence/simulation/**; src/app/(workspace)/simulator/**; src/app/api/v1/datasets/[id]/simulate/**; tests/intelligence/simulation/**; tests/acceptance/simulation/** |
| AG-04 / feat/final-ag04-risk-replay | I5–I6; its part of I7 | src/intelligence/{prediction,replay}/**; src/components/intelligence/{risk,replay}/**; src/app/(workspace)/replay/**; src/app/api/v1/datasets/[id]/{risk,replay}/**; tests/intelligence/{prediction,replay}/**; tests/acceptance/risk-replay/** |
| AG-05 / test/final-ag05-acceptance | Q1–Q8 verification with Codex | tests/acceptance/integrated/**; tests/acceptance/fixtures/**; scripts/acceptance/**; output/final-acceptance/** (local evidence, ignored). Report product defects to the owning agent; do not patch other agents' files or check Notion tasks. |

AG-01 owns the dataset provider/navigation. AG-02 owns its consumers in intelligence/process. AG-04 supplies risk components for AG-02 to compose into the intelligence page; it does not edit that page. All agents consume the canonical DatasetService and existing frozen shared contracts. New endpoint/domain contract decisions go to Codex before implementation, rather than independent response shapes.

## Lead-only files

AGENTS.md; docs/**; src/contracts/**; src/core/**; src/server/**; package/dependency/lock files; root build/CSS/test/CI configuration; src/app/{layout.tsx,globals.css}; src/fixtures/**; tests/core/**; tests/fixtures/public/**; tests/helpers/**; src/components/workspace/compliance/{adapter.ts,types.ts,index.ts}; tests/ui/workspace/finding-adapter.test.ts. Base dataset/import/export API routes and existing accepted pipeline remain lead-owned. Ask the lead for any necessary shared change and continue independent owned work.

## Required implementation behavior

Use real persisted datasets and explicit active dataset IDs. No fixture production imports, synthetic fallback results or first-dataset selection. Use shared filters before pagination; exports must cover the full cohort. Treat null as unknown and measured zero as zero. Canonical Finding keeps caseIds/eventIds/ruleIds; toComplianceFindingRecord adapts presentation metadata without modifying domain objects or guessing a case/status.

AG-02 must reuse the canonical compliance guard and reproduce overlapping/unauthorized/unknown-route and evidence failures. AG-03 revalidates compliance after interventions. AG-04 verifies historical terminal state, cutoff-safe cohorts and sorted deterministic replay. AG-05 independently calculates unseen workbook results and tests the real upload-to-export browser journey, races/isolation, persistence, security, CSS, offline behavior and performance. Passing a unit test or a static source check is not browser or product acceptance.
