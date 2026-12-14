import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {AuthGateView} from '../src/auth/AuthGate.tsx';

test('the dashboard never mounts before sign-in or during session verification; revoked users return to the separate sign-in page',async()=>{
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost/progress'}),originals=new Map();
  for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,Node:dom.window.Node,IS_REACT_ACT_ENVIRONMENT:true})){
    originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  const root=createRoot(document.getElementById('root'));let mounts=0,unmounts=0;
  function Dashboard(){React.useEffect(()=>{mounts++;return()=>unmounts++;},[]);return React.createElement('div',{'data-dashboard':true},'Private dashboard');}
  const auth={client:null,user:null,session:null,cloudEnabled:true,loading:false,config:null,error:null};
  const render=state=>root.render(React.createElement(AuthGateView,{auth:{...auth,...state},lang:'en',onToggleLang:()=>{}},React.createElement(Dashboard)));
  try{
    await act(async()=>render({loading:true}));assert.equal(mounts,0);assert.match(document.body.textContent,/Checking your account/);
    await act(async()=>render({}));assert.equal(mounts,0);assert.equal(window.location.pathname,'/sign-in');
    assert.match(document.body.textContent,/Student ID or email/);assert.equal(document.querySelector('[data-dashboard]'),null);
    await act(async()=>render({user:{id:'active-user',app_metadata:{}}}));assert.equal(mounts,1);assert.equal(window.location.pathname,'/');
    await act(async()=>render({user:{id:'active-user',app_metadata:{account_access:'revoked'}}}));assert.equal(unmounts,1);assert.equal(window.location.pathname,'/sign-in');
    assert.equal(document.querySelector('[data-dashboard]'),null);
    await act(async()=>render({cloudEnabled:false,error:'Account connection unavailable'}));assert.equal(mounts,1);assert.match(document.body.textContent,/Account connection unavailable/);
  }finally{
    await act(async()=>root.unmount());dom.window.close();
    for(const[key,value]of originals)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];
  }
});
