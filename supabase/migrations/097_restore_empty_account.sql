-- 只允许恢复到没有个人内容的账户。回收站内容也必须保留。
-- 标签关联、任务附件、导入文件、评论及集合成员等由所属主记录覆盖。
-- 不把自动创建的个人空间、配置、033 的默认清单或刚上传的文件当成个人内容。
-- 使用当前会话身份，不能传其他人的 id 探测账户状态。
create or replace function public.can_restore_backup()
returns boolean
language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  return not (
    exists (select 1 from public.reading_items where user_id = me)
    or exists (select 1 from public.notes where user_id = me)
    or exists (select 1 from public.tags where user_id = me)
    or exists (select 1 from public.tasks where user_id = me)
    or exists (select 1 from public.lessons where user_id = me)
    or exists (select 1 from public.highlights where user_id = me)
    or exists (select 1 from public.favorites where user_id = me)
    or exists (select 1 from public.memos where user_id = me)
    or exists (select 1 from public.canvas_documents where user_id = me)
    or exists (select 1 from public.collections where user_id = me)
    or exists (select 1 from public.note_groups where user_id = me)
    or exists (select 1 from public.import_tasks where user_id = me)
    or exists (select 1 from public.synced_blocks where user_id = me)
    or exists (select 1 from public.db_databases where user_id = me)
    or exists (select 1 from public.db_rows where user_id = me)
    or exists (select 1 from public.task_lists where user_id = me and not is_default)
    or exists (select 1 from public.task_templates where user_id = me)
    or exists (select 1 from public.countdown_days where user_id = me)
  );
end;
$$;
revoke all on function public.can_restore_backup() from public, anon;
grant execute on function public.can_restore_backup() to authenticated;

-- 所有版本的恢复 RPC 最终都先调用 restore_backup_v2。保留 096 的完整校验和
-- 写入逻辑供内部调用，撤销客户端直调权限，避免绕过扩展后的非空判断。
alter function public.restore_backup_v2(jsonb) rename to restore_backup_v2_write_096;
revoke all on function public.restore_backup_v2_write_096(jsonb) from public, anon, authenticated, service_role;

create function public.restore_backup_v2(p_payload jsonb)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  -- 与 096 同一把可重入事务锁，持有到外层写完速记、画布等扩展表。
  -- 必须在获得锁之后用独立语句读取，不能沿用上传前的结果。
  perform pg_advisory_xact_lock(hashtext(me::text));
  if not public.can_restore_backup() then
    return jsonb_build_object('status', 'not_empty');
  end if;
  return public.restore_backup_v2_write_096(p_payload);
end;
$$;
revoke all on function public.restore_backup_v2(jsonb) from public, anon;
grant execute on function public.restore_backup_v2(jsonb) to authenticated;
