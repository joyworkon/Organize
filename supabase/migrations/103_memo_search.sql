-- 103 速记全文与标签按同一个可见范围查询。页尾保留数据库微秒精度和 UUID。
-- 标签在关键词命中的全部速记上统计，切换选中标签时仍可看到其他候选。
create index if not exists memos_active_cursor_idx
  on public.memos(user_id, created_at desc, id desc) where deleted_at is null;

create or replace function public.memo_search_page(
  p_terms text[] default '{}',
  p_tag text default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 50,
  p_include_tags boolean default true
) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
  with
  bounds as (select least(500, greatest(0, coalesce(p_limit, 50))) as n),
  -- 仅为当前页取完整正文。关键词在正文和标签间做 AND 匹配，百分号等按字面量找。
  matched as (
    select m.id, m.created_at, m.tags
    from public.memos m
    where m.user_id = (select auth.uid()) and m.deleted_at is null
      and not exists (
        select 1 from unnest(p_terms) as term(word)
        where strpos(lower(m.content), lower(term.word)) = 0
          and not exists (
            select 1 from unnest(m.tags) as t(tag)
            where strpos(lower(t.tag), lower(term.word)) > 0
          )
      )
  ), filtered as (
    select id, created_at from matched
    where p_tag is null or tags @> array[p_tag]
  ), windowed as (
    select id, created_at from filtered
    where p_before is null or created_at < p_before
      or (created_at = p_before and id < p_before_id)
    order by created_at desc, id desc
    limit (select n + 1 from bounds)
  ), page as (
    select m.*
    from (select id from windowed order by created_at desc, id desc limit (select n from bounds)) w
    join public.memos m using (id)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(p order by p.created_at desc, p.id desc) from page p), '[]'::jsonb),
    'total', (select count(*) from filtered),
    'hasMore', (select count(*) from windowed) > (select n from bounds),
    'tags', case when p_include_tags then coalesce((
      select jsonb_agg(c order by c.count desc, c.tag) from (
        select t.tag, count(distinct m.id) as count
        from matched m cross join lateral unnest(m.tags) as t(tag)
        where t.tag is not null and t.tag <> ''
        group by t.tag
      ) c
    ), '[]'::jsonb) end
  )
$$;

revoke all on function public.memo_search_page(text[],text,timestamptz,uuid,integer,boolean) from public, anon;
grant execute on function public.memo_search_page(text[],text,timestamptz,uuid,integer,boolean) to authenticated;
