-- 「与我共享」一页最多 100 条，一次请求取得有效角色。沿用 notes 的 RLS 和
-- 063 的 resource_role，不接收客户端声明的用户，也不授予新的表权限。
create or replace function public.shared_note_roles(p_note_ids uuid[])
returns table(note_id uuid, access_role text)
language sql stable security invoker
set search_path = pg_catalog, public as $$
  select n.id, public.resource_role('note', n.id)
    from public.notes n
   where n.id = any(p_note_ids[1:100])
     and n.deleted_at is null
     and n.user_id <> (select auth.uid())
$$;

revoke all on function public.shared_note_roles(uuid[]) from public, anon;
grant execute on function public.shared_note_roles(uuid[]) to authenticated;
