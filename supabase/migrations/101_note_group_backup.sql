-- 101 · 备份 v10 收录 094 的笔记分组和成员。094 的组合外键隔离账户，删除组只级联归属。
-- 兼容用不同默认权限建库的环境，明确授予客户端最小读写权限，沿用 094 的 RLS。
grant select, insert, update, delete on public.note_groups, public.note_group_members to authenticated;

-- 含分组时使用写入载荷 2。旧的 096 只认 1，若客户端先更新，会拒绝整批而不会漏掉分组。
-- 仅在新版入口降级内部载荷。097 的非空判断、事务锁、096 的大小限制和 100 的计数校验继续生效。
alter function public.restore_backup_v2_full(jsonb) rename to restore_backup_full_100;
revoke all on function public.restore_backup_full_100(jsonb) from public, anon, authenticated, service_role;

create function public.restore_backup_v2_full(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  me uuid := auth.uid();
  data jsonb := p_payload->'data';
  version text := p_payload->>'restore_payload_version';
  groups jsonb := data->'note_groups';
  members jsonb := data->'note_group_members';
  group_count integer;
  member_count integer;
  result jsonb;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if version = '1' then
    groups := coalesce(groups, '[]'::jsonb);
    members := coalesce(members, '[]'::jsonb);
  end if;
  if version is null or version not in ('1','2')
     or jsonb_typeof(groups) is distinct from 'array'
     or jsonb_typeof(members) is distinct from 'array'
     or (version = '1' and (groups <> '[]'::jsonb or members <> '[]'::jsonb)) then
    raise exception using errcode = '22023', message = 'Invalid group restore payload';
  end if;
  if jsonb_array_length(groups) > 10000 or jsonb_array_length(members) > 10000
     or (version = '2' and (select sum(jsonb_array_length(t.value)) from jsonb_each(data) as t) > 50000) then
    raise exception using errcode = '22023', message = 'Restore payload too large';
  end if;

  result := public.restore_backup_full_100(jsonb_set(p_payload, '{restore_payload_version}', '1'::jsonb));
  if result->>'status' is distinct from 'restored' then return result; end if;

  insert into public.note_groups(id, user_id, name, sort_order, created_at, updated_at)
  select g.id, me, g.name, g.sort_order, g.created_at, g.updated_at
  from jsonb_to_recordset(groups) as g(id uuid, name text, sort_order integer, created_at timestamptz, updated_at timestamptz);
  get diagnostics group_count = row_count;

  -- 不跳过主键冲突与悬空引用。任一归属无效时连同笔记、组、默认读书笔记一起回滚。
  insert into public.note_group_members(note_id, group_id, user_id, created_at)
  select m.note_id, m.group_id, me, m.created_at
  from jsonb_to_recordset(members) as m(note_id uuid, group_id uuid, created_at timestamptz);
  get diagnostics member_count = row_count;

  if group_count <> jsonb_array_length(groups) or member_count <> jsonb_array_length(members) then
    raise exception using errcode = '23514', message = 'restore_count_mismatch: note groups';
  end if;
  return jsonb_set(result, '{counts}', (result->'counts') ||
    jsonb_build_object('note_groups', group_count, 'note_group_members', member_count));
end;
$$;
revoke all on function public.restore_backup_v2_full(jsonb) from public, anon;
grant execute on function public.restore_backup_v2_full(jsonb) to authenticated;
