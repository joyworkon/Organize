begin;
select plan(8);

insert into auth.users(id, email) values
  ('10400000-0000-4000-8000-000000000001', 'shared-role-owner@test.local'),
  ('10400000-0000-4000-8000-000000000002', 'shared-role-member@test.local'),
  ('10400000-0000-4000-8000-000000000003', 'shared-role-other@test.local');
insert into public.workspaces(id, name, kind, owner_id) values
  ('10400000-0000-4000-8000-000000000010', '角色验证', 'team', '10400000-0000-4000-8000-000000000001');
insert into public.workspace_members(workspace_id, user_id, role) values
  ('10400000-0000-4000-8000-000000000010', '10400000-0000-4000-8000-000000000001', 'owner'),
  ('10400000-0000-4000-8000-000000000010', '10400000-0000-4000-8000-000000000002', 'member');

insert into public.notes(id, user_id, title, deleted_at)
select ('10400000-0000-4000-8000-0000000000' || n)::uuid,
       '10400000-0000-4000-8000-000000000001'::uuid, '笔记' || n, case when n = 23 then now() end
from generate_series(20, 23) n;
insert into public.resource_acl(workspace_id, resource_type, resource_id, access_role, created_by)
select '10400000-0000-4000-8000-000000000010'::uuid, 'note', id,
       case when title = '笔记20' then 'editor' else 'viewer' end, user_id
from public.notes where user_id = '10400000-0000-4000-8000-000000000001' and title <> '笔记22';

select ok(not has_function_privilege('anon', 'public.shared_note_roles(uuid[])', 'execute'), '匿名不能调用');
select ok(has_function_privilege('authenticated', 'public.shared_note_roles(uuid[])', 'execute'), '登录用户可调用');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10400000-0000-4000-8000-000000000002', true);
select results_eq(
  $$select note_id, access_role from public.shared_note_roles(array[
    '10400000-0000-4000-8000-000000000020','10400000-0000-4000-8000-000000000021',
    '10400000-0000-4000-8000-000000000022','10400000-0000-4000-8000-000000000023',
    '10400000-0000-4000-8000-000000000020']::uuid[]) order by note_id$$,
  $$values ('10400000-0000-4000-8000-000000000020'::uuid, 'editor'::text),
           ('10400000-0000-4000-8000-000000000021'::uuid, 'viewer'::text)$$,
  '返回实际角色，排除未授权、已删除及重复行');
select is_empty($$select * from public.shared_note_roles('{}')$$, '空请求');
select is_empty($$select * from public.shared_note_roles(array_fill(null::uuid, array[100]) ||
  '10400000-0000-4000-8000-000000000020'::uuid)$$, '单批只处理前 100 个 ID');
select set_config('request.jwt.claim.sub', '10400000-0000-4000-8000-000000000003', true);
select is_empty($$select * from public.shared_note_roles('{10400000-0000-4000-8000-000000000020}')$$, '无关账号不能读取');
select set_config('request.jwt.claim.sub', '10400000-0000-4000-8000-000000000001', true);
select is_empty($$select * from public.shared_note_roles('{10400000-0000-4000-8000-000000000020}')$$, '属主的自有笔记不在共享列表');
reset role;
delete from public.workspace_members where workspace_id = '10400000-0000-4000-8000-000000000010'
  and user_id = '10400000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10400000-0000-4000-8000-000000000002', true);
select is_empty($$select * from public.shared_note_roles('{10400000-0000-4000-8000-000000000020}')$$, '成员移除后下一次请求立即不可见');
select * from finish();
rollback;
