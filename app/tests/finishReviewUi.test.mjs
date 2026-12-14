import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { PastPapers } from '../src/components/PastPapers.tsx';
import { SourceAttemptStore } from '../src/hooks/useSourceAttempts.ts';
import { sourcePapers, sourceByVariant } from '../src/utils/sourceCatalog.ts';
import { gradePractice } from '../server/grading.ts';
import { loadContent } from '../server/content.ts';

test('clicking Finish & review opens saved review immediately; failed grading can be retried', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'http://localhost/' });
  const originals = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  dom.window.scrollTo = () => {};
  const disk = new Map();
  let rejectGrading, calls = 0;
  const content = loadContent(process.cwd());
  const store = new SourceAttemptStore({ scope: 'guest', cloud: false,
    storage: { getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value) },
    request: async (_path, options) => {
      calls++;
      if (calls === 1) await new Promise((_resolve, reject) => { rejectGrading = reject; });
      return gradePractice(content, options.body.answers);
    },
  });
  const paper = sourcePapers.find(p => p.variants.some(v => sourceByVariant.get(v.id)?.questions.length === 48));
  const variant = paper.variants.find(v => sourceByVariant.get(v.id)?.questions.length === 48);
  const questions = sourceByVariant.get(variant.id).questions;
  await store.load();
  const attempt = await store.createAttempt({ paper, variant, questions, mode: 'mock' });
  store.updateAttempt(attempt.id, { answers: { [questions[0].id]: questions[0].options[0].letter } }, attempt);
  const root = createRoot(dom.window.document.getElementById('app'));
  const render = () => {
    const snapshot = store.getSnapshot();
    root.render(React.createElement(PastPapers, { lang: 'en', ...snapshot, reviewAttemptId: attempt.id,
      onCreateAttempt: input => store.createAttempt(input), onUpdateAttempt: (id, patch) => store.updateAttempt(id, patch), onFinishAttempt: id => store.finishAttempt(id) }));
  };
  const unsubscribe = store.subscribe(render);
  const button = label => [...dom.window.document.querySelectorAll('button')].find(button => button.textContent.trim() === label);
  try {
    await act(async () => render());
    await act(async () => button('Finish practice').click());
    assert.ok(dom.window.document.querySelector('[role="dialog"]'));
    await act(async () => button('Finish & review').click());
    assert.equal(dom.window.document.querySelector('[role="dialog"]'), null, 'The confirmation must close even while grading is pending');
    assert.match(dom.window.document.body.textContent, /Practice saved/);
    assert.ok(button('Loading your review…').disabled);
    assert.equal(store.getSnapshot().attempts[0].answers[questions[0].id], questions[0].options[0].letter);
    await act(async () => { rejectGrading(new Error('Grading is temporarily unavailable.')); });
    assert.match(dom.window.document.body.textContent, /Grading is temporarily unavailable/);
    assert.ok(button('Retry verified grading'));
    await act(async () => button('Retry verified grading').click());
    assert.ok(store.getSnapshot().attempts[0].grading);
    assert.match(dom.window.document.body.textContent, /correct against verified supplied keys/);
    assert.equal(calls, 2);
  } finally {
    unsubscribe(); store.dispose();
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
