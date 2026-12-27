begin;
select plan(22);
create function pg_temp.uid(i int) returns uuid language sql immutable as $$
  select ('99000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid
$$;
insert into auth.users(id,email)
  select pg_temp.uid(i),'palette-'||i||'@example.invalid' from generate_series(1,2) i;

insert into public.notes(user_id,id,title,content) values
 (pg_temp.uid(1),pg_temp.uid(3),'同一个标题','{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"夏天的"},{"type":"text","text":"故事","marks":[{"type":"bold"}]}]}]}'),
 (pg_temp.uid(1),pg_temp.uid(4),'同一个标题',jsonb_build_object('type','doc','content',jsonb_build_array(jsonb_build_object('type','paragraph','content',jsonb_build_array(jsonb_build_object('type','text','text',repeat('远',100300)||'最后一段')))))),
 (pg_temp.uid(2),pg_temp.uid(5),'只属于另一人的标题','{}');
insert into public.notes(user_id,id,title,deleted_at) values (pg_temp.uid(1),pg_temp.uid(6),'回收样本',now());
insert into public.notes(user_id,id,title) select pg_temp.uid(1),pg_temp.uid(i),'系列摘录'||i from generate_series(10,19) i;
insert into public.reading_items(user_id,url,title,excerpt)
 values(pg_temp.uid(1),'https://example.invalid','长途旅行','摘要里的红色灯塔');
insert into public.tasks(user_id,title,description) values(pg_temp.uid(1),'周日计划','晒好的海盐');
insert into public.lessons(user_id,title,content) values(pg_temp.uid(1),'日落前的反思',
 '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"黄昏时分"}]}]}');
insert into public.tags(user_id,name) values(pg_temp.uid(1),'漫游笔记');
insert into public.memos(user_id,content) values(pg_temp.uid(1),E'散步\n小船靠岸_100%(v1),**');
insert into public.memos(user_id,content,deleted_at) values(pg_temp.uid(1),'回收样本',now());
select ok(not has_function_privilege('anon','public.search_personal_content(text)','EXECUTE'),'不向匿名用户开放');
select ok(not (select prosecdef from pg_proc where oid='public.search_personal_content(text)'::regprocedure),'沿用调用者权限');
select ok(not has_function_privilege('anon','public.palette_document_text(jsonb)','EXECUTE'),'正文提取也限登录后调用');
set local role authenticated;
set local request.jwt.claim.sub = '99000000-0000-4000-8000-000000000001';
select is((select count(*) from search_personal_content('  ')),0::bigint,'空白不查询');
select is((select count(*) from search_personal_content(null)),0::bigint,'空查询');
select is((select item->>'id' from search_personal_content('夏天的故事')),pg_temp.uid(3)::text,'不同格式的相邻字可连搜');
select is((select item->>'id' from search_personal_content('最后一段')),pg_temp.uid(4)::text,'10 万字之后也可查');
select is((select count(*) from search_personal_content('同一个标题')),2::bigint,'同名记录独立返回');
select is((select count(*) from search_personal_content('回收样本')),0::bigint,'垃圾箱不返回');
select is((select count(*) from search_personal_content('只属于另一人')),0::bigint,'仅返回自己的记录');
select is((select kind from search_personal_content(' 红色灯塔 ')),'reading','可搜摘要');
select is((select kind from search_personal_content('晒好的海盐')),'task','可搜描述');
select is((select kind from search_personal_content('日落前的反思')),'lesson','可搜复盘');
select is((select kind from search_personal_content('黄昏时分')),'lesson','可搜复盘正文');
select is((select count(*) from search_personal_content('夏天的 故事')),0::bigint,'不能匹配旧索引插入的多余空格');
select is((select kind from search_personal_content('漫游笔记')),'tag','可搜标签');
select is((select kind from search_personal_content('小船靠岸')),'memo','可搜第二行');
select is((select count(*) from search_personal_content('_100%(V1),**')),1::bigint,'标点按字面匹配');
select is((select count(*) from search_personal_content('**')),1::bigint,'星号不匹配所有记录');
select is((select count(*) from search_personal_content('系列摘录')),8::bigint,'一类仅返回 8 条');
select is((select max(total) from search_personal_content('系列摘录')),10::bigint,'总数不截断');
set local request.jwt.claim.sub = '99000000-0000-4000-8000-000000000002';
select is((select count(*) from search_personal_content('最后一段')),0::bigint,'换号不串结果');
select * from finish();
rollback;
