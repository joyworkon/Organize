begin;
select plan(16);
insert into auth.users(id,email) values
 ('10200000-0000-4000-8000-000000000001','list-one@example.invalid'),
 ('10200000-0000-4000-8000-000000000002','list-two@example.invalid');

insert into public.notes(user_id,id,title,content,deleted_at) values
 ('10200000-0000-4000-8000-000000000001','10200000-0000-4000-8000-000000000011','随笔',
  '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"测试段"},{"type":"text","text":"落 AbC_100%","marks":[{"type":"bold"}]}]}]}',null),
 ('10200000-0000-4000-8000-000000000001','10200000-0000-4000-8000-000000000012','旧格式','"老式正文"',null),
 ('10200000-0000-4000-8000-000000000002','10200000-0000-4000-8000-000000000013','他人','"测试段落"',null),
 ('10200000-0000-4000-8000-000000000001','10200000-0000-4000-8000-000000000014','回收站','"测试段落"',now()),
 ('10200000-0000-4000-8000-000000000001','10200000-0000-4000-8000-000000000015','长文',
    jsonb_build_object('type','doc','content',jsonb_build_array(jsonb_build_object(
      'type','text','text',repeat('书',100010)||'末段关键词'))),null);

set local role authenticated;
set local request.jwt.claim.sub = '10200000-0000-4000-8000-000000000001';
select ok(not has_function_privilege('anon','public.note_body_matches(text[])','execute'),'匿名不可查询正文');
select is((select public.note_list_excerpt(n) from public.notes n where title='随笔'),'测试段落 AbC_100%','跨格式预览不加空格');
select is((select public.note_list_excerpt(n) from public.notes n where title='旧格式'),'老式正文','历史纯文本');
select is((select length(public.note_list_excerpt(n)) from public.notes n where title='长文'),121,'首屏预览有上限');
select is((select length(public.note_group_excerpt(n)) from public.notes n where title='长文'),2000,'自动分组有单独的按需上限');
select is((select count(*) from public.note_body_matches(array['段落'])),1::bigint,'不返回他人或回收站');
select is((select matched from public.note_body_matches(array['段落','段落','abC_100%','失配'])),
  array['abc_100%','段落'],'多词去重，跨行内样式，不区分大小写');
select is((select count(*) from public.note_body_matches(array['%x','bc_10_','bc%',''])),0::bigint,'特殊字符按字面值查找');
select is((select id from public.note_body_matches(array['末段关键词'])),'10200000-0000-4000-8000-000000000015'::uuid,'能查到超过 10 万字的尾部');
select is((select count(*) from public.note_body_matches(array['老式正文'])),1::bigint,'历史正文可搜');
select is((select count(*) from public.note_body_matches('{}'::text[])),0::bigint,'空搜索没有结果');
set local request.jwt.claim.sub = '10200000-0000-4000-8000-000000000002';
select is((select id from public.note_body_matches(array['段落'])),'10200000-0000-4000-8000-000000000013'::uuid,'另一人只能读自己的结果');
select throws_ok($$select public.set_note_list_pinned(array[
  '10200000-0000-4000-8000-000000000013','10200000-0000-4000-8000-000000000011']::uuid[],true)$$,
  '23514',null,'不能夹带他人笔记');
select is((select is_pinned from public.notes where title='他人'),false,'前一行也回滚');
set local request.jwt.claim.sub = '10200000-0000-4000-8000-000000000001';
insert into public.notes(user_id,title)
  select auth.uid(), 'batch-'||s from generate_series(1,1001) s;
select is(public.set_note_list_pinned(array(select id from public.notes where title like 'batch-%'),true),
  1001,'一次请求批量置顶');
select is((select count(*) from public.notes where is_pinned),1001::bigint,'其余笔记不变');
select * from finish();
rollback;
