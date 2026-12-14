import test from 'node:test';
import assert from 'node:assert/strict';
import React, {act} from 'react';
import {JSDOM} from 'jsdom';
import {passwordRecoveryIntent, rememberPasswordRecovery, hasPasswordRecovery, clearPasswordRecovery} from '../src/auth/passwordRecovery.ts';

test('password recovery requests, resets and session routing', async t => {
  const dom = new JSDOM('<div id="root"></div>', {url:'https://csca.example/sign-in'});
  const globals = {window:dom.window, document:dom.window.document, HTMLElement:dom.window.HTMLElement, Node:dom.window.Node,
    localStorage:dom.window.localStorage, BroadcastChannel:undefined, IS_REACT_ACT_ENVIRONMENT:true};
  const original = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key,value] of Object.entries(globals)) Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
  const {createRoot} = await import('react-dom/client');
  const {SignInPage} = await import('../src/auth/SignInPage.tsx');
  const {PasswordRecoveryPage} = await import('../src/auth/PasswordRecoveryPage.tsx');
  const {AuthGateView,AuthGate} = await import('../src/auth/AuthGate.tsx');
  const {AuthProvider} = await import('../src/auth/AuthProvider.tsx');
  let root;
  const mount = async element => {root=createRoot(document.getElementById('root')); await act(async()=>root.render(element));};
  const unmount = async () => {if(root){await act(async()=>root.unmount());root=null;}};
  const click = async text => {
    const button=[...document.querySelectorAll('button')].find(item=>item.textContent===text || item.getAttribute('aria-label')===text);
    assert.ok(button,`Button: ${text}`); await act(async()=>button.click());
  };
  const input = async (element,value) => {
    assert.ok(element);
    await act(async()=>{
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(element,value);
      element.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    });
  };
  const submit = async () => {await act(async()=>document.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));};
  const baseAuth={client:null,user:null,session:null,cloudEnabled:true,loading:false,config:null,error:null};
  const user={id:'student-fixture',email:'student@example.invalid',email_confirmed_at:'2026-11-25T00:00:00Z',app_metadata:{},user_metadata:{}};
  const token = sessionId => `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({sub:user.id,session_id:sessionId,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.fixture`;
  try {
    await t.test('sign-in offers email-only reset with a generic response and resend cooldown',async()=>{
      const calls=[];
      const client={auth:{resetPasswordForEmail:async(...args)=>{calls.push(args);return {data:{},error:null};}}};
      await mount(React.createElement(SignInPage,{client,connectionError:null,lang:'en',onToggleLang(){}}));
      await click('Forgot password?');
      assert.equal(document.querySelector('input').type,'email');
      assert.equal(document.querySelector('input[type=password]'),null);
      await input(document.querySelector('input'),' student@example.invalid ');
      await submit();
      assert.deepEqual(calls,[['student@example.invalid',{redirectTo:'https://csca.example/reset-password'}]]);
      assert.match(document.querySelector('[role=status]').textContent,/If an account exists/);
      assert.equal(document.querySelector('button[type=submit]').disabled,true);
      await submit();assert.equal(calls.length,1);
      await unmount();
    });
    await t.test('request failures do not claim an email was sent',async()=>{
      const client={auth:{resetPasswordForEmail:async()=>({error:{status:429}})}};
      await mount(React.createElement(SignInPage,{client,connectionError:null,lang:'en',onToggleLang(){}}));
      await click('Forgot password?');await input(document.querySelector('input'),'student@example.invalid');await submit();
      assert.match(document.querySelector('[role=alert]').textContent,/Too many requests/);
      assert.equal(document.querySelector('[role=status]'),null);
      assert.equal(document.querySelector('button[type=submit]').disabled,true);
      await unmount();
    });
    await t.test('reset requires matching passwords then calls the SDK and shows success',async()=>{
      const changes=[];let completed=0;
      const client={auth:{updateUser:async value=>{changes.push(value);return {data:{user},error:null};}}};
      await mount(React.createElement(PasswordRecoveryPage,{client,status:'ready',lang:'en',onToggleLang(){},onComplete(){completed++;}}));
      const fields=document.querySelectorAll('input');
      await input(fields[0],'new-fixture-password');await input(fields[1],'different-password');await submit();
      assert.match(document.querySelector('[role=alert]').textContent,/do not match/);assert.equal(changes.length,0);
      await click('Show passwords');assert.equal(fields[0].type,'text');assert.equal(fields[1].type,'text');
      await input(fields[1],'new-fixture-password');await submit();
      assert.deepEqual(changes,[{password:'new-fixture-password'}]);assert.equal(completed,1);
      assert.match(document.querySelector('[role=status]').textContent,/new password has been saved/);
      assert.equal(document.querySelector('input'),null);
      await unmount();
    });
    await t.test('expired sessions replace reset form with a request-again flow',async()=>{
      let invalidated=0;
      const client={auth:{updateUser:async()=>({error:{status:401,code:'session_not_found'}})}};
      await mount(React.createElement(PasswordRecoveryPage,{client,status:'ready',lang:'en',onToggleLang(){},onInvalid(){invalidated++;}}));
      const fields=document.querySelectorAll('input');
      await input(fields[0],'new-fixture-password');await input(fields[1],'new-fixture-password');await submit();
      assert.equal(invalidated,1);assert.match(document.body.textContent,/has expired/);
      assert.equal(document.querySelector('input').type,'email');assert.equal(document.querySelector('input[type=password]'),null);
      await unmount();
    });
    await t.test('the gate holds recovery users out of the dashboard and blocks revoked users',async()=>{
      dom.reconfigure({url:'https://csca.example/reset-password'});
      await mount(React.createElement(AuthGateView,{auth:{...baseAuth,user,passwordRecovery:'ready'},lang:'en',onToggleLang(){}},'Private dashboard'));
      assert.equal(window.location.pathname,'/reset-password');assert.doesNotMatch(document.body.textContent,/Private dashboard/);
      assert.match(document.body.textContent,/Set a new password/);
      await act(async()=>root.render(React.createElement(AuthGateView,{auth:{...baseAuth,user:{...user,app_metadata:{account_access:'revoked'}},passwordRecovery:'ready'},lang:'en',onToggleLang(){}},'Private dashboard')));
      assert.match(document.body.textContent,/Reset link unavailable/);assert.equal(document.querySelector('input[type=password]'),null);
      await unmount();
    });
    await t.test('URL intent is captured before SDK cleanup, and refresh markers bind to one session',async()=>{
      assert.deepEqual(passwordRecoveryIntent({pathname:'/',search:'',hash:'#type=recovery&access_token=fixture&refresh_token=fixture'}),{requested:true,callback:true,error:false});
      const session={user,access_token:token('recovery-session')};
      rememberPasswordRecovery(session,1000);
      assert.equal(hasPasswordRecovery(session,2000),true);
      assert.equal(hasPasswordRecovery({user,access_token:token('unrelated-session')},2000),false);
      assert.equal(hasPasswordRecovery(session,1000+60*60_000),false);
      const marker=window.sessionStorage.getItem('csca-password-recovery');
      assert.deepEqual(Object.keys(JSON.parse(marker)).sort(),['expiresAt','identity']);
      assert.equal(marker.includes(session.access_token),false);
      clearPasswordRecovery();assert.equal(hasPasswordRecovery(session),false);
    });
    await t.test('the real SDK consumes an implicit callback without a dashboard redirect, including refresh',async()=>{
      window.localStorage.clear();window.sessionStorage.clear();
      const accessToken=token('sdk-recovery-session'),expires=Math.floor(Date.now()/1000)+3600;
      dom.reconfigure({url:`https://csca.example/#${new URLSearchParams({type:'recovery',access_token:accessToken,refresh_token:'fixture-refresh',expires_in:'3600',expires_at:String(expires),token_type:'bearer'})}`});
      const transport=async(url,options)=>{
        if(String(url)==='/api/config')return Response.json({supabaseUrl:'https://fixture.supabase.co',supabaseAnonKey:'sb_publishable_fixture',cloudEnabled:true,aiEnabled:false});
        if(String(url).endsWith('/auth/v1/user'))return Response.json(user);
        throw new Error(`Unexpected transport ${url}`);
      };
      Object.defineProperty(globalThis,'fetch',{value:transport,configurable:true,writable:true});
      const app=()=>React.createElement(AuthProvider,null,React.createElement(AuthGate,{lang:'en',onToggleLang(){}},'Private dashboard'));
      await mount(app());
      await act(async()=>new Promise(resolve=>setTimeout(resolve,40)));
      assert.equal(window.location.pathname,'/reset-password');assert.equal(window.location.hash,'');
      assert.match(document.body.textContent,/Set a new password/);assert.doesNotMatch(document.body.textContent,/Private dashboard/);
      assert.ok(window.sessionStorage.getItem('csca-password-recovery'));
      await unmount();
      await mount(app());await act(async()=>new Promise(resolve=>setTimeout(resolve,40)));
      assert.match(document.body.textContent,/Set a new password/);assert.doesNotMatch(document.body.textContent,/Private dashboard/);
      await unmount();
    });
    await t.test('an invalid recovery URL cannot adopt a previously signed-in session',async()=>{
      dom.reconfigure({url:'https://csca.example/reset-password#error=access_denied&error_code=otp_expired&type=recovery'});
      const app=React.createElement(AuthProvider,null,React.createElement(AuthGate,{lang:'en',onToggleLang(){}},'Private dashboard'));
      await mount(app);await act(async()=>new Promise(resolve=>setTimeout(resolve,40)));
      assert.equal(window.location.pathname,'/reset-password');assert.equal(window.location.hash,'');
      assert.match(document.body.textContent,/Reset link unavailable/);assert.doesNotMatch(document.body.textContent,/Private dashboard/);
      assert.equal(document.querySelector('input[type=password]'),null);
      await unmount();
    });
  } finally {
    await unmount();dom.window.close();
    for(const key of [...Object.keys(globals),'fetch'])if(original[key])Object.defineProperty(globalThis,key,original[key]);else delete globalThis[key];
  }
});
