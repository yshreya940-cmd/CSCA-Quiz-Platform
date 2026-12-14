create function private.confirm_student(p_student uuid, p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  target auth.users%rowtype;
begin
  perform private.require_student_admin();
  select * into target from auth.users where id = p_student and deleted_at is null for update;
  if not found then
    raise sqlstate 'PT404' using message = 'Student account not found.';
  end if;
  if target.id = auth.uid() or lower(target.email) = 'info@applyforchina.com'
     or target.raw_app_meta_data @> '{"csca_student_admin":true}'::jsonb then
    raise insufficient_privilege using message = 'The administrator account is protected.';
  end if;
  if nullif(trim(p_email),'') is null or target.email is null
     or lower(target.email) <> lower(trim(p_email)) then
    raise sqlstate 'PT409' using message = 'Account details changed. Refresh the directory.';
  end if;
  if target.banned_until > now() or target.raw_app_meta_data->>'account_access' = 'revoked' then
    raise sqlstate 'PT409' using message = 'A revoked account cannot be confirmed.';
  end if;
  if target.email_confirmed_at is null then
    update auth.users set email_confirmed_at = now(), confirmation_token = '', updated_at = now()
    where id = target.id;
  end if;
  return true;
end $$;

create function public.admin_confirm_student(p_student uuid, p_email text) returns boolean
language sql security invoker set search_path = '' return private.confirm_student(p_student,p_email);

revoke all on function private.confirm_student(uuid,text), public.admin_confirm_student(uuid,text) from public,anon,authenticated;
grant execute on function private.confirm_student(uuid,text), public.admin_confirm_student(uuid,text) to authenticated;
