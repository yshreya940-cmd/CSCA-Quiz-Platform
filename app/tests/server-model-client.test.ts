import test from 'node:test';
import assert from 'node:assert/strict';
import {GoogleGenAI} from '@google/genai';
import {loadConfig, aiEnabledNow} from '../server/config';
import {modelClientOptions} from '../server/modelClient';
import {SourceAi} from '../server/ai';
import {loadContent} from '../server/content';
import {createApp} from '../server/app';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';

const vertexEnv = {
  AI_PROVIDER: 'vertex', GOOGLE_CLOUD_PROJECT: 'csca-512901', GOOGLE_CLOUD_LOCATION: 'global',
  GOOGLE_APPLICATION_CREDENTIALS: '/run/secrets/csca-vertex.json', GEMINI_MODEL: 'test-model',
};

test('Vertex configuration requires an explicit project, model and private ADC file; old API keys cannot select another provider', () => {
  for (const key of ['GOOGLE_CLOUD_PROJECT','GOOGLE_APPLICATION_CREDENTIALS','GEMINI_MODEL']) {
    assert.throws(() => loadConfig({...vertexEnv, [key]: ''}), new RegExp(key));
  }
  assert.throws(() => loadConfig({...vertexEnv, GOOGLE_APPLICATION_CREDENTIALS: 'public/credential.json'}), /absolute, private/);
  assert.throws(() => loadConfig({...vertexEnv, AI_PROVIDER:'other'}), /AI_PROVIDER/);
  assert.throws(() => loadConfig({...vertexEnv, GOOGLE_CLOUD_PROJECT:'project/other'}), /GOOGLE_CLOUD_PROJECT/);
  const config=loadConfig({...vertexEnv,GEMINI_API_KEY:'old-key-must-never-be-used'});
  assert.equal(config.geminiApiKey,'');
  assert.equal(config.aiEnabled,true);
  assert.equal(modelClientOptions(config).apiKey,undefined);
});

test('the actual SDK sends Vertex requests to the chosen Cloud project using OAuth, never the Developer API key', async () => {
  const config=loadConfig(vertexEnv);
  const options=modelClientOptions(config);
  const originalFetch=globalThis.fetch;
  const oldKey=process.env.GOOGLE_API_KEY;
  process.env.GOOGLE_API_KEY='ambient-key-must-not-be-sent';
  const calls: {url:string;headers:Headers;body:string}[]=[];
  const authClient={getRequestHeaders: async()=>new Headers({Authorization:'Bearer fake-oauth-token'})};
  globalThis.fetch=(async(input: any,init?:RequestInit)=>{
    const request=input instanceof Request ? input : new Request(input,init);
    calls.push({url:request.url,headers:request.headers,body:await request.text()});
    return new Response(JSON.stringify({candidates:[{content:{role:'model',parts:[{text:'OK'}]}}]}),{status:200,headers:{'Content-Type':'application/json'}});
  }) as typeof fetch;
  try {
    const client=new GoogleGenAI({...options,googleAuthOptions:{authClient:authClient as any}});
    const result=await client.models.generateContent({model:'test-model',contents:'Test source.'});
    assert.equal(result.text,'OK');
    assert.equal(calls.length,1);
    assert.equal(new URL(calls[0].url).hostname,'aiplatform.googleapis.com');
    assert.match(calls[0].url,/\/projects\/csca-512901\/locations\/global\/publishers\/google\/models\/test-model:generateContent$/);
    assert.equal(calls[0].headers.get('authorization'),'Bearer fake-oauth-token');
    assert.equal(calls[0].headers.get('x-goog-api-key'),null);
    assert.doesNotMatch(calls[0].body,/ambient-key|Developer/);
  } finally {
    globalThis.fetch=originalFetch;
    if(oldKey===undefined)delete process.env.GOOGLE_API_KEY;else process.env.GOOGLE_API_KEY=oldKey;
  }
});

test('the trial cutoff blocks generation before upstream calls and cannot silently switch to paid Developer API access', async () => {
  const before=Date.parse('2027-01-25T15:59:59Z'), end=Date.parse('2027-01-25T16:00:00Z');
  const config=loadConfig({...vertexEnv, AI_DISABLE_AFTER:'2027-01-25T16:00:00Z'});
  assert.equal(aiEnabledNow(config,before),true);
  assert.equal(aiEnabledNow(config,end),false);
  assert.equal(aiEnabledNow(config,end+1),false);
  assert.throws(()=>loadConfig({...vertexEnv,AI_DISABLE_AFTER:'not-a-date'}),/AI_DISABLE_AFTER/);
  assert.throws(()=>loadConfig({...vertexEnv,AI_DISABLE_AFTER:'2027-02-30T00:00:00Z'}),/AI_DISABLE_AFTER/);
  const expired=loadConfig({...vertexEnv,AI_DISABLE_AFTER:'2000-01-01T00:00:00Z'});
  const content=loadContent(process.cwd());
  const source=[...content.questions.values()][0];
  let calls=0;
  const ai=new SourceAi(expired,content,process.cwd(),async()=>{calls++;return {text:'Should not run'};});
  const body={questionId:source.id,variantId:source.variantId,language:'en',count:1,difficulty:'same'};
  await assert.rejects(ai.explain(body),/trial period has ended/);
  await assert.rejects(ai.generate(body),/trial period has ended/);
  assert.equal(calls,0);
  const crossing=loadConfig(vertexEnv);
  const inFlight=new SourceAi(crossing,content,process.cwd(),async()=>{calls++;return {text:'Should not run'};});
  const pending=inFlight.explain(body);
  crossing.aiDisableAfter=0;
  await assert.rejects(pending,/trial period has ended/);
  assert.equal(calls,0,'Expiry is rechecked after source-image loading, before any upstream request');
});

test('expired AI reports unavailable without exposing Cloud credentials or interrupting source grading',async()=>{
  const config=loadConfig({...vertexEnv,AI_DISABLE_AFTER:'2000-01-01T00:00:00Z'});
  const content=loadContent(process.cwd());
  const db={user:async()=>({id:'active-test-user'})};
  const server=createApp(config,content,process.cwd(),db as any).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    for(const route of ['/api/config','/api/health']){
      const response=await fetch(origin+route);assert.equal(response.status,200);
      const result=await response.json();assert.equal(result.aiEnabled,false);
      assert.doesNotMatch(JSON.stringify(result),/csca-512901|csca-vertex|googleCredentials|googleCloud|aiProvider/);
    }
    const question=[...content.questions.values()][0];
    const response=await fetch(origin+'/api/practice/grade',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer active-test-token'},body:JSON.stringify({answers:{[question.id]:question.options[0].letter}})});
    assert.equal(response.status,200);
    assert.equal((await response.json()).summary.total,1);
  } finally {
    server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});
