-- Run the entire restore chain: checking only the exported JSON misses dropped columns.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('96000000-0000-4000-8000-000000000001', 'restore-schedule@test.invalid'),
  ('96000000-0000-4000-8000-000000000002', 'restore-reject@test.invalid');

set local role authenticated;
set local request.jwt.claim.sub = '96000000-0000-4000-8000-000000000001';

create temp table schedule_payload as
with defaults as (
  select jsonb_build_object('status','todo', 'priority','medium', 'category','work',
    'is_pinned',false, 'sort_order',0, 'created_at',now(), 'updated_at',now()) as task
)
select jsonb_build_object('restore_payload_version', 1, 'data',
  '{
    "reading_items":[], "notes":[], "tags":[], "item_tags":[], "note_tags":[],
    "task_dependencies":[], "task_checklists":[], "task_tags":[], "lessons":[],
    "lesson_tags":[], "highlights":[], "favorites":[], "note_versions":[],
    "note_comment_threads":[], "note_comments":[], "note_suggestions":[]
  }'::jsonb || jsonb_build_object(
    'task_lists', jsonb_build_array(jsonb_build_object(
      'id','96100000-0000-4000-8000-000000000001', 'name','工作', 'sort_order',1,
      'created_at',now(), 'updated_at',now())),
    'tasks', jsonb_build_array(
      task || '{
        "id":"96200000-0000-4000-8000-000000000001", "title":"第一场",
        "due_date":"2026-02-28T15:30:00Z"
      }'::jsonb,
      task || '{
        "id":"96200000-0000-4000-8000-000000000002", "title":"第二场",
        "status":"done", "completed_at":"2026-03-07T15:30:00Z",
        "due_date":"2026-03-07T15:30:00Z",
        "schedule_start_at":"2026-03-07T09:00:00-05:00",
        "schedule_end_at":"2026-03-07T10:30:00-05:00",
        "all_day":false, "timezone":"America/New_York",
        "recurrence_rule":{"frequency":"weekly","interval":1},
        "series_id":"96200000-0000-4000-8000-000000000001",
        "source_id":"96200000-0000-4000-8000-000000000001",
        "list_id":"96100000-0000-4000-8000-000000000001"
      }'::jsonb,
      task || '{
        "id":"96200000-0000-4000-8000-000000000003", "title":"跨天全天任务",
        "schedule_start_at":"2026-03-08T00:00:00+08:00",
        "schedule_end_at":"2026-03-10T00:00:00+08:00",
        "all_day":true, "timezone":"Asia/Shanghai", "recurrence_rule":null,
        "parent_task_id":"96200000-0000-4000-8000-000000000001"
      }'::jsonb),
    'task_reminders', jsonb_build_array(jsonb_build_object(
      'id','96300000-0000-4000-8000-000000000001',
      'task_id','96200000-0000-4000-8000-000000000002',
      'anchor','start', 'offset_minutes',-10, 'notified_at','2026-03-07T13:50:00Z',
      'created_at',now()))
  )) as body from defaults;

-- Invalid references and reversed intervals must roll back even if a client skips preflight.
set local request.jwt.claim.sub = '96000000-0000-4000-8000-000000000002';
select throws_ok(
  $$select public.restore_backup_v2_full(jsonb_set(body, '{data,tasks,1,source_id}',
    '"96900000-0000-4000-8000-000000000001"')) from schedule_payload$$,
  '23503', 'Restore contains an unknown reference', 'reject dangling source');
select throws_ok(
  $$select public.restore_backup_v2_full(jsonb_set(body, '{data,tasks,1,series_id}',
    '"96900000-0000-4000-8000-000000000001"')) from schedule_payload$$,
  '23503', 'Restore contains an unknown reference', 'reject dangling series');
select throws_ok(
  $$select public.restore_backup_v2_full(jsonb_set(body, '{data,tasks,1,schedule_end_at}',
    '"2026-03-06T10:00:00Z"')) from schedule_payload$$,
  '23514', null, 'reject reversed interval');
select is((select count(*) from public.tasks where user_id=auth.uid()), 0::bigint,
  'no partial tasks on failure');

set local request.jwt.claim.sub = '96000000-0000-4000-8000-000000000001';
select is((select public.restore_backup_v2_full(body)->>'status' from schedule_payload),
  'restored', 'restore via full RPC');
select ok((select schedule_start_at = '2026-02-28T15:30:00Z' and schedule_end_at is null
    and all_day is null and recurrence_rule is null
  from public.tasks where id='96200000-0000-4000-8000-000000000001'),
  'legacy due_date still supplies the start time');
select ok((select schedule_start_at = '2026-03-07T14:00:00Z'
    and schedule_end_at = '2026-03-07T15:30:00Z' and due_date = schedule_end_at
    and all_day is false and timezone='America/New_York'
    and recurrence_rule='{"frequency":"weekly","interval":1}'::jsonb
  from public.tasks where id='96200000-0000-4000-8000-000000000002'),
  'timed task preserves both endpoints, zone, false and weekly rule');
select ok((select series_id='96200000-0000-4000-8000-000000000001' and source_id=series_id
    and list_id='96100000-0000-4000-8000-000000000001'
  from public.tasks where id='96200000-0000-4000-8000-000000000002'),
  'series, source and list relationships survive');
select ok((select schedule_start_at='2026-03-07T16:00:00Z'
    and schedule_end_at='2026-03-09T16:00:00Z' and all_day is true and timezone='Asia/Shanghai'
    and parent_task_id='96200000-0000-4000-8000-000000000001'
  from public.tasks where id='96200000-0000-4000-8000-000000000003'),
  'multi-day all-day task retains its parent and local boundaries');
select is((select notified_at from public.task_reminders where id='96300000-0000-4000-8000-000000000001'),
  '2026-03-07T13:50:00Z'::timestamptz, 'restoring the schedule does not reset sent reminders');
create temp table next_instance as
  select public.complete_recurring_task('96200000-0000-4000-8000-000000000002') as id;
select ok((select schedule_start_at='2026-03-14T13:00:00Z' and schedule_end_at='2026-03-14T14:30:00Z'
    and source_id='96200000-0000-4000-8000-000000000002'
    and series_id='96200000-0000-4000-8000-000000000001'
  from public.tasks join next_instance using(id)), 'next occurrence stays at 09:00 local across DST');
select is(public.complete_recurring_task('96200000-0000-4000-8000-000000000002'),
  null::uuid, 'replaying completion does not duplicate the next occurrence');

select * from finish();
rollback;
