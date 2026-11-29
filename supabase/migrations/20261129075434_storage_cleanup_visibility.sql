drop policy workbook_select on storage.objects;
create policy workbook_select on storage.objects for select to authenticated using(bucket_id='processlens-workbooks' and exists(select 1 from public.processlens_uploads u where u.path=storage.objects.name and u.state in ('issued','committed','deleting') and u.owner_user_id=(select processlens_private.session_owner())));
