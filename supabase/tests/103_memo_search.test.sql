begin;
select plan(18);
insert into auth.users(id,email) values
 ('10300000-0000-4000-8000-000000000001','memo-first@example.invalid'),
 ('10300000-0000-4000-8000-000000000002','memo-second@example.invalid');
insert into public.memos(user_id, id, created_at, content, tags)
  select '10300000-0000-4000-8000-000000000001',
    ('10300000-0000-4000-9000-' || lpad(s::text,12,'0'))::uuid,
    '2026-03-02T12:00:00.123456Z',
    case when s = 501 then 'READ · 孤本 50%_完成' else '普通记录' end,
    case when s = 501 then array['阅读','特选','特选'] else array['阅读'] end
  from generate_series(1,1001) s;
insert into public.memos(user_id, content, tags, created_at, deleted_at) values
 ('10300000-0000-4000-8000-000000000001','微秒尾页','{尾页}','2026-03-02T12:00:00.123455Z',null),
 ('10300000-0000-4000-8000-000000000001','READ 孤本','{特选}',now(),now()),
 ('10300000-0000-4000-8000-000000000002','READ 孤本','{特选}',now(),null);

select ok(not has_function_privilege('anon',
  'public.memo_search_page(text[],text,timestamptz,uuid,integer,boolean)', 'EXECUTE'), '匿名角色无执行权限');
set local role authenticated;
set local request.jwt.claim.sub = '10300000-0000-4000-8000-000000000001';

create temp table pages(i int, batch jsonb);
insert into pages values (1, public.memo_search_page(p_limit => 888));
insert into pages
  select 2, public.memo_search_page(p_before => (batch #>> '{items,-1,created_at}')::timestamptz,
    p_before_id => (batch #>> '{items,-1,id}')::uuid, p_limit => 500, p_include_tags => false)
  from pages where i=1;
insert into pages
  select 3, public.memo_search_page(p_before => (batch #>> '{items,-1,created_at}')::timestamptz,
    p_before_id => (batch #>> '{items,-1,id}')::uuid, p_limit => 500)
  from pages where i=2;

select is((select batch->>'total' from pages where i=1),'1002','总数超过默认行数上限且仅包含本人的未删记录');
select is((select jsonb_array_length(batch->'items') from pages where i=1),500,'即使直接调用也限制每页 500 条');
select is((select batch #>> '{tags,0,count}' from pages where i=1),'1001','统计范围不限首次加载');
select is((select batch->>'hasMore' from pages where i=1),'true','还有下一页');
select is((select batch #>> '{items,0,content}' from pages where i=2),'READ · 孤本 50%_完成','同一微秒的第 501 条可达');
select is((select batch->>'total' from pages where i=2),'1002','总数不受游标影响');
select is((select batch->'tags' from pages where i=2),'null'::jsonb,'续页可跳过聚合');
select is((select batch #>> '{items,-1,content}' from pages where i=3),'微秒尾页','精确区分相邻微秒');
select is((select batch->>'hasMore' from pages where i=3),'false','尾页停止');
select is((select count(distinct value->>'id') from pages, jsonb_array_elements(batch->'items')),1002::bigint,'三页无遗漏');
select is((select sum(jsonb_array_length(batch->'items')) from pages),1002::bigint,'三页无重复');

select is(public.memo_search_page(p_tag => '特选')->>'total','1','独立标签可找到唯一历史命中');
select is(public.memo_search_page(array['read','特选'])->>'total','1','大小写无关且所有词都要在正文或标签中出现');
select is(public.memo_search_page(array['%_'], '阅读') #>> '{items,0,content}', 'READ · 孤本 50%_完成','通配符按字面搜索');
select is(public.memo_search_page(array['孤本'], '尾页')->>'total','0','关键词与标签取交集');
select is(public.memo_search_page(array['孤本'], '阅读') #>> '{tags,1,count}','1','关键词范围内按速记去重计数');
set local request.jwt.claim.sub = '10300000-0000-4000-8000-000000000002';
select is(public.memo_search_page()->>'total','1','切换身份后看不到前一用户的记录');
select * from finish();
rollback;
