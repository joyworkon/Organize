-- 099 个人全局搜索。保留 037 的字段和所有旧查询。行内加粗、链接等只改变样式，
-- 不能在两个相邻 text 节点之间插空格，也不能把第 100,001 个字符以后的正文丢掉。
create or replace function public.palette_document_text(node jsonb)
returns text language plpgsql immutable parallel safe
set search_path = pg_catalog as $$
declare
  pieces text;
begin
  if node is null then return ''; end if;
  if jsonb_typeof(node) = 'string' then return node #>> '{}'; end if;
  if jsonb_typeof(node->'text') = 'string' then return node->>'text'; end if;
  if node->>'type' = 'hardBreak' then return ' '; end if;
  if jsonb_typeof(node->'content') is distinct from 'array' then return ''; end if;

  select string_agg(case when jsonb_typeof(child->'text') = 'string' then child->>'text'
      else public.palette_document_text(child) end,
      case when node->>'type' in ('paragraph', 'heading', 'codeBlock') then '' else ' ' end order by pos)
    into pieces from jsonb_array_elements(node->'content') with ordinality as c(child,pos);
  return coalesce(pieces, '');
end $$;
revoke all on function public.palette_document_text(jsonb) from public, anon;
grant execute on function public.palette_document_text(jsonb) to authenticated;

-- 读取者权限 + 每一类都限定属主。个人搜索不混入分享给我的资料。
-- 在同一快照内返回每类最新的 8 行及完整命中数。所有输入均按字面量搜索。
create or replace function public.search_personal_content(p_query text)
returns table(kind text, item jsonb, total bigint)
language plpgsql stable security invoker
set search_path = pg_catalog, public as $$
declare
  me uuid := auth.uid();
  term text := btrim(p_query);
  pat text;
begin
  if me is null or coalesce(term, '') = '' then return; end if;
  pat := '%' || replace(replace(replace(term, chr(92), chr(92)||chr(92)),
    '%', chr(92)||'%'), '_', chr(92)||'_') || '%';
  return query
    (select 'reading'::text, jsonb_build_object('id', r.id, 'url', r.url, 'title', r.title, 'excerpt', r.excerpt),
        count(*) over ()
      from public.reading_items r
      where r.user_id = me and r.deleted_at is null and (r.title ilike pat or r.excerpt ilike pat)
      order by r.updated_at desc nulls last, r.id limit 8)
    union all
    (select 'note'::text, jsonb_build_object('id', n.id, 'title', n.title, 'content', n.content),
        count(*) over ()
      from public.notes n
      where n.user_id = me and n.deleted_at is null
        -- 常规笔记沿用 037 的生成列。仅对可能被截断、行内拆字、跨空格误配或早期纯文本的笔记补查。
        and (n.title ilike pat or (strpos(term, ' ') = 0 and n.search_text ilike pat) or
          case when (strpos(term, ' ') > 0 and n.search_text ilike replace(pat, ' ', '%'))
               or length(n.search_text) = 100000 or jsonb_typeof(n.content) = 'string'
               or n.content @? '$.**.content[1 to last] ? (@.type == "text")'
            then public.palette_document_text(n.content) ilike pat else false end)
      order by n.updated_at desc nulls last, n.id limit 8)
    union all
    (select 'task'::text, jsonb_build_object('id', t.id, 'title', t.title, 'description', t.description,
        'status', t.status, 'due_date', t.due_date), count(*) over ()
      from public.tasks t
      where t.user_id = me and t.deleted_at is null and (t.title ilike pat or t.description ilike pat)
      order by t.updated_at desc, t.id limit 8)
    union all
    (select 'lesson'::text, jsonb_build_object('id', l.id, 'title', l.title, 'content', l.content, 'lesson_type', l.lesson_type),
        count(*) over ()
      from public.lessons l
      where l.user_id = me and l.deleted_at is null and (l.title ilike pat or public.palette_document_text(l.content) ilike pat)
      order by l.updated_at desc, l.id limit 8)
    union all
    (select 'tag'::text, jsonb_build_object('id', g.id, 'name', g.name), count(*) over ()
      from public.tags g where g.user_id = me and g.name ilike pat
      order by g.name, g.id limit 8)
    union all
    (select 'memo'::text, jsonb_build_object('id', m.id, 'content', m.content), count(*) over ()
      from public.memos m where m.user_id = me and m.deleted_at is null and m.content ilike pat
      order by m.updated_at desc, m.id limit 8);
end $$;
revoke all on function public.search_personal_content(text) from public, anon;
grant execute on function public.search_personal_content(text) to authenticated;
