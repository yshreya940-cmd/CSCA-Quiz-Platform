-- A daily practice is always 15 minutes when timed, including exact-variant
-- subsets. Existing attempt deadlines and full-paper durations stay unchanged.
create or replace function public.create_practice_attempt(p_variant_id text default null,p_question_ids text[] default null,p_mode text default 'paper',p_timed boolean default true,p_request_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid; sqid uuid; q record; v record; ids text[]; qid text; pos integer:=0; seconds integer; snapshot jsonb;
begin
  if uid is null then raise sqlstate 'PT401' using message='Sign in is required.'; end if;
  if p_request_id is not null then
    select id into sid from public.quiz_sessions where user_id=uid and client_request_id=p_request_id;
    if sid is not null then return private.attempt_json(sid); end if;
  end if;
  if p_mode not in ('paper','topic','daily','mistake','practice') then raise sqlstate 'PT400' using message='Invalid practice mode.'; end if;
  if p_variant_id is not null then
    select pv.*,ep.duration_minutes into v from public.paper_variants pv join public.exam_papers ep on ep.id=pv.paper_id where pv.id=p_variant_id and pv.published and ep.published;
    if not found then raise sqlstate 'PT404' using message='Source paper variant not found.'; end if;
    if p_question_ids is not null and p_mode='paper' then raise sqlstate 'PT400' using message='A paper attempt must use the complete available source paper.'; end if;
    if p_question_ids is null then select array_agg(id order by position) into ids from public.questions where variant_id=p_variant_id and published; else ids:=p_question_ids; end if;
    seconds:=case when p_mode='daily' then 900 else v.duration_minutes*60 end;
  else
    if p_mode='paper' then raise sqlstate 'PT400' using message='Select an exact source paper variant.'; end if;
    ids:=p_question_ids;
    seconds:=case when p_mode='daily' then 900 else 3600 end;
  end if;
  if ids is null or cardinality(ids)<1 or cardinality(ids)>100 or cardinality(ids)<>(select count(distinct x) from unnest(ids) x) then raise sqlstate 'PT400' using message='Select between 1 and 100 distinct source questions.'; end if;
  if (select count(*) from public.quiz_sessions where user_id=uid and started_at>now()-interval '1 hour')>=100 then raise sqlstate 'PT400' using message='Too many attempts. Please continue an existing attempt.'; end if;
  insert into public.profiles(id) values(uid) on conflict(id) do nothing;
  insert into public.quiz_sessions(user_id,variant_id,mode,deadline_at,client_request_id) values(uid,p_variant_id,p_mode,case when p_timed then now()+make_interval(secs=>seconds) else null end,p_request_id)
    on conflict(user_id,client_request_id) do nothing returning id into sid;
  if sid is null then
    select id into sid from public.quiz_sessions where user_id=uid and client_request_id=p_request_id;
    return private.attempt_json(sid);
  end if;
  foreach qid in array ids loop
    select * into q from public.questions where id=qid and published and (p_variant_id is null or variant_id=p_variant_id);
    if not found then raise sqlstate 'PT400' using message='A question does not belong to the selected source variant.'; end if;
    snapshot:=q.content || jsonb_build_object('id',q.id,'options',(select jsonb_agg(o.content order by o.position) from public.question_options o where o.question_id=q.id));
    if snapshot->'options' is null or jsonb_array_length(snapshot->'options')<2 then raise sqlstate 'PT400' using message='Source question options are unavailable.'; end if;
    insert into public.session_questions(session_id,question_id,position,variant_id,source_number,printed_number,subject,module,content_snapshot) values(sid,q.id,pos,q.variant_id,q.source_number,q.printed_number,q.subject,q.module,snapshot) returning id into sqid;
    insert into public.question_responses(session_question_id) values(sqid);
    insert into private.session_keys(session_question_id,answer,source,notes) select sqid,k.answer,k.source,k.notes from private.answer_keys k where k.question_id=q.id and k.verified and k.content_hash=q.content_hash;
    pos:=pos+1;
  end loop;
  return private.attempt_json(sid);
end $$;

-- Reference-only copies must never be offered as interactive source variants.
update public.paper_variants v set published=false
where not exists(select 1 from public.questions q where q.variant_id=v.id and q.published);

-- Index the referencing side of source/history foreign keys.
create index if not exists paper_variants_paper on public.paper_variants(paper_id);
create index if not exists quiz_sessions_variant on public.quiz_sessions(variant_id);
create index if not exists mistake_records_question on public.mistake_records(question_id);
create index if not exists mistake_records_latest_question on public.mistake_records(latest_session_question_id);
create index if not exists answer_keys_option on private.answer_keys(question_id,answer);

-- Supabase's optional event-trigger helper runs as its owner; API roles do not
-- need to invoke it directly. It may not exist in local/test installations.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public,anon,authenticated;
  end if;
end $$;
