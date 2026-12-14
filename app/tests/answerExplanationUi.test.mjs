import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { PastPapers } from '../src/components/PastPapers.tsx';
import { sourcePapers, sourceByVariant } from '../src/utils/sourceCatalog.ts';
import { gradePractice } from '../server/grading.ts';
import { loadContent } from '../server/content.ts';
import {setTokenProvider} from '../src/services/api.ts';

test('saved review opens the first mistake, loads an inline explanation and offers recovery without a PDF', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'http://localhost/' });
  const originals = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  dom.window.scrollTo = () => {};
  const content = loadContent(process.cwd());
  const paper = sourcePapers.find(p => p.variants.some(v => sourceByVariant.get(v.id)?.questions.length === 48));
  const variant = paper.variants.find(v => sourceByVariant.get(v.id)?.questions.length === 48);
  const questions = sourceByVariant.get(variant.id).questions;
  const mistake = questions.find(question => content.keys.has(question.id));
  const correctAnswer = content.keys.get(mistake.id).answer;
  const wrongAnswer = mistake.options.find(option => option.letter !== correctAnswer).letter;
  const answers = { [mistake.id]: wrongAnswer };
  let attempt = { id: 'inline-review-test', paperId: paper.id, variantId: variant.id, mode: 'mock', questionIds: questions.map(q => q.id),
    startedAt: Date.now() - 60_000, completedAt: Date.now(), deadline: null, page: 1, flagged: [],
    selectedQuestion: questions.at(-1).id, answers,
    grading: gradePractice(content, Object.fromEntries(questions.map(q => [q.id, answers[q.id] ?? null]))) };
  setTokenProvider(async()=> 'signed-in-review-test');
  let calls = 0;
  let respond;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(url, '/api/practice/explanation');
    const body = JSON.parse(init.body);
    assert.equal(body.questionId, mistake.id);
    assert.equal(body.selectedAnswer, wrongAnswer);
    assert.equal(init.headers.Authorization, 'Bearer signed-in-review-test', 'Mistake review requires the signed-in account');
    if (calls === 1) return new Response(JSON.stringify({ error: 'The AI project has run out of prepaid credits.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    return new Promise(resolve => { respond = resolve; });
  };
  const root = createRoot(dom.window.document.getElementById('app'));
  const render = () => root.render(React.createElement(PastPapers, {
    lang: 'en', attempts: [attempt], reviewAttemptId: attempt.id,
    onCreateAttempt: async () => attempt, onFinishAttempt: async () => attempt,
    onUpdateAttempt: (_id, patch) => { attempt = { ...attempt, ...patch }; render(); },
  }));
  try {
    await act(async () => render());
    assert.equal(attempt.selectedQuestion, mistake.id, 'Review should start with a mistake');
    assert.equal(calls, 1, 'An explanation loads automatically after submission');
    assert.match(dom.window.document.body.textContent, new RegExp(`Incorrect · Correct answer: ${correctAnswer} · Your answer: ${wrongAnswer}`));
    assert.match(dom.window.document.body.textContent, /worked explanation is temporarily unavailable/);
    assert.doesNotMatch(dom.window.document.body.textContent, /Check your work against the supplied answer documents/);
    assert.equal([...dom.window.document.querySelectorAll('details')].find(item => item.querySelector('summary')?.textContent === 'Source documents (optional)').open, false);
    const retry = [...dom.window.document.querySelectorAll('button')].find(button => button.textContent === 'Retry explanation');
    await act(async () => retry.click());
    assert.match(dom.window.document.body.textContent, /Preparing a step-by-step explanation/);
    await act(async () => respond(new Response(JSON.stringify({
      questionId: mistake.id, selectedAnswer: wrongAnswer, correctAnswer, canExplain: true, aiGenerated: true,
      whyIncorrect: 'The chosen option omits the boundary condition.', steps: ['Apply the condition.', 'Compare the result with each option.'],
      takeaway: 'Include the boundary when checking the answer.', modelUsed: 'test',
    }), { headers: { 'Content-Type': 'application/json' } })));
    assert.match(dom.window.document.body.textContent, /chosen option omits the boundary condition/);
    assert.match(dom.window.document.body.textContent, /How to reach the correct answer/);
    assert.match(dom.window.document.body.textContent, /Include the boundary/);
    assert.equal(attempt.answers[mistake.id], wrongAnswer, 'Review must preserve the submitted response');
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = originalFetch; setTokenProvider(null);
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
