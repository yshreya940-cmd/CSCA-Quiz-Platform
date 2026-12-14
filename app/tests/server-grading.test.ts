import test from 'node:test';
import assert from 'node:assert/strict';
import { gradePractice } from '../server/grading';
import { loadConfig } from '../server/config';
import type { ContentStore } from '../server/content';

const content = {
  questions: new Map([
    ['english-q1', { options: [{ letter: 'A' }, { letter: 'B' }, { letter: 'C' }, { letter: 'D' }] }],
    ['chinese-q1', { options: ['A','B','C','D','E','F','G','H','I','J'].map(letter => ({ letter })) }],
    ['no-key', { options: [{ letter: 'A' }, { letter: 'B' }] }],
  ]),
  keys: new Map([['english-q1', { answer: 'B', source: 'source-en#page=3' }], ['chinese-q1', { answer: 'J', source: 'source-zh#page=7' }]]),
} as unknown as ContentStore;

test('source grading accepts exact A-J choices and leaves unknown keys ungraded', () => {
  const result = gradePractice(content, { 'english-q1': 'B', 'chinese-q1': 'J', 'no-key': 'A' });
  assert.deepEqual(result.summary, { total: 3, answered: 3, verified: 2, correct: 2, incorrect: 0, unanswered: 0, ungraded: 1, score: 100 });
  assert.deepEqual(result.results['no-key'], { status: 'ungraded' });
});
test('unanswered verified items affect verified score; keyless blanks remain ungraded', () => {
  const result = gradePractice(content, { 'english-q1': null, 'chinese-q1': 'A', 'no-key': null });
  assert.equal(result.results['english-q1'].status, 'unanswered');
  assert.equal(result.results['chinese-q1'].status, 'incorrect');
  assert.equal(result.summary.ungraded, 1);
  assert.equal(result.summary.correct + result.summary.incorrect + result.summary.unanswered + result.summary.ungraded, result.summary.total);
  assert.equal(result.summary.unanswered,1);
  assert.equal(result.summary.score, 0);
  assert.equal(gradePractice(content, { 'no-key': 'A' }).summary.score, null);
});
test('choices cannot transfer between variants and unknown questions are rejected', () => {
  assert.throws(() => gradePractice(content, { 'english-q1': 'J' }), /exact source question/);
  assert.throws(() => gradePractice(content, { 'unknown': 'A' }), /Unknown source question/);
  assert.throws(() => gradePractice(content, { 'english-q1': 1 }), /exact source question/);
});
test('server config cannot publish a service-role key or deploy without cloud config', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /requires Supabase/);
  assert.throws(() => loadConfig({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'sb_secret_dontpublish' }), /never a secret/);
  const jwt = `a.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.c`;
  assert.throws(() => loadConfig({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: jwt }), /publishable or anon/);
  assert.throws(() => loadConfig({ GEMINI_API_KEY: 'test-key' }), /GEMINI_MODEL/);
  assert.equal(loadConfig({}).aiEnabled, false);
});
