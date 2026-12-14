import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { blockPrivateSources } from '../server/privateSources';

test('private paths cannot fall through to a successful SPA response',async()=>{
  const app=express();app.use(blockPrivateSources);app.get('*',(_req,res)=>res.send('SPA'));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    for(const path of ['/.git/config','/.git/objects/anything','/.env','/.env.local','/server/data/pastPaperAnswerKeys.json','/supabase/seed-source.sql','/src/data/pastPaperAnswerKeys.json']) {
      const response=await fetch(origin+path);assert.equal(response.status,404,path);assert.equal(await response.text(),'');
    }
    assert.equal((await fetch(origin+'/extracted-questions/source/q01.webp')).status,200);
  } finally {server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
