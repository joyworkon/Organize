begin;
select plan(24);
insert into auth.users(id,email) values
 ('10100000-0000-4000-8000-000000000001','group-one@example.invalid'),
 ('10100000-0000-4000-8000-000000000002','group-two@example.invalid');
set local role authenticated;
set local request.jwt.claim.sub = '10100000-0000-4000-8000-000000000001';
create temp table original as select '{
  "restore_payload_version":2,
  "data":{
    "notes":[{"id":"10100000-0000-4000-8000-000000000003","title":"笔记","content":{"type":"doc","content":[]},
      "is_pinned":false,"reading_item_id":null,"created_at":"2020-01-01Z","updated_at":"2021-01-01Z"}],
    "reading_items":[], "tags":[], "item_tags":[], "note_tags":[], "tasks":[], "task_dependencies":[],
    "task_checklists":[], "task_tags":[], "lessons":[], "lesson_tags":[], "highlights":[], "favorites":[],
    "note_versions":[], "note_comment_threads":[], "note_comments":[], "note_suggestions":[],
    "note_groups":[
      {"id":"10100000-0000-4000-8000-000000000004","name":"阅读","sort_order":-3,"created_at":"2021-02-01Z","updated_at":"2021-02-02Z"},
      {"id":"10100000-0000-4000-8000-000000000005","name":"空组","sort_order":5,"created_at":"2021-02-03Z","updated_at":"2021-02-04Z"}],
    "note_group_members":[{"note_id":"10100000-0000-4000-8000-000000000003",
      "group_id":"10100000-0000-4000-8000-000000000004","created_at":"2021-02-05Z"}]
  }
}'::jsonb as payload;
select ok(not has_function_privilege('authenticated','public.restore_backup_full_100(jsonb)','execute'),'不能绕过新版入口');
select ok(not has_function_privilege('anon','public.restore_backup_v2_full(jsonb)','execute'),'匿名无权限');
select ok(has_table_privilege('authenticated','public.note_groups','DELETE') and
  has_table_privilege('authenticated','public.note_group_members','UPDATE'),'允许本人更新归属及删除分组');

set local request.jwt.claim.sub = '10100000-0000-4000-8000-000000000002';
insert into public.note_groups(id,name) values ('10100000-0000-4000-8000-000000000006','他人的组');
set local request.jwt.claim.sub = '10100000-0000-4000-8000-000000000001';

select throws_ok($$ select public.restore_backup_v2_full(payload #- '{data,note_groups}') from original $$,
  '22023',null,'新版写入不能缺分组表');
select throws_ok($$ select public.restore_backup_v2_full(jsonb_set(payload,'{restore_payload_version}','1')) from original $$,
  '22023',null,'旧版写入不得夹带非空分组');
select throws_ok($$ select public.restore_backup_v2_full(jsonb_set(payload,'{data,note_group_members,0,group_id}',
  '"10100000-0000-4000-8000-000000000006"')) from original $$,'23503',null,'不可指向他人的组');
select ok(public.can_restore_backup(),'关系失败时笔记和组均未写入');
select throws_ok($$ select public.restore_backup_v2_full(jsonb_set(payload,'{data,note_group_members}',
  (payload#>'{data,note_group_members}') || (payload#>'{data,note_group_members}'))) from original $$,
  '23505',null,'同一笔记不能重复归组');
select ok(public.can_restore_backup(),'未留下部分数据');

create temp table receipt as select public.restore_backup_v2_full(payload) as result from original;
select is((select result->>'status' from receipt),'restored','可以重试');
select is((select result#>>'{counts,note_groups}' from receipt),'2','包括空组');
select is((select result#>>'{counts,note_group_members}' from receipt),'1','成员回执');
select is((select array_agg(name order by sort_order) from public.note_groups),array['阅读','空组'],'保留名称与顺序');
select is((select updated_at from public.note_groups where name='空组'),'2021-02-04Z'::timestamptz,'保留分组修改时间');
select is((select created_at from public.note_group_members),'2021-02-05Z'::timestamptz,'保留成员时间');
select is((select public.restore_backup_v2_full(payload)->>'status' from original),'not_empty','重复恢复被拒绝');

select throws_ok($$ insert into public.note_group_members(note_id,group_id) values
  ('10100000-0000-4000-8000-000000000003','10100000-0000-4000-8000-000000000005'),
  ('10100000-0000-4000-8000-000000000007','10100000-0000-4000-8000-000000000005')
  on conflict(note_id) do update set group_id = excluded.group_id $$,'23503',null,'整批移入出现悬空笔记');
select is((select group_id from public.note_group_members),'10100000-0000-4000-8000-000000000004'::uuid,'前一行未被移动');
delete from public.note_groups where id='10100000-0000-4000-8000-000000000005';
select throws_ok($$ insert into public.note_group_members(note_id,group_id) values
  ('10100000-0000-4000-8000-000000000003','10100000-0000-4000-8000-000000000005')
  on conflict(note_id) do update set group_id = excluded.group_id $$,'23503',null,'目标组已删除');
select is((select group_id from public.note_group_members),'10100000-0000-4000-8000-000000000004'::uuid,'旧归属仍在');
delete from public.note_groups where id='10100000-0000-4000-8000-000000000004';
select is((select count(*) from public.note_group_members),0::bigint,'删组级联移出');
select is((select updated_at from public.notes),'2021-01-01Z'::timestamptz,'笔记仍在且不改变最近编辑时间');
set local request.jwt.claim.sub = '10100000-0000-4000-8000-000000000002';
select is((select name from public.note_groups),'他人的组','另一用户数据不变');
select is((select count(*) from public.notes),0::bigint,'不会看到他人笔记');
select * from finish();
rollback;
