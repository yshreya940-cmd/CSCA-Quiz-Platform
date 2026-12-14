import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('database enforces ownership, snapshot options, deadlines and idempotent grading', async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon,authenticated,service_role;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, banned_until timestamptz,
      confirmation_token text, updated_at timestamptz, deleted_at timestamptz, created_at timestamptz default now(), last_sign_in_at timestamptz,
      raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
    create table auth.sessions(id uuid primary key, user_id uuid references auth.users(id) on delete cascade, not_after timestamptz);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid$$;
    create function auth.role() returns text language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb->>'role'$$;
  `);
  const migrationDir = new URL('../supabase/migrations/', import.meta.url);
  for (const file of fs.readdirSync(migrationDir).filter(file => file.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(new URL(file, migrationDir), 'utf8'));
  }
  const alice = '00000000-0000-4000-8000-000000000001';
  const bob = '00000000-0000-4000-8000-000000000002';
  await db.query('insert into auth.users(id) values($1),($2)', [alice,bob]);
  const asUser = async (id: string | null, role = 'authenticated') => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: id, role })]);
    await db.exec(`set role ${role}`);
  };
  const rpc = async (name: string, args: any[] = []) => {
    const params = args.map((_, i) => `$${i+1}`).join(',');
    const r = await db.query<{ data: any }>(`select public.${name}(${params}) as data`, args);
    return r.rows[0].data;
  };
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role: 'service_role' })]);
  const paper = { id: 'p1', title: 'Original', subject: 'Physics', session: '2026-01', durationMinutes: 1 };
  const variants = [{ id: 'v1', paperId: 'p1', language: 'en', label: 'English' }, { id: 'v2', paperId: 'p1', language: 'zh', label: 'Chinese' }];
  const question = (id: string, variantId: string, number: number, letters: string[], answer?: string) => ({ id,variantId,number,position:number,subject:'Physics',contentHash:`hash-${id}`,content:{id,number,stemImages:[],options:letters.map(letter=>({letter,text:letter})),sourcePages:[1]},key:answer?{answer,source:'supplied-original#page=2'}:null });
  await rpc('seed_source_content', [JSON.stringify([paper]),JSON.stringify(variants),JSON.stringify([question('q1','v1',1,['A','B','C','D'],'B'),question('q2','v1',2,['A','B','C','D','E','F','G','H','I','J']),question('q3','v2',1,['A','B'],'A')])]);

  await asUser(alice);
  const requestId = '00000000-0000-4000-8000-000000000010';
  let attempt = await rpc('create_practice_attempt', ['v1',null,'paper',false,requestId]);
  assert.equal((await rpc('create_practice_attempt',['v1',null,'paper',false,requestId])).id,attempt.id);
  assert.equal(attempt.items.length,2);
  assert.equal(attempt.results,null);
  assert.equal(JSON.stringify(attempt).includes('supplied-original'),false);
  assert.equal(attempt.deadline,null);
  await assert.rejects(rpc('create_practice_attempt',['v1',['q3'],'practice',false]), /does not belong/);
  await assert.rejects(rpc('save_practice_attempt',[attempt.id,JSON.stringify({q1:'J'}),'{}',0,attempt.version]), /exact source question/);
  await assert.rejects(rpc('save_practice_attempt',[attempt.id,JSON.stringify({q3:'A'}),'{}',0,attempt.version]), /not in this attempt/);
  attempt = await rpc('save_practice_attempt',[attempt.id,JSON.stringify({q1:'A',q2:'J'}),JSON.stringify({q2:true}),1,attempt.version]);
  assert.equal(attempt.answers.q2,'J');
  assert.equal(attempt.flags.q2,true);
  await assert.rejects(rpc('save_practice_attempt',[attempt.id,'{}','{}',0,1]), /another tab/);
  await assert.rejects(db.query('update public.quiz_sessions set version=999 where id=$1',[attempt.id]), /permission denied/);
  await assert.rejects(db.query('select * from private.answer_keys'), /permission denied/);

  await asUser(bob);
  assert.equal((await db.query('select * from public.quiz_sessions')).rows.length,0);
  await assert.rejects(rpc('get_practice_attempt',[attempt.id]), /not found/);
  await assert.rejects(rpc('save_practice_attempt',[attempt.id,'{}','{}',0,attempt.version]), /not found/);
  await assert.rejects(rpc('submit_practice_attempt',[attempt.id,attempt.version]), /not found/);
  await asUser(alice);
  const finished = await rpc('submit_practice_attempt',[attempt.id,attempt.version]);
  assert.equal(finished.status,'submitted');
  assert.equal(finished.results.q1.status,'incorrect');
  assert.equal(finished.results.q2.status,'ungraded');
  assert.equal(finished.summary.verified,1);
  assert.equal(finished.summary.incorrect,1);
  assert.equal(finished.summary.ungraded,1);
  assert.equal(finished.summary.correct + finished.summary.incorrect + finished.summary.unanswered + finished.summary.ungraded,finished.summary.total);
  assert.deepEqual(await rpc('submit_practice_attempt',[attempt.id,attempt.version]),finished);
  assert.deepEqual(await rpc('save_practice_attempt',[attempt.id,JSON.stringify({q1:'B'}),'{}',0,finished.version]),finished);
  const progress = await rpc('get_practice_progress');
  assert.equal(progress.totalSessions,1);
  assert.equal(progress.totalQuestionsAttempted,2);
  assert.equal(progress.totalGraded,1);
  assert.equal(progress.mistakes.length,1);
  assert.equal(progress.mistakes[0].incorrectAttempts,1);

  // Re-seeding a corrected source/key cannot rewrite a saved attempt review.
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role:'service_role'})]);
  const revisedQuestion = question('q1','v1',1,['A','B','C','D'],'A');
  revisedQuestion.contentHash='changed-content';
  await assert.rejects(rpc('seed_source_content',['[]','[]',JSON.stringify([revisedQuestion])]),/new question revision ID/);
  await rpc('seed_source_content',['[]','[]',JSON.stringify([question('q1','v1',1,['A','B','C','D'],'A')])]);
  await asUser(alice);
  assert.equal((await rpc('get_practice_attempt',[attempt.id])).results.q1.correctAnswer,'B');

  let timed = await rpc('create_practice_attempt',['v1',null,'paper',true]);
  assert.ok(timed.deadline-timed.startedAt>=59_900 && timed.deadline-timed.startedAt<=60_100);
  const dailyWithVariant = await rpc('create_practice_attempt',['v1',['q1'],'daily',true]);
  assert.equal(dailyWithVariant.deadline-dailyWithVariant.startedAt,900_000);
  const dailyWithoutVariant = await rpc('create_practice_attempt',[null,['q1'],'daily',true]);
  assert.equal(dailyWithoutVariant.deadline-dailyWithoutVariant.startedAt,900_000);
  const untimedDaily = await rpc('create_practice_attempt',['v1',['q1'],'daily',false]);
  assert.equal(untimedDaily.deadline,null);
  timed = await rpc('save_practice_attempt',[timed.id,JSON.stringify({q1:'B'}),'{}',0,timed.version]);
  await db.exec('reset role');
  await db.query("update public.quiz_sessions set deadline_at=now()-interval '1 second' where id=$1",[timed.id]);
  await asUser(alice);
  const expired = await rpc('save_practice_attempt',[timed.id,JSON.stringify({q1:'A'}),'{}',0,timed.version]);
  assert.equal(expired.status,'expired');
  assert.equal(expired.answers.q1,'B');
  assert.equal(expired.results.q1.correctAnswer,'A');
  await asUser(null,'anon');
  await assert.rejects(rpc('list_practice_attempts'), /permission denied/);
  const owner = '041ec223-bb05-4edf-a870-4bd74a9b7f51';
  const session = '00000000-0000-4000-8000-000000000009';
  await assert.rejects(rpc('admin_student_list',['',0]), /permission denied/);
  await asUser(bob);
  for(const [name,args] of [['admin_student_list',['',0]],['admin_student_record',[alice,0]],['admin_confirm_student',[alice,'alice@example.com']],['admin_remove_student',[alice,'alice@example.com']]] as const) {
    await assert.rejects(rpc(name,[...args]), /Administrator access required/);
  }
  await db.exec('reset role');
  await db.query("insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values ($1,'info@applyforchina.com',now(),'{\"csca_student_admin\":true}')",[owner]);
  await db.query("update auth.users set email='alice@example.com' where id=$1",[alice]);
  await db.query("insert into auth.sessions(id,user_id) values($1,$2)",[session,owner]);
  await asUser(owner);
  await assert.rejects(rpc('admin_student_list',['',0]), /Administrator access required/);
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:owner,role:'authenticated',session_id:session})]);
  const directory=await rpc('admin_student_list',['',0]);
  assert.equal(directory.total,2);
  assert.equal((await rpc('admin_student_list',['ALICE',0])).students[0].email,'alice@example.com');
  const record=await rpc('admin_student_record',[alice,0]);
  assert.equal(record.student.id,alice);
  assert.ok(record.attempts.some((a:any)=>a.id===finished.id && a.score===0));
  await assert.rejects(rpc('admin_confirm_student',[owner,'info@applyforchina.com']), /protected/);
  await assert.rejects(rpc('admin_confirm_student',[alice,'wrong@example.com']), /details changed/);
  assert.equal(record.student.status,'pending');
  assert.equal(await rpc('admin_confirm_student',[alice,'alice@example.com']),true);
  assert.equal((await rpc('admin_student_record',[alice,0])).student.status,'active');
  assert.equal(await rpc('admin_confirm_student',[alice,'alice@example.com']),true);
  await assert.rejects(rpc('admin_remove_student',[owner,'info@applyforchina.com']), /protected/);
  await assert.rejects(rpc('admin_remove_student',[alice,'bob@example.com']), /details changed/);
  assert.equal(await rpc('admin_remove_student',[alice,'alice@example.com']),true);
  assert.equal((await rpc('admin_student_list',['',0])).total,1);
  await assert.rejects(rpc('admin_student_record',[alice,0]), /not found/);
  await db.exec('reset role');
  assert.equal((await db.query('select id from public.quiz_sessions where user_id=$1',[alice])).rows.length,0);
  await db.close();
});
