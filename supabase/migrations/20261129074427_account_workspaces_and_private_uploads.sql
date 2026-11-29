-- Additive upgrade. Existing capability rows and production Blob data are untouched.
create schema if not exists processlens_private;
revoke all on schema processlens_private from public, anon;
grant usage on schema processlens_private to authenticated;
create or replace function processlens_private.session_owner() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.user_id from auth.sessions s join auth.users u on u.id=s.user_id
  where s.id = (auth.jwt()->>'session_id')::uuid and s.user_id=auth.uid()
    and not coalesce(u.is_anonymous,false)
$$;
revoke all on function processlens_private.session_owner() from public,anon;
grant execute on function processlens_private.session_owner() to authenticated;

alter table public.processlens_datasets add column owner_user_id uuid references auth.users(id) on delete cascade;
alter table public.processlens_datasets add constraint datasets_account_identity unique(dataset_id,owner_user_id);
create index datasets_user_created_idx on public.processlens_datasets(owner_user_id,created_at desc);
create policy account_dataset_select on public.processlens_datasets for select to authenticated
 using (owner_user_id=(select processlens_private.session_owner()));
create policy account_dataset_insert on public.processlens_datasets for insert to authenticated
 with check (owner_user_id=(select processlens_private.session_owner()) and owner_hash=encode(extensions.digest(owner_user_id::text,'sha256'),'hex'));
create policy account_dataset_delete on public.processlens_datasets for delete to authenticated
 using (owner_user_id=(select processlens_private.session_owner()));
grant select,insert,delete on public.processlens_datasets to authenticated;

create table public.processlens_uploads (
 id uuid primary key default gen_random_uuid(),
 owner_user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 200 and name ~* '\.xlsx$'),
 scenario text not null check(scenario in ('procurement','client-delivery','it-incident','onboarding')),
 size_bytes integer not null check(size_bytes between 1 and 10485760),
 path text not null unique,
 state text not null default 'issued' check(state in ('issued','committed','rejected','deleting','deleted')),
 dataset_id text,
 created_at timestamptz not null default now(),
 check(path=owner_user_id::text || '/' || id::text || '.xlsx'),
 foreign key(dataset_id,owner_user_id) references public.processlens_datasets(dataset_id,owner_user_id) on delete set null (dataset_id)
);
create index uploads_user_created_idx on public.processlens_uploads(owner_user_id,created_at desc);
alter table public.processlens_uploads enable row level security;
create policy upload_select on public.processlens_uploads for select to authenticated using(owner_user_id=(select processlens_private.session_owner()));
create policy upload_insert on public.processlens_uploads for insert to authenticated with check(owner_user_id=(select processlens_private.session_owner()) and state='issued');
create policy upload_update on public.processlens_uploads for update to authenticated using(owner_user_id=(select processlens_private.session_owner())) with check(owner_user_id=(select processlens_private.session_owner()));
revoke all on public.processlens_uploads from public,anon;
grant select,insert,update on public.processlens_uploads to authenticated;

create function processlens_private.limit_uploads() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_user_id::text,0));
 if (select count(*) from public.processlens_uploads where owner_user_id=new.owner_user_id and created_at>now()-interval '1 hour')>=20 then
   raise exception 'Upload rate limit exceeded' using errcode='P0001';
 end if;
 return new;
end $$;
revoke all on function processlens_private.limit_uploads() from public,anon;
create trigger upload_limit before insert on public.processlens_uploads for each row execute function processlens_private.limit_uploads();

alter table public.processlens_imports add column owner_user_id uuid references auth.users(id) on delete cascade;
alter table public.processlens_imports add column upload_id uuid unique references public.processlens_uploads(id);
alter table public.processlens_imports add column dataset_id text;
alter table public.processlens_imports add constraint imports_owned_dataset foreign key(dataset_id,owner_user_id) references public.processlens_datasets(dataset_id,owner_user_id) on delete set null (dataset_id);
create index imports_user_created_idx on public.processlens_imports(owner_user_id,created_at desc);
create policy account_import_select on public.processlens_imports for select to authenticated using(owner_user_id=(select processlens_private.session_owner()));
create policy account_import_insert on public.processlens_imports for insert to authenticated with check(owner_user_id=(select processlens_private.session_owner()) and owner_hash=encode(extensions.digest(owner_user_id::text,'sha256'),'hex'));
grant select,insert on public.processlens_imports to authenticated;

create function public.processlens_commit_import(p_upload uuid,p_bundle jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.processlens_uploads; m jsonb; saved jsonb; owner uuid:=processlens_private.session_owner(); h text;
begin
 if owner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into u from public.processlens_uploads where id=p_upload and owner_user_id=owner for update;
 if not found or u.state not in ('issued','committed') then raise exception 'Upload unavailable' using errcode='42501'; end if;
 m:=p_bundle->'metadata'; h:=encode(extensions.digest(owner::text,'sha256'),'hex');
 if m->>'scenario' is distinct from u.scenario or m->>'name' is distinct from u.name
   or m->'health'->>'status' not in ('ready','partial') then raise exception 'Invalid import'; end if;
 insert into public.processlens_datasets(dataset_id,owner_hash,owner_user_id,input_hash,scenario,schema_version,engine_version,metadata,bundle)
 values(m->>'datasetId',h,owner,m->>'inputHash',u.scenario,m->>'schemaVersion',m->>'engineVersion',m,p_bundle)
 on conflict(owner_hash,input_hash,scenario,schema_version,engine_version) do nothing;
 select metadata into strict saved from public.processlens_datasets where owner_user_id=owner and input_hash=m->>'inputHash' and scenario=u.scenario and schema_version=m->>'schemaVersion' and engine_version=m->>'engineVersion';
 update public.processlens_uploads set state='committed',dataset_id=saved->>'datasetId' where id=p_upload;
 insert into public.processlens_imports(owner_hash,owner_user_id,upload_id,dataset_id,report)
 values(h,owner,p_upload,saved->>'datasetId',saved->'health') on conflict(upload_id) do nothing;
 return saved->'health';
end $$;
revoke all on function public.processlens_commit_import(uuid,jsonb) from public,anon;
grant execute on function public.processlens_commit_import(uuid,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('processlens-workbooks','processlens-workbooks',false,10485760,array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/octet-stream']) on conflict(id) do nothing;
create policy workbook_insert on storage.objects for insert to authenticated with check(bucket_id='processlens-workbooks' and exists(select 1 from public.processlens_uploads u where u.path=storage.objects.name and u.state='issued' and u.owner_user_id=(select processlens_private.session_owner())));
create policy workbook_select on storage.objects for select to authenticated using(bucket_id='processlens-workbooks' and exists(select 1 from public.processlens_uploads u where u.path=storage.objects.name and u.state in ('issued','committed') and u.owner_user_id=(select processlens_private.session_owner())));
create policy workbook_delete on storage.objects for delete to authenticated using(bucket_id='processlens-workbooks' and exists(select 1 from public.processlens_uploads u where u.path=storage.objects.name and u.owner_user_id=(select processlens_private.session_owner())));
