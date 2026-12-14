import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PaperQuestionPractice,SourceQuestionEnlargement} from '../src/components/PaperQuestionPractice.tsx';
import {practiceQuestionForDisplay} from '../src/utils/practiceSupplements.ts';
import {loadContent} from '../server/content.ts';
import {gradePractice} from '../server/grading.ts';
const read=name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url),'utf8'));
const fixture=read('./fixtures/aprilPhysicsPracticeSupplement.json');
const entry=read('../src/data/extractedQuestions.json').papers.find(p=>p.variantId===fixture.variantId);
const question=entry.questions.find(q=>q.id===fixture.practiceQuestionId);
const noop=()=>{};
const props=q=>({questions:[q],selectedId:q.id,answers:{},flagged:[],completed:false,answerKey:{},lang:'en',onSelectQuestion:noop,onSelectAnswer:noop,onToggleFlag:noop,onClearAnswer:noop,onFinish:noop});

test('the owner-requested Physics practice revision keeps original source pixels and explicitly identifies added options',()=>{
  assert.equal(entry.questions.length,48);
  assert.ok(!entry.questions.some(q=>q.id===fixture.originalQuestion.id));
  assert.equal(question.number,38);
  assert.deepEqual(question.stemImages,fixture.originalQuestion.stemImages);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(new URL('../public'+fixture.sourcePdf,import.meta.url))).digest('hex'),fixture.sourceSha256);
  assert.deepEqual(question.options.map(o=>o.letter),['A','B','C','D']);
  assert.equal(question.options[0].text,'0 N/C');
  assert.deepEqual(question.practiceSupplement.addedOptionLetters,['B','C','D']);
  for(const lang of ['en','zh']){
    const html=renderToStaticMarkup(React.createElement(PaperQuestionPractice,{...props(question),lang}));
    for(const option of question.options){assert.ok(html.includes(`data-option="${option.letter}"`));assert.ok(html.includes(option.text));}
    assert.match(html,lang==='en'?/not original paper choices/:/并非原卷选项/);
  }
  const enlarged=renderToStaticMarkup(React.createElement(SourceQuestionEnlargement,{question,lang:'en',onClose:noop}));
  assert.match(enlarged,/not original paper choices/);
});

test('the source-provided numerical answer maps to exactly one added choice and grades only the new revision',()=>{
  const midpointDistanceMetres=0.04/2;
  const field=2*9e9*2e-9/(midpointDistanceMetres**2);
  assert.equal(field,fixture.correctValueNewtonsPerCoulomb);
  const content=loadContent(process.cwd());
  assert.ok(!content.keys.has(fixture.originalQuestion.id));
  for(const option of question.options){
    const grade=gradePractice(content,{[question.id]:option.letter});
    assert.equal(grade.results[question.id].status,option.letter===fixture.correctPracticeAnswer?'correct':'incorrect');
    assert.match(grade.results[question.id].notes,/platform-added/);
  }
});

test('existing saved Physics answers and snapshots are not rewritten or retroactively graded',()=>{
  const original=structuredClone(fixture.originalQuestion),before=structuredClone(original);
  const result=practiceQuestionForDisplay(original);
  assert.deepEqual(original,before);
  assert.equal(result.question.id,original.id);
  assert.equal(result.legacySupplement,true);
  assert.deepEqual(result.question.stemImages,original.stemImages);
  assert.deepEqual(result.question.options,question.options);
  const html=renderToStaticMarkup(React.createElement(PaperQuestionPractice,{...props(original),answers:{[original.id]:'C'},completed:true}));
  assert.match(html,/original ungraded result/);
  assert.ok(!html.includes('Correct answer:'));
  assert.ok(html.includes(`data-question-id="${original.id}"`));
});
