# ProcessLens engineering boundaries

For the final parallel acceptance round, read docs/final-agent-launch.md first. Its exclusive test-path table supersedes all historical Antigravity feature scopes below. Arya personally owns I1–I7 production work; Goral personally owns W1–W7. AG-01 through AG-05 are acceptance-only and may not modify any production code or shared files. Only Codex updates the Notion tracker. No workers are launched by preparing these worktrees.

Read docs/contract-decisions.md, docs/agent-handoffs.md and docs/engineering-ledger.md before implementation. Shared domain types are exclusively in src/contracts. Never fork these types or calculate production values from fixtures.

Use your assigned isolated worktree. Check `pwd`, `git status --short --branch` and `git worktree list` before editing. Another agent may be using the original checkout. Never switch another worktree's branch, overwrite uncommitted work or move an existing branch without checking ownership.

The central integration lead exclusively owns shared contracts, dependencies/lockfile, global configuration, fixtures, CI, architecture, API docs and integration tests. Request changes to those paths; do not edit them unilaterally. AG-04 owns src/server except src/server/export and foundation src/server/config.ts/src/server/http.ts, which require lead review. AG-05 owns export, not base APIs. Arya/Goral retain all named ownership.

Implement only your owned paths listed in docs/agent-handoffs.md. Import function types from src/contracts/handoff.ts, use the specified export names, add meaningful module tests and report unimplemented upstream integration dependencies. Pure domain modules cannot import React, HTTP or database code.

No direct main pushes, force pushes, destructive reset, deleting other work, automatic merge or test weakening. PRs for AG-01 through AG-05 target feat/abhi-core-engine. Only the integration lead merges after independent review and actual checks. A local passing test is not proof of exact-head remote CI or public regression.

Null is unknown, zero measured zero. Epoch milliseconds internally, minutes numerically, Asia/Kolkata for display. No fabricated data, events, timestamps or production fallback fixtures. Do not claim confidential jury accuracy.

Write professional, clear conversational prose. Avoid em dashes, buzzwords and unsupported claims. Report defects directly with evidence.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
