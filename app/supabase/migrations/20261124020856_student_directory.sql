-- Only the existing verified operator can manage CSCA accounts. The API role
-- keeps its normal student RLS grants and the web server needs no secret key.
update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb) || '{"csca_student_admin":true}'::jsonb
where lower(email)='info@applyforchina.com' and email_confirmed_at is not null and deleted_at is null;

create function private.require_student_admin() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not exists (
    select 1 from auth.users u join auth.sessions s on s.user_id = u.id
    where u.id = auth.uid() and u.raw_app_meta_data @> '{"csca_student_admin":true}'::jsonb
      and lower(u.email) = 'info@applyforchina.com' and u.email_confirmed_at is not null
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and (u.raw_app_meta_data->>'account_access') is distinct from 'revoked'
      and s.id::text = current_setting('request.jwt.claims',true)::jsonb->>'session_id'
      and (s.not_after is null or s.not_after > now())
  ) then raise insufficient_privilege using message = 'Administrator access required.'; end if;
end $$;

create view private.student_directory as
select u.id, u.email, coalesce(nullif(p.display_name,''),nullif(u.raw_user_meta_data->>'full_name',''),'') as name,
  u.created_at as joined, u.last_sign_in_at as last_login,
  case when u.banned_until > now() or u.raw_app_meta_data->>'account_access' = 'revoked' then 'revoked'
       when u.email_confirmed_at is null then 'pending' else 'active' end as status,
  p.target_university as university, p.application_type as application, p.registered_subjects as subjects
from auth.users u left join public.profiles p on p.id = u.id
where u.deleted_at is null and u.id <> auth.uid();

create function private.student_list(p_search text, p_page int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.require_student_admin();
  with matches as materialized (
    select id,email,name,joined,last_login,status from private.student_directory d
    where strpos(lower(concat_ws(' ',d.name,d.email)),lower(left(coalesce(p_search,''),200))) > 0
  ), page_rows as (
    select * from matches order by joined desc,id limit 25 offset greatest(p_page,0)::bigint * 25
  )
  select jsonb_build_object('total',(select count(*) from matches),
    'students',coalesce(jsonb_agg(to_jsonb(r) order by r.joined desc,r.id),'[]')) into result from page_rows r;
  return result;
end $$;

create function private.student_record(p_student uuid, p_page int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare student jsonb; history jsonb;
begin
  perform private.require_student_admin();
  select to_jsonb(d) into student from private.student_directory d where id = p_student;
  if student is null then raise sqlstate 'PT404' using message = 'Student account not found.'; end if;
  with page_rows as (
    select s.id, s.started_at, coalesce(e.title,s.mode) as title,
      case when s.status='in_progress' and s.deadline_at <= now() then 'expired' else s.status end as status,
      s.summary->'score' as score
    from public.quiz_sessions s left join public.paper_variants v on v.id=s.variant_id
    left join public.exam_papers e on e.id=v.paper_id
    where s.user_id=p_student order by s.started_at desc,s.id limit 25 offset greatest(p_page,0)::bigint * 25
  )
  select coalesce(jsonb_agg(to_jsonb(r) order by r.started_at desc,r.id),'[]') into history from page_rows r;
  return jsonb_build_object('student',student,'attempts',history,
    'total',(select count(*) from public.quiz_sessions where user_id=p_student));
end $$;

create function private.remove_student(p_student uuid,p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_student_admin();
  if p_student = auth.uid() then raise insufficient_privilege using message='The administrator account is protected.'; end if;
  -- The FK cascade removes login sessions, the profile and its practice rows in one transaction.
  delete from auth.users where id=p_student and deleted_at is null and lower(email)=lower(trim(p_email));
  if not found then raise sqlstate 'PT409' using message='Account details changed. Refresh the directory.'; end if;
  return true;
end $$;

-- Pre-resolved invoker wrappers expose only these operations. The private
-- schema and its tables remain inaccessible to API roles.
create function public.admin_student_list(p_search text,p_page int) returns jsonb
language sql stable security invoker set search_path='' return private.student_list(p_search,p_page);
create function public.admin_student_record(p_student uuid,p_page int) returns jsonb
language sql stable security invoker set search_path='' return private.student_record(p_student,p_page);
create function public.admin_remove_student(p_student uuid,p_email text) returns boolean
language sql security invoker set search_path='' return private.remove_student(p_student,p_email);

revoke all on private.student_directory from public,anon,authenticated;
revoke all on function private.require_student_admin() from public,anon,authenticated;
revoke all on function private.student_list(text,int),private.student_record(uuid,int),private.remove_student(uuid,text),
  public.admin_student_list(text,int),public.admin_student_record(uuid,int),public.admin_remove_student(uuid,text) from public,anon,authenticated;
grant execute on function private.student_list(text,int),private.student_record(uuid,int),private.remove_student(uuid,text),
  public.admin_student_list(text,int),public.admin_student_record(uuid,int),public.admin_remove_student(uuid,text) to authenticated;
