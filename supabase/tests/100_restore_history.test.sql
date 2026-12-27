begin;
select plan(18);
insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','history-one@example.invalid'),
 ('10000000-0000-4000-8000-000000000002','history-two@example.invalid');

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
insert into public.canvas_documents(id,title,content)
  values('10000000-0000-4000-8000-000000000003','留在原账户','{}');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
create temp table original as select '{
  "restore_payload_version":1,
  "data":{
    "reading_items":[{"id":"10000000-0000-4000-8000-000000000004","url":"https://example.invalid",
      "title":"历史文章","reading_status":"unread","reading_progress":0,"is_pinned":false,
      "created_at":"2021-01-01Z","updated_at":"2021-01-02Z"}],
    "notes":[{"id":"10000000-0000-4000-8000-000000000005","title":"旧笔记","content":{"type":"doc","content":[]},
      "is_pinned":false,"reading_item_id":"10000000-0000-4000-8000-000000000004","is_reading_default":true,
      "created_at":"2021-01-01Z","updated_at":"2021-01-02Z"}],
    "tags":[], "item_tags":[], "note_tags":[], "task_dependencies":[], "task_checklists":[], "task_tags":[],
    "lessons":[], "lesson_tags":[], "favorites":[], "note_versions":[],
    "note_comment_threads":[], "note_comments":[], "note_suggestions":[],
    "task_lists":[{"id":"10000000-0000-4000-8000-000000000006","name":"工作","sort_order":0,
      "created_at":"2021-01-01Z","updated_at":"2021-01-02Z"}],
    "tasks":[{"id":"10000000-0000-4000-8000-000000000007","title":"旧任务","status":"todo","category":"work",
      "priority":"medium","is_pinned":false,"sort_order":0,"list_id":"10000000-0000-4000-8000-000000000006",
      "created_at":"2021-01-01Z","updated_at":"2021-01-03Z"}],
    "task_activities":[{"id":"10000000-0000-4000-8000-000000000008","action":"created",
      "task_id":"10000000-0000-4000-8000-000000000007","created_at":"2021-01-01Z"}],
    "highlights":[{"id":"10000000-0000-4000-8000-000000000009",
      "reading_item_id":"10000000-0000-4000-8000-000000000004","note_id":"10000000-0000-4000-8000-000000000005",
      "color":"yellow","content":"旧高亮","created_at":"2021-01-01Z","updated_at":"2021-01-04Z"}]
  }
}'::jsonb as payload;

-- 故意在最后几张表制造一次冲突，验证前面的核心写入也被撤销。
set local organize.replaying_account = 'prior';
select throws_ok($$
  select public.restore_backup_v2_full(jsonb_set(payload,'{data,canvas_documents}',
    '[{"id":"10000000-0000-4000-8000-000000000003","title":"新画布","content":{},
       "created_at":"2021-01-01Z","updated_at":"2021-01-01Z"}]')) from original
$$,'23514','restore_count_mismatch: canvas_documents','未插入的画布阻断整批');
select ok(public.can_restore_backup(),'没有部分写入，可重试');
select is(current_setting('organize.replaying_account'),'prior','失败后恢复上层设置');
create temp table receipt as select public.restore_backup_v2_full(payload) as result from original;
select is((select result->>'status' from receipt),'restored','无冲突时整体恢复成功');
select is(current_setting('organize.replaying_account'),'prior','成功后恢复上层设置');
select is((select result#>>'{counts,task_activities}' from receipt),'1','原活动只记一次');
select is((select result#>>'{counts,highlights}' from receipt),'1','回执包含高亮');
select is((select result#>>'{counts,note_comments}' from receipt),'0','空表也有回执');
select is((select count(*) from public.reading_note_defaults),1::bigint,'保留默认读书笔记');
select is((select updated_at from public.notes),'2021-01-02Z'::timestamptz,'保留笔记时间');
select is((select updated_at from public.tasks),'2021-01-03Z'::timestamptz,'保留回填清单的任务时间');
select is((select updated_at from public.highlights),'2021-01-04Z'::timestamptz,'保留回填笔记的高亮时间');
select is((select created_at from public.task_activities),'2021-01-01Z'::timestamptz,'保留原始活动');

update public.notes set title='新标题' where user_id=auth.uid();
update public.tasks set status='done', completed_at=now() where user_id=auth.uid();
update public.highlights set note='补充想法' where user_id=auth.uid();
select is((select updated_at from public.notes),now(),'普通笔记编辑仍更新时间');
select is((select updated_at from public.tasks),now(),'普通任务编辑仍更新时间');
select is((select updated_at from public.highlights),now(),'普通标注仍更新时间');
select is((select count(*) from public.task_activities where action='status_changed'),1::bigint,'真实状态变更照常记录');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select is((select title from public.canvas_documents),'留在原账户','另一账户原件不变');
select * from finish();
rollback;
