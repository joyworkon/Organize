-- 默认关系是个人选择，独立于摘录引用、笔记正文及其协作修订号。
-- 禁止猜测历史默认值。来源可以是当前用户可读的分享，笔记必须归自己。
create table public.reading_note_defaults (
  user_id uuid not null references auth.users(id) on delete cascade,
  reading_item_id uuid not null references public.reading_items(id) on delete cascade,
  note_id uuid not null unique references public.notes(id) on delete cascade,
  primary key (user_id, reading_item_id)
);
alter table public.reading_note_defaults enable row level security;
revoke all on public.reading_note_defaults from public, anon, authenticated;
grant select on public.reading_note_defaults to authenticated;
grant all on public.reading_note_defaults to service_role;
create policy "My reading note choices" on public.reading_note_defaults for select
  to authenticated using (user_id = (select auth.uid()));

-- 扔进垃圾箱就解除默认。恢复旧笔记不抢回用户后来选定的新默认。
create function public.detach_reading_note_default() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  delete from public.reading_note_defaults where note_id = old.id;
  return new;
end;
$$;
revoke all on function public.detach_reading_note_default() from public, anon, authenticated;
create trigger detach_reading_note_default
after update of deleted_at, user_id, reading_item_id on public.notes
for each row when (new.deleted_at is not null or new.user_id is distinct from old.user_id
  or new.reading_item_id is distinct from old.reading_item_id)
execute function public.detach_reading_note_default();

-- 选择与新建使用同一事务锁。新建重试复用已提交的结果，改选要核对先前看到的默认值。
-- 不通过这个 RPC 写任何已有笔记的正文。追加只走编辑器与原保存链。
create function public.choose_reading_note(
  p_reading_item_id uuid,
  p_note_id uuid default null,
  p_previous_note_id uuid default null,
  p_title text default null,
  p_content jsonb default null
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  me uuid := auth.uid();
  current_id uuid;
  target_id uuid := p_note_id;
begin
  if me is null or p_reading_item_id is null then
    raise exception using errcode = '42501', message = '请先登录';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || ':' || p_reading_item_id::text, 98));
  perform 1 from public.reading_items r where r.id = p_reading_item_id and r.deleted_at is null
    and public.resource_role('reading_item', r.id) is not null for share;
  if not found then
    raise exception using errcode = '42501', message = '文章已删除或不可访问';
  end if;

  select d.note_id into current_id from public.reading_note_defaults d
  join public.notes n on n.id = d.note_id
  where d.user_id = me and d.reading_item_id = p_reading_item_id
    and n.user_id = me and n.deleted_at is null and n.reading_item_id = p_reading_item_id
  for share of n;
  if current_id is not null and (target_id is null or target_id = current_id) then
    return current_id;
  end if;
  if current_id is distinct from p_previous_note_id then
    raise exception using errcode = '40001', message = '默认笔记已变化，请刷新后重新选择';
  end if;
  if target_id is null then
    if nullif(btrim(p_title), '') is null or p_content->>'type' is distinct from 'doc'
        or jsonb_typeof(p_content->'content') is distinct from 'array' then
      raise exception using errcode = '22023', message = '缺少读书笔记初稿';
    end if;
    insert into public.notes(user_id, reading_item_id, title, content)
    values (me, p_reading_item_id, p_title, p_content) returning id into target_id;
  else
    perform 1 from public.notes n where n.id = target_id and n.user_id = me
      and n.reading_item_id = p_reading_item_id and n.deleted_at is null for share;
    if not found then
      raise exception using errcode = '42501', message = '请选择自己在本文下的有效笔记';
    end if;
  end if;
  insert into public.reading_note_defaults (user_id, reading_item_id, note_id)
  values (me, p_reading_item_id, target_id)
  on conflict (user_id, reading_item_id) do update set note_id = excluded.note_id;
  return target_id;
end;
$$;
revoke all on function public.choose_reading_note(uuid,uuid,uuid,text,jsonb) from public, anon;
grant execute on function public.choose_reading_note(uuid,uuid,uuid,text,jsonb) to authenticated;

-- 备份以 notes 的可选布尔值保存选择，不引入第二份待重映射的 ID。
-- 复用 093 的完整事务。关系只能绑定本次恢复出来的笔记及其原始来源。
alter function public.restore_backup_v2_full(jsonb) rename to restore_backup_full_093;
revoke all on function public.restore_backup_full_093(jsonb) from public, anon, authenticated, service_role;
create function public.restore_backup_v2_full(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  result jsonb;
  me uuid := auth.uid();
begin
  result := public.restore_backup_full_093(p_payload);
  if result->>'status' = 'restored' then
    insert into public.reading_note_defaults(user_id, reading_item_id, note_id)
    select me, n.reading_item_id, n.id
    from jsonb_to_recordset(p_payload->'data'->'notes') as b(id uuid, is_reading_default boolean)
    join public.notes n on n.id = b.id and n.user_id = me
    join public.reading_items r on r.id = n.reading_item_id and r.user_id = me
    where b.is_reading_default and n.deleted_at is null and r.deleted_at is null;
  end if;
  return result;
end;
$$;
revoke all on function public.restore_backup_v2_full(jsonb) from public, anon;
grant execute on function public.restore_backup_v2_full(jsonb) to authenticated;
