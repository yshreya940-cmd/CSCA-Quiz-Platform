import test from 'node:test';
import assert from 'node:assert/strict';
import {emailForLogin,signInWithIdentifier} from '../src/auth/studentLogin.ts';

test('assigned student IDs use a consistent internal identifier, without changing ordinary email login',()=>{
  assert.equal(emailForLogin(' csca-test-001 '),'csca-test-001@students.csca.applyforchina.com');
  assert.equal(emailForLogin('CSCA-TEST-010'),'csca-test-010@students.csca.applyforchina.com');
  assert.equal(emailForLogin(' Person@example.com '),'Person@example.com');
  for(const invalid of ['','CSCA-TEST-1','CSCA-TEST-001anything','CSCA-TEST-001@','name','one@two@three.com']) assert.throws(()=>emailForLogin(invalid));
});

test('student login uses Supabase password authentication and propagates errors',async()=>{
  const calls=[];const client={auth:{signInWithPassword:async options=>{calls.push(options);return {data:{session:null},error:{message:'Invalid login credentials'}};}}};
  const result=await signInWithIdentifier(client,'CSCA-TEST-002','test-password-never-a-real-credential');
  assert.deepEqual(calls,[{email:'csca-test-002@students.csca.applyforchina.com',password:'test-password-never-a-real-credential'}]);
  assert.equal(result.error.message,'Invalid login credentials');
  await assert.rejects(signInWithIdentifier(client,'not-an-ID','test'),/email address/);
  assert.equal(calls.length,1);
});
