import test from 'node:test';
import assert from 'node:assert/strict';
import {accountCanAccess} from '../src/auth/accountAccess';
import {SupabaseApi,ApiError} from '../server/supabase';
import {loadConfig} from '../server/config';

test('access uses administrator-controlled account status; user-editable metadata cannot undo a revocation',()=>{
  assert.equal(accountCanAccess(null),false);
  assert.equal(accountCanAccess({id:'student',app_metadata:{account_access:'revoked'},user_metadata:{account_access:'active'}}),false);
  assert.equal(accountCanAccess({id:'student',banned_until:'2126-10-28T00:00:00Z'}),false);
  assert.equal(accountCanAccess({id:'student',banned_until:'invalid'}),false);
  assert.equal(accountCanAccess({id:'student',app_metadata:{},user_metadata:{account_access:'revoked'}}),true);
  assert.equal(accountCanAccess({id:'student',banned_until:'2000-01-01T00:00:00Z'}),true);
});

test('the real API account check rejects a revoked or banned user even if Auth returns a valid user object',async()=>{
  const original=globalThis.fetch;
  const api=new SupabaseApi(loadConfig({SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'sb_publishable_fixture'}));
  let user:any={id:'student',app_metadata:{account_access:'revoked'}};
  globalThis.fetch=(async(url:any,options:any)=>{
    assert.equal(url,'https://example.supabase.co/auth/v1/user');
    assert.equal(options.headers.Authorization,'Bearer existing-session-token');
    return Response.json(user);
  }) as typeof fetch;
  try{
    await assert.rejects(api.user('existing-session-token'),error=>error instanceof ApiError&&error.status===403);
    user={id:'student',banned_until:'2126-10-28T00:00:00Z'};
    await assert.rejects(api.user('existing-session-token'),error=>error instanceof ApiError&&error.status===403);
    user={id:'student',email:'student@example.com',app_metadata:{}};
    assert.deepEqual(await api.user('existing-session-token'),{id:'student',email:'student@example.com'});
  }finally{globalThis.fetch=original;}
});
