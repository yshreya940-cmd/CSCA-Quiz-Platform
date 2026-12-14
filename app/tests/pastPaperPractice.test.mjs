import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAttemptPatch, formatTime, getQuestionNumbers, isPaperAttempt, loadPaperAttempts, remainingSeconds } from '../src/utils/pastPaperPractice.ts';

test('answer sheet preserves missing question numbers and variant numbering', () => {
  const paper = { questionCount: 48, questionNumbers: [1, 3, 7, 48] };
  assert.deepEqual(getQuestionNumbers(paper, {}), [1, 3, 7, 48]);
  assert.deepEqual(getQuestionNumbers(paper, { questionNumbers: [2, 5, 9] }), [2, 5, 9]);
  assert.deepEqual(getQuestionNumbers(paper, { questionNumbers: [] }), []);
  assert.deepEqual(getQuestionNumbers({ questionCount: null }, {}), []);
});

test('timed practice uses a wall clock deadline and never goes negative', () => {
  const start = 1_000_000;
  const deadline = start + 60 * 60 * 1000;
  assert.equal(remainingSeconds(deadline, start), 3600);
  assert.equal(remainingSeconds(deadline, start + 15 * 60 * 1000), 2700);
  assert.equal(remainingSeconds(deadline, deadline - 1), 1);
  assert.equal(remainingSeconds(deadline, deadline + 120_000), 0);
  assert.equal(formatTime(5400), '90:00');
  assert.equal(formatTime(59), '00:59');
});

test('saved attempts accept extended printed options and reject corrupt data', () => {
  const attempt = { id: 'attempt', paperId: 'paper', variantId: 'en', startedAt: 1, deadline: null,
    completedAt: null, answers: { 'en-q1': 'A', 'en-q80': 'J' }, flagged: ['en-q80'], selectedQuestion: 'en-q80', page: 2 };
  assert.equal(isPaperAttempt(attempt), true);
  assert.equal(isPaperAttempt({ ...attempt, answers: { 'en-q1': 'K' } }), false);
  assert.equal(isPaperAttempt({ ...attempt, page: -1 }), false);
  assert.equal(isPaperAttempt({ ...attempt, flagged: 'bad' }), false);
  globalThis.localStorage = { getItem: () => JSON.stringify([attempt, { broken: true }]) };
  assert.deepEqual(loadPaperAttempts(), [attempt]);
  globalThis.localStorage = { getItem: () => '{broken' };
  assert.deepEqual(loadPaperAttempts(), []);
});

test('late answers cannot slip through while a background timer tick is delayed', () => {
  const attempt = { id: 'timed', deadline: 1000, completedAt: null, answers: { 1: 'A' }, flagged: [], page: 1, selectedQuestion: 'en-q1' };
  const expired = applyAttemptPatch(attempt, { answers: { 1: 'B' } }, 1001);
  assert.deepEqual(expired.answers, { 1: 'A' });
  assert.equal(expired.completedAt, 1000);
  const reviewing = applyAttemptPatch(expired, { page: 2 }, 2000);
  assert.equal(reviewing.page, 2);
  assert.deepEqual(applyAttemptPatch(reviewing, { answers: { 1: 'D' } }, 3000).answers, { 1: 'A' });
});
