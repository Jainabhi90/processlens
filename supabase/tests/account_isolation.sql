-- Real PostgreSQL policy/transaction tests. All fixtures roll back; this does
-- not test Auth email confirmation, password verification or actual file bytes.
begin;
create temporary table cloud_test_context as select gen_random_uuid() a,gen_random_uuid() b,gen_random_uuid() sa,gen_random_uuid() sb,gen_random_uuid() ua,gen_random_uuid() bad_upload,('ds_'||gen_random_uuid()) d1,('ds_'||gen_random_uuid()) d2;
grant select on cloud_test_context to authenticated;
insert into auth.users(id) select a from cloud_test_context union all select b from cloud_test_context;
insert into auth.sessions(id,user_id) select sa,a from cloud_test_context union all select sb,b from cloud_test_context;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated','session_id',sa)::text,true) from cloud_test_context;
insert into public.processlens_uploads(id,owner_user_id,name,scenario,size_bytes,path)
 select ua,a,'rls.xlsx','procurement',10,a::text||'/'||ua::text||'.xlsx' from cloud_test_context;
insert into storage.objects(bucket_id,name,owner_id) select 'processlens-workbooks',a::text||'/'||ua::text||'.xlsx',a::text from cloud_test_context;
do $$ declare t record; payload jsonb; first_report jsonb; second_report jsonb; upload_uuid uuid; limited boolean:=false;
begin
 select * into t from cloud_test_context;
 if processlens_private.session_owner() is distinct from t.a then raise exception 'Valid session rejected'; end if;
 payload:=jsonb_build_object('metadata',jsonb_build_object('datasetId',t.d1,'name','rls.xlsx','inputHash',repeat('a',64),'scenario','procurement','schemaVersion','2','engineVersion','0.2.0','health',jsonb_build_object('status','ready','datasetId',t.d1)),'dataset',jsonb_build_object('datasetId',t.d1),'snapshot',jsonb_build_object('datasetId',t.d1));
 first_report:=public.processlens_commit_import(t.ua,payload);
 payload:=jsonb_set(payload,'{metadata,datasetId}',to_jsonb(t.d2));
 payload:=jsonb_set(payload,'{dataset,datasetId}',to_jsonb(t.d2));
 payload:=jsonb_set(payload,'{snapshot,datasetId}',to_jsonb(t.d2));
 second_report:=public.processlens_commit_import(t.ua,payload);
 if first_report is distinct from second_report then raise exception 'Duplicate import changed canonical report'; end if;
 if (select count(*) from public.processlens_datasets)<>1 or (select count(*) from public.processlens_imports)<>1 then raise exception 'Atomic/idempotent import failed'; end if;
 insert into public.processlens_uploads(id,owner_user_id,name,scenario,size_bytes,path) values(t.bad_upload,t.a,'rls.xlsx','procurement',10,t.a::text||'/'||t.bad_upload::text||'.xlsx');
 payload:=jsonb_set(payload,'{metadata,datasetId}','"invalid-id"');
 begin
   perform public.processlens_commit_import(t.bad_upload,payload);
   raise exception 'Invalid identity accepted';
 exception when check_violation then null;
 end;
 if (select count(*) from public.processlens_datasets)<>1 or (select count(*) from public.processlens_imports)<>1 then raise exception 'Failed import published partial state'; end if;
 update public.processlens_uploads set state='deleting' where id=t.ua;
 if (select count(*) from storage.objects where bucket_id='processlens-workbooks')<>1 then raise exception 'Cleanup SELECT blocked'; end if;
 for i in 1..18 loop
   upload_uuid:=gen_random_uuid();
   insert into public.processlens_uploads(id,owner_user_id,name,scenario,size_bytes,path) values(upload_uuid,t.a,'quota.xlsx','procurement',10,t.a::text||'/'||upload_uuid::text||'.xlsx');
 end loop;
 begin
   upload_uuid:=gen_random_uuid();
   insert into public.processlens_uploads(id,owner_user_id,name,scenario,size_bytes,path) values(upload_uuid,t.a,'quota.xlsx','procurement',10,t.a::text||'/'||upload_uuid::text||'.xlsx');
 exception when sqlstate 'P0001' then limited:=true;
 end;
 if not limited then raise exception 'Upload rate limit bypassed'; end if;
end $$;

select set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated','session_id',sb)::text,true) from cloud_test_context;
do $$ declare t record; n integer;
begin
 select * into t from cloud_test_context;
 if processlens_private.session_owner() is distinct from t.b then raise exception 'Second session invalid'; end if;
 if exists(select 1 from public.processlens_datasets) or exists(select 1 from public.processlens_imports) or exists(select 1 from public.processlens_uploads) then raise exception 'Cross-user data leaked'; end if;
 if exists(select 1 from storage.objects where bucket_id='processlens-workbooks') then raise exception 'Cross-user original leaked'; end if;
 update public.processlens_uploads set state='deleted' where id=t.ua;
 get diagnostics n=row_count; if n<>0 then raise exception 'Cross-user update succeeded'; end if;
 delete from public.processlens_datasets where dataset_id=t.d1;
 get diagnostics n=row_count; if n<>0 then raise exception 'Cross-user delete succeeded'; end if;
 begin
   insert into public.processlens_uploads(id,owner_user_id,name,scenario,size_bytes,path) values(gen_random_uuid(),t.a,'rls.xlsx','procurement',10,'forged');
   raise exception 'Forged owner accepted';
 exception when insufficient_privilege then null;
 end;
end $$;

reset role;
delete from auth.sessions where id=(select sa from cloud_test_context);
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated','session_id',sa)::text,true) from cloud_test_context;
do $$ begin
 if processlens_private.session_owner() is not null or exists(select 1 from public.processlens_datasets) then raise exception 'Revoked session retained data access'; end if;
end $$;
set local role anon;
do $$ begin
 begin perform 1 from public.processlens_datasets; raise exception 'Anonymous dataset read allowed'; exception when insufficient_privilege then null; end;
 begin perform 1 from public.processlens_imports; raise exception 'Anonymous import read allowed'; exception when insufficient_privilege then null; end;
 begin perform 1 from public.processlens_uploads; raise exception 'Anonymous upload read allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select json_build_object('status','PASS','checks',array['valid sessions','atomic import','idempotent import','failed import rollback','storage cleanup visibility','distributed upload rate limit','cross-user dataset/history/upload isolation','cross-user original isolation','cross-user update/delete rejection','forged owner rejection','revoked session rejection','anonymous table denial'],'fixtures','rolled back') as account_policy_tests;
