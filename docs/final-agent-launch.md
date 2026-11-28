# Final parallel acceptance launch

Current activation: see docs/parallel-acceptance-launch.md for the exact candidate e5705212859ae55d61fde9dcf5fe922b29c38c12, existing worktree paths, C01–C27 exclusive acceptance mapping, executable work and dependency blocks. It supersedes the historical base/worktree-head statements below; all production boundaries remain unchanged. PR #27 is review-pending and is not accepted main. No workers were launched.

This coordination decision supersedes every earlier Antigravity feature assignment, including the previous version of this file. Arya personally completes I1–I7 using the intelligence handoff. Goral personally completes W1–W7 using the workspace handoff. Their earlier stop confirmation is historical and no longer means their production scope is reassigned. The five existing isolated worktrees are acceptance-only. No feature implementation workers may be launched from them.

Codex is the sole Notion tracker writer and integration/release manager. ZERO subagents or delegated workers are started by this manager. Preparing branches is not executing or accepting their assigned tests.

## Base and gates

A1/A2 code base: `4cee6c216e00f87264a01440dc7426ecfc61a6f0` in PR #21. Its 321 tests, typecheck, lint, production build, generated/applied browser CSS and exact-head CI are existing verified evidence. The acceptance reassignment commit changes documentation only. Its exact SHA and all worktree heads are published in the existing Notion tracker and output/final-launch/manifest.json.

Agents must record initial base, tested production candidate SHA, exact test head, commands, actual outputs, changed paths, failures and blockers. Acceptance must be rerun against the combined Arya/Goral integration candidate before Q1–Q8 can be checked. Green baseline tests alone do not accept unfinished feature behavior. Never silently retest stale production code while reporting current-main acceptance.

PR #21 requires exact-current-head CI and applicable independent approval before merge. Test PRs target main and cannot merge ahead of that dependency. Codex reviews incremental diffs, exclusive-path compliance, test independence, exact-head checks and latest-main compatibility. No direct main pushes, force pushes, destructive resets, test weakening or release before all gates pass. A3 and Q1–Q8 remain unchecked until genuinely accepted.

## Exclusive editable test paths

Paths below are repository-relative prefixes. Only the listed prefixes are writable. Existing branch names are retained for history; words such as workspace, intelligence or simulation in a branch name confer no production ownership.

| Agent / existing branch | Acceptance assignment | Exclusive writable test/support paths | Gate contributions |
| --- | --- | --- | --- |
| AG-01 / feat/final-ag01-workspace | Core security and backend regression | tests/acceptance/core-security/**; tests/acceptance/fixtures/ag01/**; scripts/acceptance/core-security/** | Q3 backend isolation/filter/export/restart; Q5 upload/archive/XML/CSV/fixture/security; Q7 backend regression evidence |
| AG-02 / feat/final-ag02-intelligence | Intelligence algorithm regression | tests/acceptance/intelligence-algorithms/**; tests/acceptance/fixtures/ag02/**; scripts/acceptance/intelligence-algorithms/** | Q4 historical terminal/cutoff/replay/overlap/simulation negatives; Q5 evidence/validation/no synthetic fallback; I1–I7 verification reports |
| AG-03 / feat/final-ag03-simulation | Official and unseen workbook acceptance | tests/acceptance/workbooks/**; tests/acceptance/fixtures/ag03/**; scripts/acceptance/workbooks/** | Q1 four official plus independently calculated unseen XLSX; Q3 per-workbook persistence/filter/export parity |
| AG-04 / feat/final-ag04-risk-replay | Browser E2E and workspace acceptance | tests/acceptance/browser/**; tests/acceptance/fixtures/ag04/**; scripts/acceptance/browser/** | Q2 real upload-to-export journey; Q3 selection/races/overlapping IDs; Q5 visible errors/empty/loading; Q6 applied CSS; W1–W7 verification reports |
| AG-05 / test/final-ag05-acceptance | Performance, offline demo and release QA | tests/acceptance/release/**; tests/acceptance/fixtures/ag05/**; scripts/acceptance/release/** | Q6 actual import-to-persistence vs 3 seconds and offline demo; Q7 clean install/checks/CI evidence; Q8 consolidated F01–F10/T01–T24 and issue/release-gate report |

Each agent alone writes its local evidence directory output/final-acceptance/ag01/** through output/final-acceptance/ag05/**, matching its ID. These ignored artifacts are not automatically committed. Use isolated temporary databases, upload files, caches, ports and browser sessions; never write another worker's DATA_DIR or existing historical evidence. Agents may read another agent's published fixture/report but may not edit it. Reusable shared helpers/configuration require a Codex change rather than cross-agent edits. No agent writes Notion.

## Read-only production and shared files

For all five acceptance agents: all src/**, existing tests/core/**, tests/intelligence/**, tests/integration/**, tests/ui/**, tests/fixtures/public/**, tests/helpers/**, all docs/** and AGENTS.md are read-only. Package manifests, lockfiles, root test/build/PostCSS/CI configuration and existing scripts outside the assigned prefix are also read-only. No agent may patch, cast around, mock away or weaken teammate-owned implementation to make acceptance pass. New dependencies, browser runners and shared configuration require Codex review. Do not overwrite accepted tests or derive expected values from the engine under test.

Report each defect with task/gate ID, exact production SHA, minimal reproduction, independently expected and actual behavior, severity and evidence path. Arya fixes intelligence production defects, Goral fixes workspace production defects, and Codex handles canonical contracts/core/storage/build integration. Failed acceptance stays failed until the real fix is independently retested; never replace a failing probe with a permissive assertion.

## Existing isolated worktrees

Absolute root: /Users/abhijain/Documents/ChatGPT/hackathon/work

| Agent | Worktree |
| --- | --- |
| AG-01 | /Users/abhijain/Documents/ChatGPT/hackathon/work/final-ag01-workspace |
| AG-02 | /Users/abhijain/Documents/ChatGPT/hackathon/work/final-ag02-intelligence |
| AG-03 | /Users/abhijain/Documents/ChatGPT/hackathon/work/final-ag03-simulation |
| AG-04 | /Users/abhijain/Documents/ChatGPT/hackathon/work/final-ag04-risk-replay |
| AG-05 | /Users/abhijain/Documents/ChatGPT/hackathon/work/final-ag05-acceptance |

These worktrees are prepared for human-controlled acceptance execution. No previously assigned Antigravity feature implementations are authorized by this launch manifest. Release remains blocked until Codex reconciles all independently verified Q1–Q8 evidence against the actual integrated candidate.
