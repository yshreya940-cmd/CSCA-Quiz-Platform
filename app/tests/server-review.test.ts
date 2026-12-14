import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import {createApp} from '../server/app';
import {loadConfig} from '../server/config';
import {loadContent} from '../server/content';
import {SupabaseApi,ApiError} from '../server/supabase';
import {sourcePapers,sourceByVariant} from '../src/utils/sourceCatalog';

test('signed-in Finish and review grades every full paper; unsigned requests cannot obtain a review',async()=>{
  const config=loadConfig({});
  class TestDb extends SupabaseApi {override async user(token:string){if(token!=='active-test-token')throw new ApiError(401,'Sign in.');return {id:'active-test-user'};}}
  const server=createApp(config,loadContent(process.cwd()),process.cwd(),new TestDb(config)).listen(0,'127.0.0.1');
  await once(server,'listening');const origin=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let tested=0;
  try{
    const unsigned=await fetch(origin+'/api/practice/grade',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({answers:{}})});
    assert.equal(unsigned.status,401);
    for(const paper of sourcePapers)for(const variant of paper.variants){
      const questions=sourceByVariant.get(variant.id)?.questions??[];
      if(paper.practiceUnavailable||variant.practiceUnavailable||!questions.length)continue;
      const answers=Object.fromEntries(questions.map((q,i)=>[q.id,i===0?q.options[0].letter:null]));
      const response=await fetch(origin+'/api/practice/grade',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer active-test-token'},body:JSON.stringify({answers})});
      assert.equal(response.status,200,variant.id);const result=await response.json();
      assert.equal(result.summary.total,questions.length,variant.id);assert.equal(result.summary.answered,1,variant.id);
      assert.equal(Object.keys(result.results).length,questions.length,variant.id);tested++;
    }
    assert.equal(tested,34);
  }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
