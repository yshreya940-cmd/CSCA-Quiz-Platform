-- Run once in the Supabase SQL editor. Seed source content after this migration.
-- Answer keys and key snapshots live in an unexposed schema. Application users
-- can read their rows; only the validated RPCs can mutate attempts and grading.
begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  target_university text,
  application_type text check (application_type in ('CGS','Self-Funded','University-Direct')),
  registered_subjects text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.exam_papers (
  id text primary key, title text not null, subject text not null,
  session text not null, exam_date date, track text,
  duration_minutes integer not null check (duration_minutes between 1 and 240),
  metadata jsonb not null, published boolean not null default true
);
create table public.paper_variants (
  id text primary key, paper_id text not null references public.exam_papers(id),
  language text not null, label text not null, document jsonb not null,
  published boolean not null default true
);
create table public.questions (
  id text primary key, variant_id text not null references public.paper_variants(id),
  source_number integer not null check (source_number > 0), printed_number text not null,
  position integer not null check (position > 0), subject text not null, module text,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  content_hash text not null, published boolean not null default true,
  unique (variant_id, position)
);
create table public.question_options (
  question_id text not null references public.questions(id) on delete cascade,
  label text not null check (label ~ '^[A-J]$'), position integer not null,
  content jsonb not null,
  primary key(question_id,label), unique(question_id,position)
);
create table private.answer_keys (
  question_id text primary key, answer text not null, source text not null,
  notes text, content_hash text not null, verified boolean not null default true,
  foreign key(question_id,answer) references public.question_options(question_id,label) on delete cascade
);
create table public.quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  variant_id text references public.paper_variants(id),
  mode text not null check (mode in ('paper','topic','daily','mistake','practice')),
  status text not null default 'in_progress' check (status in ('in_progress','submitted','expired')),
  started_at timestamptz not null default now(), deadline_at timestamptz,
  completed_at timestamptz, version integer not null default 1,
  client_request_id uuid,
  current_position integer not null default 0 check (current_position >= 0),
  summary jsonb,
  check ((status = 'in_progress' and completed_at is null) or (status <> 'in_progress' and completed_at is not null)),
  unique(user_id,client_request_id)
);
create index quiz_sessions_user_started on public.quiz_sessions(user_id,started_at desc);
create table public.session_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.quiz_sessions(id) on delete cascade,
  question_id text not null references public.questions(id),
  position integer not null check (position >= 0),
  variant_id text not null, source_number integer not null, printed_number text not null,
  subject text not null, module text,
  content_snapshot jsonb not null,
  unique(session_id,position)
);
create index session_questions_session on public.session_questions(session_id);
create index session_questions_question on public.session_questions(question_id);
create table private.session_keys (
  session_question_id uuid primary key references public.session_questions(id) on delete cascade,
  answer text not null, source text not null, notes text
);
create table public.question_responses (
  session_question_id uuid primary key references public.session_questions(id) on delete cascade,
  selected_option text check (selected_option ~ '^[A-J]$'),
  flagged boolean not null default false,
  saved_at timestamptz not null default now(),
  grade text check (grade in ('correct','incorrect','unanswered','ungraded'))
);
create table public.mistake_records (
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null references public.questions(id),
  first_failed_at timestamptz not null default now(), last_failed_at timestamptz not null default now(),
  incorrect_attempts integer not null default 1, consecutive_correct integer not null default 0,
  resolved boolean not null default false,
  latest_session_question_id uuid references public.session_questions(id) on delete set null,
  primary key(user_id,question_id)
);

alter table public.profiles enable row level security;
alter table public.exam_papers enable row level security;
alter table public.paper_variants enable row level security;
alter table public.questions enable row level security;
alter table public.question_options enable row level security;
alter table public.quiz_sessions enable row level security;
alter table public.session_questions enable row level security;
alter table public.question_responses enable row level security;
alter table public.mistake_records enable row level security;
alter table private.answer_keys enable row level security;
alter table private.session_keys enable row level security;
create policy own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy published_papers on public.exam_papers for select using (published);
create policy published_variants on public.paper_variants for select using (published);
create policy published_questions on public.questions for select using (published);
create policy published_options on public.question_options for select using (exists(select 1 from public.questions q where q.id = question_id and q.published));
create policy own_sessions on public.quiz_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy own_session_questions on public.session_questions for select to authenticated using (exists(select 1 from public.quiz_sessions s where s.id = session_id and s.user_id = (select auth.uid())));
create policy own_responses on public.question_responses for select to authenticated using (exists(select 1 from public.session_questions sq join public.quiz_sessions s on s.id=sq.session_id where sq.id=session_question_id and s.user_id=(select auth.uid())));
create policy own_mistakes on public.mistake_records for select to authenticated using (user_id = (select auth.uid()));
revoke all on all tables in schema public from anon, authenticated;
grant select on public.exam_papers,public.paper_variants,public.questions,public.question_options to anon,authenticated;
grant select on public.profiles,public.quiz_sessions,public.session_questions,public.question_responses,public.mistake_records to authenticated;
revoke all on all tables in schema private from public,anon,authenticated;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,display_name) values(new.id,left(coalesce(new.raw_user_meta_data->>'display_name',''),120)) on conflict(id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public,anon,authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
insert into public.profiles(id) select id from auth.users on conflict(id) do nothing;

create function private.attempt_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',s.id,'mode',s.mode,'variantId',s.variant_id,'status',s.status,
    'startedAt',floor(extract(epoch from s.started_at)*1000),'deadline',case when s.deadline_at is null then null else floor(extract(epoch from s.deadline_at)*1000) end,
    'completedAt',case when s.completed_at is null then null else floor(extract(epoch from s.completed_at)*1000) end,
    'version',s.version,'currentPosition',s.current_position,'summary',s.summary,
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',sq.id,'questionId',sq.question_id,'position',sq.position,'variantId',sq.variant_id,'number',sq.source_number,'printedNumber',sq.printed_number,'subject',sq.subject,'module',sq.module,'question',sq.content_snapshot) order by sq.position) from public.session_questions sq where sq.session_id=s.id),'[]'::jsonb),
    'answers',coalesce((select jsonb_object_agg(sq.question_id,r.selected_option) from public.session_questions sq join public.question_responses r on r.session_question_id=sq.id where sq.session_id=s.id and r.selected_option is not null),'{}'::jsonb),
    'flags',coalesce((select jsonb_object_agg(sq.question_id,r.flagged) from public.session_questions sq join public.question_responses r on r.session_question_id=sq.id where sq.session_id=s.id),'{}'::jsonb),
    'results',case when s.status='in_progress' then null else coalesce((select jsonb_object_agg(sq.question_id,jsonb_strip_nulls(jsonb_build_object('status',r.grade,'correctAnswer',k.answer,'source',k.source,'notes',k.notes))) from public.session_questions sq join public.question_responses r on r.session_question_id=sq.id left join private.session_keys k on k.session_question_id=sq.id where sq.session_id=s.id),'{}'::jsonb) end)
  from public.quiz_sessions s where s.id=p_id and s.user_id=auth.uid();
$$;

create function private.finish_attempt(p_id uuid,p_expired boolean default false) returns void language plpgsql security definer set search_path='' as $$
declare s public.quiz_sessions; item record; total integer; verified integer; correct integer; incorrect integer; unanswered integer; ungraded integer; answered integer;
begin
  select * into s from public.quiz_sessions where id=p_id and user_id=auth.uid() for update;
  if s.id is null then raise sqlstate 'PT404' using message='Attempt not found.'; end if;
  if s.status <> 'in_progress' then return; end if;
  update public.question_responses r set grade=case when k.answer is null then 'ungraded' when r.selected_option is null then 'unanswered' when r.selected_option=k.answer then 'correct' else 'incorrect' end
    from public.session_questions sq left join private.session_keys k on k.session_question_id=sq.id where r.session_question_id=sq.id and sq.session_id=s.id;
  select count(*),count(*) filter(where k.answer is not null),count(*) filter(where r.grade='correct'),count(*) filter(where r.grade='incorrect'),count(*) filter(where r.grade='unanswered'),count(*) filter(where r.grade='ungraded'),count(*) filter(where r.selected_option is not null)
    into total,verified,correct,incorrect,unanswered,ungraded,answered
    from public.session_questions sq join public.question_responses r on r.session_question_id=sq.id left join private.session_keys k on k.session_question_id=sq.id where sq.session_id=s.id;
  update public.quiz_sessions set status=case when p_expired then 'expired' else 'submitted' end,
    completed_at=case when p_expired then deadline_at else now() end, version=version+1,
    summary=jsonb_build_object('total',total,'answered',answered,'verified',verified,'correct',correct,'incorrect',incorrect,'unanswered',unanswered,'ungraded',ungraded,'score',case when verified=0 then null else round(correct*100.0/verified,2) end)
    where id=s.id;
  for item in select sq.id,sq.question_id,r.grade from public.session_questions sq join public.question_responses r on r.session_question_id=sq.id where sq.session_id=s.id order by sq.position loop
    if item.grade='incorrect' then
      insert into public.mistake_records(user_id,question_id,latest_session_question_id) values(s.user_id,item.question_id,item.id)
      on conflict(user_id,question_id) do update set last_failed_at=now(),incorrect_attempts=public.mistake_records.incorrect_attempts+1,consecutive_correct=0,resolved=false,latest_session_question_id=excluded.latest_session_question_id;
    elsif item.grade='correct' then
      update public.mistake_records set consecutive_correct=consecutive_correct+1,resolved=(consecutive_correct+1>=2) where user_id=s.user_id and question_id=item.question_id;
    end if;
  end loop;
end $$;

create function private.expire_attempts() returns void language plpgsql security definer set search_path='' as $$
declare item record;
begin
  if auth.uid() is null then raise sqlstate 'PT401' using message='Sign in is required.'; end if;
  for item in select id from public.quiz_sessions where user_id=auth.uid() and status='in_progress' and deadline_at<=now() loop
    perform private.finish_attempt(item.id,true);
  end loop;
end $$;

create function public.create_practice_attempt(p_variant_id text default null,p_question_ids text[] default null,p_mode text default 'paper',p_timed boolean default true,p_request_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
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
    seconds:=v.duration_minutes*60;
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

create function public.save_practice_attempt(p_id uuid,p_answers jsonb default '{}'::jsonb,p_flags jsonb default '{}'::jsonb,p_current_position integer default null,p_expected_version integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.quiz_sessions; item record; sq public.session_questions; choice text; changed boolean;
begin
  if auth.uid() is null then raise sqlstate 'PT401' using message='Sign in is required.'; end if;
  select * into s from public.quiz_sessions where id=p_id and user_id=auth.uid() for update;
  if s.id is null then raise sqlstate 'PT404' using message='Attempt not found.'; end if;
  if s.status<>'in_progress' then return private.attempt_json(s.id); end if;
  if s.deadline_at<=now() then perform private.finish_attempt(s.id,true); return private.attempt_json(s.id); end if;
  if p_expected_version is null or p_expected_version<>s.version then raise sqlstate 'PT409' using message='This attempt changed in another tab. Reload it before saving.'; end if;
  if jsonb_typeof(p_answers)<>'object' or jsonb_typeof(p_flags)<>'object' then raise sqlstate 'PT400' using message='Answers and flags must be question-ID maps.'; end if;
  for item in select * from jsonb_each(p_answers) loop
    select * into sq from public.session_questions where session_id=s.id and question_id=item.key;
    if sq.id is null then raise sqlstate 'PT400' using message='Answer question is not in this attempt.'; end if;
    choice:=case when item.value='null'::jsonb then null else item.value #>> '{}' end;
    if choice is not null and (jsonb_typeof(item.value)<>'string' or not exists(select 1 from jsonb_array_elements(sq.content_snapshot->'options') o where o->>'letter'=choice)) then raise sqlstate 'PT400' using message='Selected choice is not an option of this exact source question.'; end if;
    update public.question_responses set selected_option=choice,saved_at=now() where session_question_id=sq.id;
  end loop;
  for item in select * from jsonb_each(p_flags) loop
    select * into sq from public.session_questions where session_id=s.id and question_id=item.key;
    if sq.id is null or jsonb_typeof(item.value)<>'boolean' then raise sqlstate 'PT400' using message='Invalid question flag.'; end if;
    update public.question_responses set flagged=(item.value #>> '{}')::boolean,saved_at=now() where session_question_id=sq.id;
  end loop;
  if p_current_position is not null and (p_current_position<0 or p_current_position>=(select count(*) from public.session_questions where session_id=s.id)) then raise sqlstate 'PT400' using message='Invalid attempt position.'; end if;
  update public.quiz_sessions set version=version+1,current_position=coalesce(p_current_position,current_position) where id=s.id;
  return private.attempt_json(s.id);
end $$;

create function public.submit_practice_attempt(p_id uuid,p_expected_version integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.quiz_sessions;
begin
  if auth.uid() is null then raise sqlstate 'PT401' using message='Sign in is required.'; end if;
  select * into s from public.quiz_sessions where id=p_id and user_id=auth.uid() for update;
  if s.id is null then raise sqlstate 'PT404' using message='Attempt not found.'; end if;
  if s.status<>'in_progress' then return private.attempt_json(s.id); end if;
  if s.deadline_at<=now() then perform private.finish_attempt(s.id,true); return private.attempt_json(s.id); end if;
  if p_expected_version is not null and p_expected_version<>s.version then raise sqlstate 'PT409' using message='Save your latest answers before submitting.'; end if;
  perform private.finish_attempt(s.id,false);
  return private.attempt_json(s.id);
end $$;

create function public.list_practice_attempts() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform private.expire_attempts();
  select coalesce(jsonb_agg(private.attempt_json(s.id) order by s.started_at desc),'[]'::jsonb) into result from (select * from public.quiz_sessions where user_id=auth.uid() order by started_at desc limit 100) s;
  return result;
end $$;

create function public.get_practice_attempt(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform private.expire_attempts();
  result:=private.attempt_json(p_id);
  if result is null then raise sqlstate 'PT404' using message='Attempt not found.'; end if;
  return result;
end $$;

create function public.get_practice_progress() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform private.expire_attempts();
  with responses as (
    select sq.*,r.selected_option,r.grade,s.completed_at from public.session_questions sq join public.question_responses r on r.session_question_id=sq.id join public.quiz_sessions s on s.id=sq.session_id where s.user_id=auth.uid() and s.status<>'in_progress'
  ), by_subject as (
    select subject,count(*) as presented,count(selected_option) as answered,count(*) filter(where grade<>'ungraded') as graded,count(*) filter(where grade='correct') as correct,count(*) filter(where grade='incorrect') as incorrect,count(distinct session_id) as tests_taken from responses group by subject
  ), by_module as (
    select subject,module,count(*) as presented,count(*) filter(where grade<>'ungraded') as graded,count(*) filter(where grade='correct') as correct from responses where module is not null group by subject,module
  )
  select jsonb_build_object(
    'totalSessions',(select count(*) from public.quiz_sessions where user_id=auth.uid() and status<>'in_progress'),
    'totalQuestionsAttempted',(select count(selected_option) from responses),
    'totalCorrect',(select count(*) from responses where grade='correct'),
    'totalGraded',(select count(*) from responses where grade<>'ungraded'),
    'subjectStats',coalesce((select jsonb_agg(to_jsonb(b)) from by_subject b),'[]'::jsonb),
    'moduleMastery',coalesce((select jsonb_agg(to_jsonb(m)) from by_module m),'[]'::jsonb),
    'activeDates',coalesce((select jsonb_agg(d.day order by d.day desc) from (select distinct (completed_at at time zone 'UTC')::date as day from responses) d),'[]'::jsonb),
    'mistakes',coalesce((select jsonb_agg(jsonb_build_object('questionId',m.question_id,'question',q.content,'subject',q.subject,'variantId',q.variant_id,'selectedOption',r.selected_option,'firstFailedAt',m.first_failed_at,'lastFailedAt',m.last_failed_at,'incorrectAttempts',m.incorrect_attempts,'consecutiveCorrect',m.consecutive_correct,'resolved',m.resolved) order by m.last_failed_at desc) from public.mistake_records m join public.questions q on q.id=m.question_id left join public.question_responses r on r.session_question_id=m.latest_session_question_id where m.user_id=auth.uid()),'[]'::jsonb),
    'profile',(select jsonb_build_object('id',id,'displayName',display_name,'targetUniversity',target_university,'applicationType',application_type,'registeredSubjects',registered_subjects) from public.profiles where id=auth.uid())
  ) into result;
  return result;
end $$;

create function public.update_practice_profile(p_display_name text default null,p_target_university text default null,p_application_type text default null,p_registered_subjects text[] default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise sqlstate 'PT401' using message='Sign in is required.'; end if;
  if length(p_display_name)>120 or length(p_target_university)>200 or (p_application_type is not null and p_application_type not in ('CGS','Self-Funded','University-Direct')) or (p_registered_subjects is not null and not p_registered_subjects <@ array['Mathematics','Physics','Chemistry','Professional Chinese']) then raise sqlstate 'PT400' using message='Invalid profile fields.'; end if;
  update public.profiles set display_name=coalesce(p_display_name,display_name),target_university=coalesce(p_target_university,target_university),application_type=coalesce(p_application_type,application_type),registered_subjects=coalesce(p_registered_subjects,registered_subjects),updated_at=now() where id=auth.uid();
  return jsonb_build_object('updated',true);
end $$;

create function public.resolve_practice_mistake(p_question_id text,p_resolved boolean) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise sqlstate 'PT401' using message='Sign in is required.'; end if;
  update public.mistake_records set resolved=p_resolved where user_id=auth.uid() and question_id=p_question_id;
  if not found then raise sqlstate 'PT404' using message='Mistake record not found.'; end if;
  return jsonb_build_object('updated',true);
end $$;

-- A service-role-only import RPC lets the seed tool upload source metadata and
-- keys atomically in small batches. No secret key is used by the web runtime.
create function public.seed_source_content(p_papers jsonb default '[]',p_variants jsonb default '[]',p_questions jsonb default '[]') returns jsonb language plpgsql security definer set search_path='' as $$
declare row jsonb; opt jsonb;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise sqlstate '42501' using message='Service role required.'; end if;
  for row in select * from jsonb_array_elements(p_papers) loop
    insert into public.exam_papers(id,title,subject,session,exam_date,track,duration_minutes,metadata,published) values(row->>'id',row->>'title',row->>'subject',row->>'session',nullif(row->>'date','')::date,row->>'track',(row->>'durationMinutes')::integer,row,coalesce((row->>'published')::boolean,true))
    on conflict(id) do update set title=excluded.title,subject=excluded.subject,session=excluded.session,exam_date=excluded.exam_date,track=excluded.track,duration_minutes=excluded.duration_minutes,metadata=excluded.metadata,published=excluded.published;
  end loop;
  for row in select * from jsonb_array_elements(p_variants) loop
    insert into public.paper_variants(id,paper_id,language,label,document,published) values(row->>'id',row->>'paperId',row->>'language',row->>'label',row,coalesce((row->>'published')::boolean,true))
    on conflict(id) do update set language=excluded.language,label=excluded.label,document=excluded.document,published=excluded.published;
  end loop;
  for row in select * from jsonb_array_elements(p_questions) loop
    if exists(select 1 from public.questions q join public.session_questions sq on sq.question_id=q.id where q.id=row->>'id' and q.content_hash<>row->>'contentHash') then
      raise sqlstate 'PT400' using message='Cannot change source content already used in an attempt. Publish a new question revision ID.';
    end if;
    insert into public.questions(id,variant_id,source_number,printed_number,position,subject,module,content,content_hash,published) values(row->>'id',row->>'variantId',(row->>'number')::integer,coalesce(row->'content'->>'printedNumber',row->>'number'),(row->>'position')::integer,row->>'subject',null,row->'content',row->>'contentHash',true)
    on conflict(id) do update set content=excluded.content,content_hash=excluded.content_hash,printed_number=excluded.printed_number,published=true;
    delete from private.answer_keys where question_id=row->>'id';
    delete from public.question_options where question_id=row->>'id';
    for opt in select * from jsonb_array_elements(row->'content'->'options') loop
      insert into public.question_options(question_id,label,position,content) values(row->>'id',opt->>'letter',(select count(*) from public.question_options where question_id=row->>'id'),opt);
    end loop;
    if row->'key' is not null and row->'key'<>'null'::jsonb then
      insert into private.answer_keys(question_id,answer,source,notes,content_hash) values(row->>'id',row->'key'->>'answer',row->'key'->>'source',row->'key'->>'notes',row->>'contentHash');
    end if;
  end loop;
  return jsonb_build_object('papers',jsonb_array_length(p_papers),'variants',jsonb_array_length(p_variants),'questions',jsonb_array_length(p_questions));
end $$;

revoke all on all functions in schema private from public,anon,authenticated;
revoke all on function public.create_practice_attempt(text,text[],text,boolean,uuid),public.save_practice_attempt(uuid,jsonb,jsonb,integer,integer),public.submit_practice_attempt(uuid,integer),public.list_practice_attempts(),public.get_practice_attempt(uuid),public.get_practice_progress(),public.update_practice_profile(text,text,text,text[]),public.resolve_practice_mistake(text,boolean),public.seed_source_content(jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.create_practice_attempt(text,text[],text,boolean,uuid),public.save_practice_attempt(uuid,jsonb,jsonb,integer,integer),public.submit_practice_attempt(uuid,integer),public.list_practice_attempts(),public.get_practice_attempt(uuid),public.get_practice_progress(),public.update_practice_profile(text,text,text,text[]),public.resolve_practice_mistake(text,boolean) to authenticated;
grant execute on function public.seed_source_content(jsonb,jsonb,jsonb) to service_role;
commit;
