-- 100 历史备份回放。096 先写入原始行，随后分层回填页面属性、任务层级和高亮关联。
-- 这些 UPDATE 不代表新编辑，INSERT 也不应在原有任务活动之外凭空再记一条 created。
-- 只在 097 空账户检查之上的完整恢复链标记本次用户。成功/拒绝均复原，异常随事务回滚。
-- 该标志只影响时间与日志，不用于判权。保持原触发器函数及其它所有表的行为。

-- 仅限新建行的关联回填。067 的 ydoc 不进备份，恢复时 notes 使用全新主键。
-- 正文、标题的真正修改和来自未来的笔记时间仍要经过原时间戳触发器，避免旧缓存覆盖正文。
create or replace trigger update_notes_updated_at before update on public.notes
  for each row when (
    current_setting('organize.replaying_account', true) is distinct from new.user_id::text
    or current_user in ('anon', 'authenticated', 'service_role')
    or new.content is distinct from old.content or new.title is distinct from old.title
    or old.updated_at > now()
  ) execute function public.update_updated_at_column();
create or replace trigger update_highlights_updated_at before update on public.highlights
  for each row when (
    current_setting('organize.replaying_account', true) is distinct from new.user_id::text
    or current_user in ('anon', 'authenticated', 'service_role')
  ) execute function public.update_updated_at_column();
create or replace trigger update_tasks_updated_at before update on public.tasks
  for each row when (
    current_setting('organize.replaying_account', true) is distinct from new.user_id::text
    or current_user in ('anon', 'authenticated', 'service_role')
  ) execute function public.update_updated_at_column();
create or replace trigger trg_log_task_activity after insert or update on public.tasks
  for each row when (
    current_setting('organize.replaying_account', true) is distinct from new.user_id::text
    or current_user in ('anon', 'authenticated', 'service_role')
  ) execute function public.log_task_activity();

-- 沿用 098 的入口与默认读书笔记选择。补齐旧函数未报告的 18 张表，
-- 让上层 ON CONFLICT DO NOTHING 等部分写入同样触发事务回滚。
create or replace function public.restore_backup_v2_full(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  result jsonb;
  me uuid := auth.uid();
  counts jsonb;
  entry record;
  previous_replay text := current_setting('organize.replaying_account', true);
begin
  perform set_config('organize.replaying_account', coalesce(me::text, ''), true);
  result := public.restore_backup_full_093(p_payload);
  perform set_config('organize.replaying_account', coalesce(previous_replay, ''), true);
  if result->>'status' is distinct from 'restored' then return result; end if;

  insert into public.reading_note_defaults(user_id, reading_item_id, note_id)
  select me, n.reading_item_id, n.id
  from jsonb_to_recordset(p_payload->'data'->'notes') as b(id uuid, is_reading_default boolean)
  join public.notes n on n.id = b.id and n.user_id = me
  join public.reading_items r on r.id = n.reading_item_id and r.user_id = me
  where b.is_reading_default and n.deleted_at is null and r.deleted_at is null;

  -- 从本人拥有的父记录统计关联项，排除在他人笔记上的协作评论。默认清单可以预先存在。
  counts := (result->'counts') || jsonb_build_object(
    'item_tags', (select count(*) from public.item_tags x join public.reading_items r on r.id = x.item_id where r.user_id = me),
    'note_tags', (select count(*) from public.note_tags x join public.notes n on n.id = x.note_id where n.user_id = me),
    'task_dependencies', (select count(*) from public.task_dependencies where user_id = me),
    'task_checklists', (select count(*) from public.task_checklists x join public.tasks t on t.id = x.task_id where t.user_id = me),
    'task_tags', (select count(*) from public.task_tags x join public.tasks t on t.id = x.task_id where t.user_id = me),
    'lesson_tags', (select count(*) from public.lesson_tags x join public.lessons l on l.id = x.lesson_id where l.user_id = me),
    'highlights', (select count(*) from public.highlights where user_id = me),
    'favorites', (select count(*) from public.favorites where user_id = me),
    'note_versions', (select count(*) from public.note_versions x join public.notes n on n.id = x.note_id where n.user_id = me),
    'note_comment_threads', (select count(*) from public.note_comment_threads x join public.notes n on n.id = x.note_id where n.user_id = me),
    'note_comments', (select count(*) from public.note_comments x join public.note_comment_threads t on t.id = x.thread_id
      join public.notes n on n.id = t.note_id where n.user_id = me),
    'note_suggestions', (select count(*) from public.note_suggestions x join public.notes n on n.id = x.note_id where n.user_id = me),
    'task_lists', (select count(*) from public.task_lists t join jsonb_to_recordset(p_payload->'data'->'task_lists') as x(id uuid)
      on x.id = t.id where t.user_id = me),
    'task_reminders', (select count(*) from public.task_reminders where user_id = me),
    'task_attachments', (select count(*) from public.task_attachments where user_id = me),
    'task_activities', (select count(*) from public.task_activities where user_id = me),
    'task_templates', (select count(*) from public.task_templates where user_id = me),
    'countdown_days', (select count(*) from public.countdown_days where user_id = me)
  );

  for entry in select * from jsonb_each_text(counts) loop
    if entry.value::bigint is distinct from coalesce(jsonb_array_length(p_payload->'data'->entry.key), 0) then
      raise exception using errcode = '23514', message = 'restore_count_mismatch: ' || entry.key;
    end if;
  end loop;
  return jsonb_set(result, '{counts}', counts);
end;
$$;
revoke all on function public.restore_backup_v2_full(jsonb) from public, anon;
grant execute on function public.restore_backup_v2_full(jsonb) to authenticated;
