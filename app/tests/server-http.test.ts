import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { createApp } from '../server/app';
import { loadConfig } from '../server/config';
import type { ContentStore, SourceQuestion } from '../server/content';
import { SupabaseApi, ApiError } from '../server/supabase';

const config = loadConfig({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_http_test_only',
  SUPABASE_SERVICE_ROLE_KEY: 'private-seed-credential-not-for-browser',
  GEMINI_API_KEY: 'private-model-credential-not-for-browser',
  GEMINI_MODEL: 'test-model-never-called',
});
const question = (id: string, variantId: string, letters: string[]): SourceQuestion => ({
  id,number:1,paperId:'paper',variantId,subject:'Physics',module:null,paperTitle:'Source fixture',language:'en',
  stemText:'Original source fixture',stemImages:[],sourcePages:[1],options:letters.map(letter=>({letter,text:letter})),
});
const english = question('variant-en-q1','variant-en',['A','B','C','D']);
const chinese = question('variant-zh-q1','variant-zh',['A','B','C','D','E','F','G','H','I','J']);
const noKey = question('variant-en-q2','variant-en',['A','B']);
noKey.number=2;
const publicCatalog = {
  papers:[{id:'paper',title:'Source fixture',variants:[{id:'variant-en'},{id:'variant-zh'}]}],
  extractedPapers:[{paperId:'paper',variantId:'variant-en',questions:[english,noKey]},{paperId:'paper',variantId:'variant-zh',questions:[chinese]}],
};
const content = {
  publicCatalog,revision:'source-test-revision',
  questions:new Map([english,chinese,noKey].map(q=>[q.id,q])),
  keys:new Map([[english.id,{answer:'B',source:'/papers/original-answer.pdf#page=4'}],[chinese.id,{answer:'J',source:'/papers/original-zh-answer.pdf#page=5'}]]),
} as unknown as ContentStore;

class FakeSupabase extends SupabaseApi {
  calls: { name: string; token: string; args: Record<string,unknown> }[] = [];
  override async user(token: string) {
    if (token !== 'signed-in-test-token') throw new ApiError(401,'Invalid test session.');
    return {id:'00000000-0000-4000-8000-000000000001'};
  }
  override async rpc(name: string, token: string, args: Record<string,unknown> = {}) {
    this.calls.push({name,token,args});
    if (name==='create_practice_attempt') return {id:'00000000-0000-4000-8000-000000000002',version:1,status:'in_progress',summary:null,results:null};
    return [];
  }
}

test('HTTP contracts protect keys and accept only authoritative source operations', {timeout:15_000}, async t => {
  const db = new FakeSupabase(config);
  const app = createApp(config,content,process.cwd(),db);
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const originalFetch = globalThis.fetch;
  let externalRequests = 0;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input==='string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(`${origin}/`)) {
      externalRequests++;
      return Promise.reject(new Error('External network disabled in HTTP tests.'));
    }
    return originalFetch(input,init);
  }) as typeof fetch;
  const request = async (route: string, options: {method?:string;body?:unknown;signedIn?:boolean} = {}) => {
    const response = await fetch(`${origin}${route}`,{
      method:options.method || 'GET',
      headers:{...(options.body===undefined?{}:{'Content-Type':'application/json'}),...(options.signedIn!==false?{Authorization:'Bearer signed-in-test-token'}:{})},
      ...(options.body===undefined?{}:{body:JSON.stringify(options.body)}),
      signal:AbortSignal.timeout(1500),
    });
    return {response,body:await response.json()};
  };
  try {
    await t.test('config exposes only the public project configuration', async () => {
      const {response,body}=await request('/api/config',{signedIn:false});
      assert.equal(response.status,200);
      assert.deepEqual(body,{supabaseUrl:config.supabaseUrl,supabaseAnonKey:config.supabaseAnonKey,cloudEnabled:true,aiEnabled:true});
      assert.doesNotMatch(JSON.stringify(body),/private-seed|private-model|service_role|geminiApiKey/);
      assert.equal(response.headers.get('cache-control'),'no-store');
    });
    await t.test('catalog and question retrieval contain source content without grading keys', async () => {
      const catalog=await request('/api/catalog');
      assert.equal(catalog.response.status,200);
      assert.deepEqual(catalog.body,publicCatalog);
      assert.doesNotMatch(JSON.stringify(catalog.body),/correctAnswer|original-answer|original-zh-answer|"keys"|"answer"/);
      const q=await request(`/api/questions/${english.id}`);
      assert.deepEqual(q.body,{question:english});
      assert.doesNotMatch(JSON.stringify(q.body),/correctAnswer|original-answer|"answer"/);
    });
    await t.test('signed-in grading validates exact question IDs, choices and missing keys', async () => {
      const valid=await request('/api/practice/grade',{method:'POST',body:{answers:{[english.id]:'B',[chinese.id]:'J',[noKey.id]:null},score:100}});
      assert.equal(valid.response.status,200);
      assert.deepEqual(valid.body.summary,{total:3,answered:2,verified:2,correct:2,incorrect:0,unanswered:0,ungraded:1,score:100});
      assert.equal(valid.body.results[english.id].correctAnswer,'B');
      assert.deepEqual(valid.body.results[noKey.id],{status:'ungraded'});
      for (const answers of [{[english.id]:'J'},{'missing-source-id':'A'},{'1':'B'},{[english.id]:1}]) {
        assert.equal((await request('/api/practice/grade',{method:'POST',body:{answers}})).response.status,400);
      }
      const wrong=await request('/api/practice/grade',{method:'POST',body:{answers:{[english.id]:'A'},score:100,correctAnswer:'A'}});
      assert.equal(wrong.body.summary.score,0);
      assert.equal(wrong.body.results[english.id].correctAnswer,'B');
    });
    await t.test('attempt, profile, progress, mistake and tutor operations require a session', async () => {
      const id='00000000-0000-4000-8000-000000000002';
      const routes:[string,string][]=[['GET','/api/catalog'],['GET',`/api/questions/${english.id}`],['POST','/api/practice/grade'],['POST','/api/practice/explanation'],['GET','/api/attempts'],['GET',`/api/attempts/${id}`],['POST','/api/attempts'],['PATCH',`/api/attempts/${id}`],['POST',`/api/attempts/${id}/submit`],['GET','/api/progress'],['PATCH','/api/profile'],['PATCH',`/api/mistakes/${english.id}`],['POST','/api/ai/explain'],['POST','/api/ai/generate-questions']];
      for (const [method,route] of routes) assert.equal((await request(route,{method,signedIn:false,...(method==='GET'?{}:{body:{}})})).response.status,401,`${method} ${route}`);
      assert.equal(db.calls.length,0);
    });
    await t.test('signed-in mistake review accepts only an incorrect option of a verified source', async () => {
      for (const body of [
        { questionId: english.id, variantId: 'variant-zh', selectedAnswer: 'A' },
        { questionId: english.id, variantId: english.variantId, selectedAnswer: 'B' },
        { questionId: english.id, variantId: english.variantId, selectedAnswer: 'Z' },
      ]) assert.equal((await request('/api/practice/explanation', { method: 'POST', body })).response.status, 400);
      assert.equal((await request('/api/practice/explanation', { method: 'POST', body: { questionId: noKey.id, variantId: noKey.variantId, selectedAnswer: 'A' } })).response.status, 409);
      assert.equal(externalRequests, 0);
    });
    await t.test('generation requires an exact source question before calling the model', async () => {
      assert.equal((await request('/api/ai/generate-questions',{method:'POST',body:{subject:'Physics'},signedIn:true})).response.status,400);
      assert.equal(db.calls.length,0);
    });
    await t.test('tutor rejects unknown IDs and mismatched variants before any model request', async () => {
      const payloads=[{questionId:'missing-source-id',variantId:'variant-en'},{questionId:english.id,variantId:'variant-zh'},{question:'Injected arbitrary question',correctOption:'A',variantId:'variant-en'}];
      for (const body of payloads) assert.equal((await request('/api/ai/explain',{method:'POST',body,signedIn:true})).response.status,400);
      assert.equal(externalRequests,0);
      assert.equal(db.calls.length,0);
    });
    await t.test('create forwards source selection and idempotency ID but ignores client grading', async () => {
      const requestId='00000000-0000-4000-8000-000000000003';
      const created=await request('/api/attempts',{method:'POST',signedIn:true,body:{variantId:'variant-en',mode:'paper',timed:true,requestId,score:100,correctCount:99,results:{[english.id]:{status:'correct'}},answers:{[english.id]:'B'},userId:'another-user'}});
      assert.equal(created.response.status,201);
      assert.equal(created.body.attempt.summary,null);
      assert.equal(created.body.attempt.results,null);
      assert.deepEqual(db.calls,[{name:'create_practice_attempt',token:'signed-in-test-token',args:{p_variant_id:'variant-en',p_question_ids:null,p_mode:'paper',p_timed:true,p_request_id:requestId}}]);
      assert.equal(externalRequests,0);
    });
  } finally {
    globalThis.fetch=originalFetch;
    server.closeAllConnections();
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});
