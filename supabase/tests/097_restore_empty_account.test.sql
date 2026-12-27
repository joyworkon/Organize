begin;
select plan(33);

-- 每个账户只有一种内容，避免其他表的命中掩盖漏检。
create temp table accounts as
select gen_random_uuid() as id, kind from unnest(array[
  'memo','trash','canvas','collection','group','import','block','database',
  'list','template','countdown','default','empty'
]) as cases(kind);
grant select on accounts to authenticated;
insert into auth.users (id, email) select id, kind || '-restore@test.invalid' from accounts;
insert into public.memos (user_id,content,deleted_at)
  select id,kind,case when kind='trash' then now() end from accounts where kind in ('memo','trash');
insert into public.canvas_documents (user_id,content)
  select id,'{"schemaVersion":1,"sections":[]}' from accounts where kind='canvas';
insert into public.collections (user_id,name) select id,kind from accounts where kind='collection';
insert into public.note_groups (user_id,name) select id,kind from accounts where kind='group';
insert into public.import_tasks (user_id,status) select id,'saved' from accounts where kind='import';
insert into public.synced_blocks (user_id) select id from accounts where kind='block';
insert into public.db_databases (user_id) select id from accounts where kind='database';
insert into public.task_lists (user_id,name,is_default)
  select id,kind,kind='default' from accounts where kind in ('list','default');
insert into public.task_templates (user_id,name,template)
  select id,kind,'{}' from accounts where kind='template';
insert into public.countdown_days (user_id,title,target_date)
  select id,kind,current_date from accounts where kind='countdown';

create function pg_temp.payload() returns jsonb language sql as $$
  select jsonb_build_object('restore_payload_version',1, 'data',
    '{
      "reading_items":[], "notes":[], "tags":[], "item_tags":[], "note_tags":[],
      "task_dependencies":[], "task_checklists":[], "task_tags":[], "lessons":[],
      "lesson_tags":[], "highlights":[], "favorites":[], "note_versions":[],
      "note_comment_threads":[], "note_comments":[], "note_suggestions":[]
    }'::jsonb || jsonb_build_object('tasks',jsonb_build_array(jsonb_build_object(
      'id',gen_random_uuid(),'title','incoming','status','todo','priority','medium',
      'category','work','is_pinned',false,'sort_order',0,'created_at',now(),'updated_at',now()
    ))))
$$;

create function pg_temp.check_account(subject uuid, label text) returns setof text
language plpgsql as $$
declare
  allowed boolean := label in ('empty','default');
begin
  perform set_config('request.jwt.claim.sub',subject::text,true);
  return next is(public.can_restore_backup(), allowed, label || ' preflight');
  return next is(public.restore_backup_v2_full(pg_temp.payload())->>'status',
    case when allowed then 'restored' else 'not_empty' end, label || ' atomic restore');
end;
$$;

select ok(not has_function_privilege('anon','public.can_restore_backup()','EXECUTE'),
  'anon cannot preflight');
select ok(not has_function_privilege('anon','public.restore_backup_v2(jsonb)','EXECUTE'),
  'anon cannot restore');
select ok(not has_function_privilege('authenticated','public.restore_backup_v2_write_096(jsonb)','EXECUTE'),
  'old implementation is internal');
set local role authenticated;
select pg_temp.check_account(id,kind) from accounts;
select set_config('request.jwt.claim.sub',(select id::text from accounts where kind='memo'),true);
select is(public.restore_backup_v2(pg_temp.payload())->>'status', 'not_empty',
  'base RPC also refuses existing memos');
select is((select content from public.memos where user_id=auth.uid()),'memo','original memo intact');
reset role;
select is((select count(*) from public.tasks join accounts on accounts.id=tasks.user_id
  where kind not in ('empty','default')),0::bigint,'no partial writes');
select is((select count(*) from public.tasks join accounts on accounts.id=tasks.user_id
  where kind in ('empty','default')),2::bigint,'fresh and default-only accounts both restored');
select * from finish();
rollback;
