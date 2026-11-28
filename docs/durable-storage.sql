create table public.processlens_datasets (
  dataset_id text primary key check (dataset_id ~ '^ds_[a-f0-9-]{36}$'),
  owner_hash text not null check (owner_hash ~ '^[a-f0-9]{64}$'),
  input_hash text not null check (input_hash ~ '^[a-f0-9]{64}$'),
  scenario text not null check (scenario in ('procurement','client-delivery','it-incident','onboarding')),
  schema_version text not null,
  engine_version text not null,
  metadata jsonb not null,
  bundle jsonb not null,
  created_at timestamptz not null default now(),
  unique (owner_hash,input_hash,scenario,schema_version,engine_version),
  check (metadata->>'datasetId' = dataset_id),
  check (bundle->'dataset'->>'datasetId' = dataset_id),
  check (bundle->'snapshot'->>'datasetId' = dataset_id)
);
create index processlens_datasets_owner_created_idx on public.processlens_datasets(owner_hash, created_at desc);
create table public.processlens_imports (
  id uuid primary key default gen_random_uuid(),
  owner_hash text not null check (owner_hash ~ '^[a-f0-9]{64}$'),
  report jsonb not null,
  created_at timestamptz not null default now()
);
create index processlens_imports_owner_created_idx on public.processlens_imports(owner_hash, created_at desc);
alter table public.processlens_datasets enable row level security;
alter table public.processlens_imports enable row level security;
revoke all on public.processlens_datasets, public.processlens_imports from public, anon, authenticated;
grant select, insert on public.processlens_datasets, public.processlens_imports to service_role;
comment on table public.processlens_datasets is 'Private immutable ProcessLens uploads. Access only through the server, scoped by a hashed HttpOnly workspace capability.';
comment on table public.processlens_imports is 'Private rejected import diagnostics, scoped by workspace capability. No anonymous or authenticated Data API access.';

create policy deny_client_access on public.processlens_datasets for all to anon, authenticated using (false) with check (false);
create policy deny_client_access on public.processlens_imports for all to anon, authenticated using (false) with check (false);
revoke all on public.processlens_datasets, public.processlens_imports from service_role;
grant select, insert on public.processlens_datasets, public.processlens_imports to service_role;
