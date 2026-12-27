-- 102 · 列表和自动分组使用不同长度的纯文本摘要，按需请求。PostgREST computed fields。
-- 只依赖输入行，沿用原 notes 查询的列权限、RLS 及所属用户过滤。
create or replace function public.note_list_excerpt(n public.notes)
returns text language sql immutable security invoker parallel safe
set search_path = pg_catalog, public as $$
  select left(case
    when jsonb_typeof(n.content) = 'string' or n.content @? '$.**.content[1 to last] ? (@.type == "text")'
      then public.palette_document_text(n.content)
    else ltrim(n.search_text) end, 121)
$$;

create or replace function public.note_group_excerpt(n public.notes)
returns text language sql immutable security invoker parallel safe
set search_path = pg_catalog, public as $$
  select left(case when jsonb_typeof(n.content) = 'string' then n.content #>> '{}' else n.search_text end, 2000)
$$;

-- 只返回正文命中的词。页面与标题、标签合并做多词筛选后，再取展示中命中的正文定位块。
-- 037 的纯文本在相邻文本节点间加空格，并截断长文，这几类记录用 099 的原文提取函数。
create or replace function public.note_body_matches(p_terms text[])
returns table(id uuid, matched text[]) language sql stable security invoker
set search_path = pg_catalog, public as $$
  with terms as (
    select distinct lower(t) as term from unnest(p_terms) as a(t) where t <> ''
  ), bodies as (
    select n.id, lower(case
      when length(n.search_text) = 100000 or jsonb_typeof(n.content) = 'string'
        or n.content @? '$.**.content[1 to last] ? (@.type == "text")'
        then public.palette_document_text(n.content)
      else n.search_text end) as body
    from public.notes n where n.user_id = (select auth.uid()) and n.deleted_at is null
  )
  select b.id, array_agg(t.term order by t.term)
  from bodies b join terms t on strpos(b.body, t.term) > 0
  group by b.id
$$;
revoke all on function public.note_list_excerpt(public.notes), public.note_group_excerpt(public.notes),
  public.note_body_matches(text[]) from public, anon;
grant execute on function public.note_list_excerpt(public.notes), public.note_group_excerpt(public.notes),
  public.note_body_matches(text[]) to authenticated;

-- 列表分批展开后，一次选择的 UUID 仍可能超过 URL 长度。大批量走同一事务，
-- 继续受 notes 的行权限约束，部分目标已删除或不可见时整批回滚。
create or replace function public.set_note_list_pinned(p_ids uuid[], p_pinned boolean)
returns integer language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  changed integer;
  me uuid := auth.uid();
begin
  if me is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  if p_ids is null or p_pinned is null or array_position(p_ids,null) is not null then
    raise exception using errcode = '22023', message = 'Invalid selection';
  end if;
  update public.notes set is_pinned = p_pinned
  where id = any(p_ids) and user_id = me and deleted_at is null;
  get diagnostics changed = row_count;
  if changed <> cardinality(p_ids) then
    raise exception using errcode = '23514', message = 'Selection changed';
  end if;
  return changed;
end $$;
revoke all on function public.set_note_list_pinned(uuid[],boolean) from public, anon;
grant execute on function public.set_note_list_pinned(uuid[],boolean) to authenticated;
