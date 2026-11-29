# Account infrastructure upgrade

Base: be7550047adfe54634753cc6bea9820094090df3. Historical fallback 7d5d1793dc2a25c50707ef61ff0c97b1c2ebbb3e and the current production deployment remain untouched. Preview only; no production promotion.

## Architecture

The existing canonical DatasetService, SQLite adapter and all intelligence engines are retained. With PROCESSLENS_AUTH_ENABLED=1 the account adapter uses the existing ProcessLens Supabase project, PostgreSQL Data API and private Storage. Every request uses the verified user's JWT, never a service-role key or client-supplied owner. Public anonymous reads are limited to the explicitly disclosed fictional example. Legacy Blob/browser-capability mode remains available with the flag off; no existing Blob objects were moved or deleted.

The existing processlens_datasets and processlens_imports tables are extended rather than duplicated. One immutable JSONB bundle retains normalized case inputs, events, SOP/policies, source records, reconstruction, conformance/findings and health. No intelligence is calculated in SQL. The commit RPC writes the dataset, upload association and import history transactionally; the existing content/scenario/schema/engine unique key makes concurrent identical imports idempotent. Auth user foreign keys, dataset/owner composite foreign keys and owner/created indexes enforce identity. Raw original files are private storage objects, not database blobs.

RLS derives ownership from auth.uid() and verifies the signed session_id still exists in auth.sessions. A narrowly scoped SECURITY DEFINER lookup lives in an unexposed private schema with fixed search_path and explicit grants; all import business writes run SECURITY INVOKER. Anonymous roles have no table/RPC access. Storage policies join owned upload records. Upload insertion is limited to 20 per user/hour under a transaction advisory lock, including direct Data API writes. Supabase Auth's provider limits remain enabled.

## Upload and file lifecycle

POST /api/v1/uploads accepts only .xlsx filename, supported scenario and size up to 10 MiB. It derives owner/path server-side, records an upload, and returns an owner-scoped signed upload URL. The browser sends bytes directly to Supabase, then POSTs the upload ID for server validation/analysis. Storage enforces size/MIME; the unchanged archive/XML/formula/macro and row-bound validators inspect actual bytes. The original multipart API remains for SQLite and small compatible clients. Vercel multipart stays capped at 4 MiB; direct cloud uploads allow 10 MiB.

Invalid workbooks never publish datasets; their report/history is retained and the original removed. An interrupted issued upload remains private and can be retried or deleted from history. Deletion uses a retryable deleting state; after object removal it marks the upload deleted. This deletes only the original, preserves computed results/import history and never touches other owners. Authorized original-download links expire after 30 seconds. Signed upload links have Supabase's two-hour lifetime and do not authorize import/read access after logout.

## Auth and frontend

Login/signup, HttpOnly secure SameSite cookies, per-request getUser validation, proxy refresh, logout, a protected account/history page and explicit public-demo navigation are added. Browser refresh does not store tokens in localStorage. Account navigation discards stale UI after logout; persisted-page restores reload. Authentication metadata is not trusted for authorization. All existing scoped dataset APIs inherit the account adapter's ownership gate and RLS; guessed private IDs resolve as absent. CSRF origin validation and no-store API responses remain.

## Configuration and migration

Branch-scoped preview variables only: PROCESSLENS_AUTH_ENABLED=1, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Production variables/alias are not changed. Configure Supabase Auth's allowed redirect URLs with the exact preview /auth/callback URL (and the production callback only during a reviewed rollout). Email confirmation remains enabled. OAuth/account confirmation is not replaced with test bypasses.

Versioned migrations under supabase/migrations extend the existing project additively. The cleanup migration permits an owner to select a deleting object so Storage can perform authorized deletion. SQLite operation requires the account flag off and cloud-store variables unset. No new database was provisioned. Existing legacy workspaces remain on their existing storage; claiming them into an account is a separate explicit migration, not an anonymous automatic transfer.

## Verification status

Initial local result: 579 tests passed (11 new account/input security tests), typecheck/lint and production build passed. Tests exercise application-level authorization and bounded parsing; they do not substitute for real PostgreSQL RLS, numerical parity, email/session and deployed browser acceptance. The existing SQLite regression expectations remain unchanged. PostgreSQL inspection confirms RLS, private bucket and anonymous-denied grants; security advisors report no findings. Deployed authenticated acceptance and exact-head CI must be recorded before promotion readiness. Email confirmation may require the test email owner. No release authorization is inferred from these results.

Follow-up: history pagination adds a twelfth focused test (all 12 pass) and preserves full totals. The real PostgreSQL suite in supabase/tests/account_isolation.sql verifies session ownership, cross-user dataset/history/original isolation, forged owners, revocation, atomic/idempotent imports, failed-write rollback, deletion visibility, anonymous denial and distributed upload quota. All fixtures are transactional and rolled back; this is database policy verification, not a claim that SMTP/password/session HTTP flows have passed.

Preview at commit 3bfa25d was READY and its CI passed. Browser checks confirmed the public demo, account redirect, AUTH_REQUIRED for private history, and account-mode health with 10 MiB direct upload. Real signup sent confirmation to the explicitly authorized test email; the owner reported receipt. Authenticated upload/persistence/parity/logout browser checks still await email confirmation. The latest Auth advisor flags leaked-password protection disabled; configure the provider capability before production-security signoff. Earlier clean advisor output predates the first account and does not override this warning. Legacy Blob data is preserved, not automatically claimed into accounts.
