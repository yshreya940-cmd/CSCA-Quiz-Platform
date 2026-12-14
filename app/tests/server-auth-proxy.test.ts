import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import {createApp} from '../server/app';
import {loadConfig} from '../server/config';
import {loadContent} from '../server/content';

test('first-party sign-in forwards only the fixed public Auth API and never exposes administration or database routes',async()=>{
  const config=loadConfig({SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'must-never-forward'});
  const server=createApp(config,loadContent(process.cwd()),process.cwd()).listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${(server.address() as AddressInfo).port}`,original=globalThis.fetch;
  const calls:{url:string;options:RequestInit}[]=[];
  globalThis.fetch=(async(url:any,options:any)=>{
    if(String(url).startsWith(origin))return original(url,options);
    calls.push({url:String(url),options});return Response.json({access_token:'upstream-session-fixture',user:{id:'test-user'}});
  }) as typeof fetch;
  try{
    for(const route of ['auth/v1/admin/users','rest/v1/profiles','auth/v1/anything','http://other.example/token']){
      const response=await fetch(`${origin}/api/account-service/${route}`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(response.status,404);
    }
    assert.equal(calls.length,0);
    const response=await fetch(origin+'/api/account-service/auth/v1/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json',apikey:'client-key-is-ignored'},body:JSON.stringify({email:'student@example.com',password:'not-a-real-password'})});
    assert.equal(response.status,200);assert.equal((await response.json()).access_token,'upstream-session-fixture');assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal(calls[0].url,'https://example.supabase.co/auth/v1/token?grant_type=password');
    assert.equal((calls[0].options.headers as any).apikey,'sb_publishable_fixture');assert.doesNotMatch(JSON.stringify(calls),/must-never-forward/);
    await fetch(origin+'/api/account-service/auth/v1/user',{headers:{Authorization:'Bearer current-user-token'}});
    assert.equal((calls[1].options.headers as any).Authorization,'Bearer current-user-token');
  }finally{globalThis.fetch=original;server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});

test('password recovery forwards only POST to Supabase, preserves the redirect, and limits email requests',async()=>{
  const config=loadConfig({SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'sb_publishable_fixture'});
  const server=createApp(config,loadContent(process.cwd()),process.cwd()).listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${(server.address() as AddressInfo).port}`,original=globalThis.fetch;
  const calls:{url:string;options:RequestInit}[]=[];
  globalThis.fetch=(async(url:any,options:any)=>{
    if(String(url).startsWith(origin))return original(url,options);
    calls.push({url:String(url),options});return Response.json({});
  }) as typeof fetch;
  try{
    const route=origin+'/api/account-service/auth/v1/recover?redirect_to=https%3A%2F%2Fcsca.applyforchina.com%2Freset-password';
    assert.equal((await fetch(route)).status,404);
    for(const email of ['', 'CSCA-TEST-001', 'invalid', 123]){
      const response=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
      assert.equal(response.status,400);
    }
    assert.equal(calls.length,0);
    const response=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'student@example.com'})});
    assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal(calls[0].url,'https://example.supabase.co/auth/v1/recover?redirect_to=https%3A%2F%2Fcsca.applyforchina.com%2Freset-password');
    assert.equal(calls[0].options.method,'POST');
    assert.deepEqual(JSON.parse(calls[0].options.body as string),{email:'student@example.com'});
    const limited=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'student@example.com'})});
    assert.equal(limited.status,429);assert.equal(calls.length,1);
  }finally{globalThis.fetch=original;server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
