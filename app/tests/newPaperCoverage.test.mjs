import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { PaperQuestionPractice, SourceImages } from '../src/components/PaperQuestionPractice.tsx';
import { PastPapers } from '../src/components/PastPapers.tsx';
import { preferredSourceVariant, sourcePapers } from '../src/utils/sourceCatalog.ts';

const read = name => JSON.parse(fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const papers = read('src/data/extractedQuestions.json').papers;
const byId = new Map(papers.map(p => [p.variantId, p]));
const keys = read('server/data/pastPaperAnswerKeys.json');

test('Chinese mode opens the supplied Chinese math versions in the library and source picker',()=>{
  const html=renderToStaticMarkup(React.createElement(PastPapers,{lang:'zh',attempts:[],onCreateAttempt:async()=>{},onUpdateAttempt:()=>{},onFinishAttempt:async()=>{}}));
  const dom=new JSDOM(html);
  for(const [id,session,expected] of [['2025-12-mathematics','December 2025','2025-12-mathematics-paper-3'],['2026-04-mathematics','April 2026','2026-04-mathematics-paper-2']]) {
    const paper=sourcePapers.find(p=>p.id===id);
    assert.equal(preferredSourceVariant(paper,'zh').id,expected);
    assert.equal(dom.window.document.querySelector(`select[aria-label="${paper.title} ${session} document"]`).value,expected);
  }
  dom.window.close();
});

test('new supplied versions contain the full available source sets and preserve repeated printed labels', () => {
  const counts = { '2025-12-mathematics-paper-2':48, '2025-12-mathematics-paper-3':48,
    '2025-12-chinese-stem-paper-1':45, '2026-04-mathematics-paper-2':48,
    '2026-06-mathematics-paper-1':48, '2026-06-chinese-humanities-paper-1':80 };
  for (const [id, count] of Object.entries(counts)) {
    const paper=byId.get(id); assert.equal(paper.questions.length,count,id);
    assert.deepEqual(paper.unavailableQuestions ?? [],[],id);
  }
  const repeated=byId.get('2025-12-mathematics-paper-2').questions.filter(q=>q.printedNumber==='12');
  assert.deepEqual(repeated.map(q=>q.number),[12,13]);
  assert.notEqual(repeated[0].stemImages[0].url,repeated[1].stemImages[0].url);
  assert.deepEqual(byId.get('2025-12-chinese-stem-paper-1').questions.map(q=>q.number),
    [1,2,3,4,5,6,...Array.from({length:15},(_,i)=>i+11),34,35,36,37,...Array.from({length:10},(_,i)=>i+39),...Array.from({length:10},(_,i)=>i+71)]);
  const q77=byId.get('2025-12-chinese-stem-paper-1').questions.find(q=>q.number===77);
  assert.deepEqual(q77.stemImages.map(i=>i.page),[3,4]);
  assert.ok(q77.contextImages.length);
  assert.equal(Object.keys(keys['2025-12-chinese-stem-paper-1']).length,45);
});

test('the April Chinese view preserves the same original options and source bottoms', () => {
  const original=byId.get('2026-04-mathematics-paper-1').questions;
  const chinese=byId.get('2026-04-mathematics-paper-2').questions;
  for (let i=0;i<48;i++) {
    assert.equal(chinese[i].number,original[i].number);
    assert.deepEqual(chinese[i].options,original[i].options);
    assert.deepEqual(chinese[i].sourcePages,original[i].sourcePages);
    const first=chinese[i].stemImages[0], source=original[i].stemImages.find(im=>im.page===first.page);
    assert.ok(first.bbox[1]>source.bbox[1],`Q${i+1}: English stem must be omitted`);
    assert.equal(first.bbox[3],source.bbox[3]);
    assert.equal(keys['2026-04-mathematics-paper-2'][i+1].answer,keys['2026-04-mathematics-paper-1'][i+1].answer);
  }
});

test('June math crops stop before every independently located source answer line', () => {
  const bounds=read('tests/fixtures/juneMathSourceBoundaries.json');
  const questions=byId.get('2026-06-mathematics-paper-1').questions;
  assert.equal(bounds.length,48);
  for (const boundary of bounds) {
    const q=questions.find(q=>q.number===boundary.number);
    assert.ok(q.stemImages.length);
    assert.equal(q.stemImages[0].page,boundary.question.page);
    for (const crop of q.stemImages) {
      assert.ok(crop.page<=boundary.answerPage);
      if(crop.page===boundary.answerPage) assert.ok(crop.bbox[3]<=boundary.answerTop-2.9,`Q${q.number}: answer leaked`);
    }
    assert.equal(q.options.map(o=>o.letter).join(''),'ABCD');
  }
});

test('June Humanities restores the complete supplied labeled bank without exposing worked answers', () => {
  const questions=byId.get('2026-06-chinese-humanities-paper-1').questions;
  for (const q of questions.filter(q=>q.number>=45 && q.number<=49)) {
    assert.deepEqual(q.options,[{letter:'A',text:'必然'},{letter:'B',text:'密切'},{letter:'C',text:'代替'},{letter:'D',text:'发展'},{letter:'E',text:'不断'}]);
    assert.equal(q.optionsIncludedInStem,false);
    assert.deepEqual(q.stemImages.map(i=>i.page),[3,4]);
    assert.match(q.extractionNotes,/page 10/);
  }
  for (const q of questions) for (const crop of [...q.stemImages,...q.contextImages??[],...q.options.flatMap(o=>o.images??[])]) assert.ok(crop.page<=7);
  assert.equal(keys['2026-06-chinese-humanities-paper-1']['6'],undefined,'Ambiguous duplicate options must not penalize students');
  assert.equal(keys['2026-06-chinese-humanities-paper-1']['8'],undefined);
});

test('every published question renders its own source content and selectable options', () => {
  let count=0;
  const noop=()=>{};
  for(const paper of papers) for(const q of paper.questions) {
    const html=renderToStaticMarkup(React.createElement(PaperQuestionPractice,{questions:[q],selectedId:q.id,answers:{},flagged:[],completed:false,answerKey:{},lang:'en',onSelectQuestion:noop,onSelectAnswer:noop,onToggleFlag:noop,onClearAnswer:noop,onFinish:noop}));
    assert.ok(html.includes(`data-question-id="${q.id}"`),q.id);
    for(const option of q.options) assert.ok(html.includes(`data-option="${option.letter}"`),q.id);
    for(const crop of [...q.stemImages,...q.contextImages??[]]) assert.ok(html.includes(crop.url),q.id);
    count++;
  }
  assert.equal(count,1844);
});

test('a failed question image offers a working retry and removes its loading message on success',async()=>{
  const dom=new JSDOM('<div id="app"></div>',{url:'http://localhost/'});
  const originals=new Map();
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true})) {
    originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  }
  const root=createRoot(dom.window.document.getElementById('app'));
  try {
    await act(async()=>root.render(React.createElement(SourceImages,{images:[{url:'/source.webp',width:800,height:600,page:1}],label:'Original question'})));
    await act(async()=>dom.window.document.querySelector('img').dispatchEvent(new dom.window.Event('error')));
    assert.match(dom.window.document.querySelector('[role="alert"]').textContent,/could not load/);
    await act(async()=>dom.window.document.querySelector('button').click());
    assert.match(dom.window.document.querySelector('img').src,/source.webp\?retry=/);
    await act(async()=>dom.window.document.querySelector('img').dispatchEvent(new dom.window.Event('load')));
    assert.equal(dom.window.document.querySelector('[role="status"]'),null);
    assert.equal(dom.window.document.querySelector('[role="alert"]'),null);
  } finally {
    await act(async()=>root.unmount());dom.window.close();
    for(const [key,descriptor] of originals) {if(descriptor) Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
  }
});
