begin;
select plan(19);
create function pg_temp.uid(i int) returns uuid language sql immutable as $$
  select ('98000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid
$$;
insert into auth.users(id,email) select pg_temp.uid(i), 'reading-default-'||i||'@example.invalid'
  from generate_series(1,2) i;
insert into public.reading_items(id,user_id,url,title)
  select pg_temp.uid(i),pg_temp.uid(1),'https://example.com/'||i,'原文'
  from generate_series(10,12) i;
insert into public.notes(id,user_id,reading_item_id,title,content)
  values (pg_temp.uid(20),pg_temp.uid(1),pg_temp.uid(10),'摘录','{"type":"doc"}'),
         (pg_temp.uid(21),pg_temp.uid(1),pg_temp.uid(10),'旧笔记','{"type":"doc"}'),
         (pg_temp.uid(22),pg_temp.uid(1),pg_temp.uid(11),'其他文章','{"type":"doc"}'),
         (pg_temp.uid(23),pg_temp.uid(2),pg_temp.uid(10),'他人','{"type":"doc"}');
insert into public.workspaces(id,owner_id,name) values (pg_temp.uid(30),pg_temp.uid(1),'读者');
insert into public.workspace_members(workspace_id,user_id,role) values (pg_temp.uid(30),pg_temp.uid(2),'guest');
insert into public.resource_acl(workspace_id,resource_type,resource_id,access_role,created_by)
  values (pg_temp.uid(30),'reading_item',pg_temp.uid(10),'viewer',pg_temp.uid(1));
select ok(not has_table_privilege('authenticated','reading_note_defaults','INSERT'),'禁止绕过选择事务直写');
select ok(not has_function_privilege('anon','choose_reading_note(uuid,uuid,uuid,text,jsonb)','execute'),'匿名不得写入');
select ok(not has_function_privilege('authenticated','restore_backup_full_093(jsonb)','execute'),'旧恢复主体不对外开放');
set local role authenticated;
set local request.jwt.claim.sub = '98000000-0000-4000-8000-000000000001';
select is((select count(*) from reading_note_defaults),0::bigint,'原有两篇不猜默认');
select throws_ok($$select choose_reading_note(pg_temp.uid(10),pg_temp.uid(22))$$,'42501',null,'禁止跨文章');
select throws_ok($$select choose_reading_note(pg_temp.uid(10),pg_temp.uid(23))$$,'42501',null,'禁止指定其他用户笔记');
select is(choose_reading_note(pg_temp.uid(10),pg_temp.uid(21)),pg_temp.uid(21),'旧笔记显式选定');
select throws_ok($$select choose_reading_note(pg_temp.uid(10),pg_temp.uid(20))$$,'40001',null,'旧页面改选冲突');
select is(choose_reading_note(pg_temp.uid(10),pg_temp.uid(20),pg_temp.uid(21)),pg_temp.uid(20),'明确改选');
select is((select count(*) from notes where reading_item_id=pg_temp.uid(10)
  and content='{"type":"doc"}' and title in ('摘录','旧笔记')),2::bigint,'两篇原件不变');
select lives_ok($$select choose_reading_note(pg_temp.uid(12),null,null,'读书笔记','{"type":"doc","content":[]}')$$,'新建');
select is(choose_reading_note(pg_temp.uid(12),null,null,'重试','{"type":"doc","content":[]}'),
  (select note_id from reading_note_defaults where reading_item_id=pg_temp.uid(12)),'重试复用');
select is((select count(*) from notes where reading_item_id=pg_temp.uid(12)),1::bigint,'没有多余笔记');

set local request.jwt.claim.sub = '98000000-0000-4000-8000-000000000002';
select is((select count(*) from reading_note_defaults),0::bigint,'看不到他人的默认选择');
select throws_ok($$select choose_reading_note(pg_temp.uid(11),null,null,'新','{"type":"doc","content":[]}')$$,
  '42501',null,'无权阅读不得建立默认');
select lives_ok($$select choose_reading_note(pg_temp.uid(10),null,null,'个人笔记','{"type":"doc","content":[]}')$$,
  '只读者可创建自己的读书笔记');
select is((select count(*) from notes where reading_item_id=pg_temp.uid(10) and user_id=auth.uid()),2::bigint,
  '新笔记归只读者个人所有');
set local request.jwt.claim.sub = '98000000-0000-4000-8000-000000000001';
select is((select note_id from reading_note_defaults where reading_item_id=pg_temp.uid(10)),pg_temp.uid(20),
  '只读者的写入不影响原主');
reset role;
update notes set deleted_at=now() where id=pg_temp.uid(20);
update notes set deleted_at=null where id=pg_temp.uid(20);
select is((select count(*) from reading_note_defaults where note_id=pg_temp.uid(20)),0::bigint,
  '移入垃圾箱解除默认，恢复不强行指定');
select * from finish();
rollback;
