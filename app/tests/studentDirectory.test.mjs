import assert from 'node:assert/strict';
import test from 'node:test';
import React, {act} from 'react';
import {JSDOM} from 'jsdom';

test('verified staff lands on the directory, opens a record and confirms removal by email',async()=>{
  const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/sign-in'});
  const student={id:'fixture-student',name:'Test Student',email:'student@example.invalid',joined:'2026-11-01',last_login:null,status:'pending'};
  const deleted=[];
  const transport=async(path,options)=>{
    let data;
    if(options.method==='POST' && path.endsWith('/confirm')){
      assert.equal(path,'/api/admin/students/'+student.id+'/confirm');
      assert.equal(JSON.parse(options.body).email,student.email);
      student.status='active';data={confirmed:true};
    }else if(options.method==='DELETE'){
      assert.equal(path,'/api/admin/students/'+student.id);
      deleted.push(JSON.parse(options.body).email);
      data={removed:true};
    }else if(path.startsWith('/api/admin/students/'+student.id+'?')){
      data={student,attempts:[{id:'practice',title:'Physics',started_at:student.joined,status:'submitted',score:75}],total:1};
    }else{
      assert.ok(path.startsWith('/api/admin/students?'));
      data={students:deleted.length?[]:[student],total:deleted.length?0:1};
    }
    return Response.json(data);
  };
  const globals={window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,Node:dom.window.Node,
    fetch:transport,IS_REACT_ACT_ENVIRONMENT:true};
  const original=Object.getOwnPropertyDescriptors(globalThis);
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
  const {createRoot}=await import('react-dom/client');
  const {AuthGateView}=await import('../src/auth/AuthGate.tsx');
  const root=createRoot(document.getElementById('root'));
  const click=async(text)=>{
    const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(text));
    assert.ok(button,text);await act(async()=>button.click());
  };
  try {
    const user={id:'fixture-admin',email:'info@applyforchina.com',email_confirmed_at:student.joined,app_metadata:{csca_student_admin:true}};
    await act(async()=>root.render(React.createElement(AuthGateView,{auth:{user,client:null,loading:false},lang:'en',onToggleLang(){}},'Student home')));
    assert.equal(window.location.pathname,'/admin/students');
    const practice=document.querySelector('a[href="/practice"]');
    assert.equal(practice?.textContent,'Open practice site');
    dom.reconfigure({url:practice.href});
    const renderGate=()=>React.createElement(AuthGateView,{key:window.location.pathname,auth:{user,client:null,loading:false},lang:'en',onToggleLang(){}},'Student home');
    await act(async()=>root.render(renderGate()));
    assert.equal(window.location.pathname,'/practice');
    assert.equal(document.body.textContent,'Student home');
    dom.reconfigure({url:'http://localhost/admin/students'});
    await act(async()=>root.render(renderGate()));
    await click('Test Student');assert.match(document.body.textContent,/Physics/);assert.match(document.body.textContent,/75%/);
    assert.match(document.body.textContent,/Awaiting confirmation/);
    await click('Confirm account');assert.match(document.body.textContent,/Active/);
    assert.equal(document.querySelector('button[aria-label^="Confirm account for"]'),null);
    await click('Remove student account');
    assert.equal(document.querySelector('button.bg-red-700').disabled,true);
    const email=document.querySelector('input[type="email"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(email,student.email);
      email.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    });
    await click('Permanently remove');
    assert.deepEqual(deleted,[student.email]);
    assert.match(document.body.textContent,/No student accounts found/);
  }finally{
    await act(async()=>root.unmount());
    dom.window.close();
    for(const key of Object.keys(globals))if(original[key])Object.defineProperty(globalThis,key,original[key]);else delete globalThis[key];
  }
});
