import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {generateKeyPairSync,verify} from 'node:crypto';
import {loadConfig} from '../server/config';
import {createModelClient} from '../server/modelClient';
import {refreshWorkloadIdentityToken,WIF_ISSUER,WIF_SUBJECT,WIF_KEY_ID,WIF_TOKEN_FILE} from '../server/workloadIdentity';

test('federation creates a verifiable five-minute workload assertion and rejects arbitrary credential sources',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'csca-wif-test-'));
  const saved=fs.existsSync(WIF_TOKEN_FILE)?{bytes:fs.readFileSync(WIF_TOKEN_FILE),mode:fs.statSync(WIF_TOKEN_FILE).mode&0o777}:null;
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const privateFile=path.join(directory,'issuer.pem'),adcFile=path.join(directory,'external-account.json');
  fs.writeFileSync(privateFile,privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600});
  const adc={type:'external_account',audience:'//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/csca-practice/providers/droplet',
    subject_token_type:'urn:ietf:params:oauth:token-type:jwt',token_url:'https://sts.googleapis.com/v1/token',
    service_account_impersonation_url:'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/csca-tutor@csca-512901.iam.gserviceaccount.com:generateAccessToken',
    credential_source:{file:WIF_TOKEN_FILE,format:{type:'text'}}};
  const config=loadConfig({AI_PROVIDER:'vertex',GEMINI_MODEL:'test-model',GOOGLE_CLOUD_PROJECT:'csca-512901',GOOGLE_APPLICATION_CREDENTIALS:adcFile,GOOGLE_WIF_SIGNING_KEY:privateFile});
  const save=(value:unknown)=>fs.writeFileSync(adcFile,JSON.stringify(value));
  try {
    save(adc);
    const now=Date.parse('2026-10-27T07:30:00Z');
    refreshWorkloadIdentityToken(config,now);
    const jwt=fs.readFileSync(WIF_TOKEN_FILE,'utf8');
    const [header,payload,signature]=jwt.split('.');
    assert.deepEqual(JSON.parse(Buffer.from(header,'base64url').toString()),{alg:'RS256',typ:'JWT',kid:WIF_KEY_ID});
    const claims=JSON.parse(Buffer.from(payload,'base64url').toString());
    assert.equal(claims.iss,WIF_ISSUER);assert.equal(claims.sub,WIF_SUBJECT);
    assert.equal(claims.aud,`https:${adc.audience}`);
    assert.equal(claims.iat,Math.floor(now/1000));assert.equal(claims.exp-claims.iat,300);
    assert.equal(verify('RSA-SHA256',Buffer.from(`${header}.${payload}`),publicKey,Buffer.from(signature,'base64url')),true);
    assert.equal(fs.statSync(WIF_TOKEN_FILE).mode&0o777,0o600);
    assert.doesNotMatch(jwt,/PRIVATE KEY/);
    createModelClient(config);
    assert.notEqual(fs.readFileSync(WIF_TOKEN_FILE,'utf8'),jwt,'Each client refreshes its file-sourced assertion before Google ADC can read it');
    for(const patch of [
      {token_url:'https://untrusted.example/token'},
      {service_account_impersonation_url:adc.service_account_impersonation_url.replace('csca-tutor@','other-identity@')},
      {credential_source:{file:'/tmp/unrelated-file'}},
      {credential_source:{file:WIF_TOKEN_FILE,url:'https://untrusted.example/token'}},
      {audience:adc.audience.replace('/csca-practice/','/unrelated-pool/')},
    ]){
      save({...adc,...patch});
      await assert.rejects(async()=>refreshWorkloadIdentityToken(config),/does not match the CSCA Cloud identity/);
    }
  } finally {
    if(saved)fs.writeFileSync(WIF_TOKEN_FILE,saved.bytes,{mode:saved.mode});else if(fs.existsSync(WIF_TOKEN_FILE))fs.unlinkSync(WIF_TOKEN_FILE);
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
