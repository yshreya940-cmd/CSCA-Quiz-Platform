import test from 'node:test';
import assert from 'node:assert/strict';
import { selectSourcePractice, questionsForAttempt } from '../src/utils/sourcePractice.ts';

const questions = [1, 3, 7, 48].map(number => ({ id: `source-en-q${number}`, number, stemImages: [{ url: `/source-q${number}.webp` }], options: ['A', 'B', 'C', 'D'].map(letter => ({ letter })), optionsIncludedInStem: true, sourcePages: [1] }));
const variant = { id: 'source-en', language: 'en', questionNumbers: [1, 3, 7, 48] };
const paper = { id: 'source', subject: 'Mathematics', variants: [variant], questionNumbers: [1, 3, 7, 48] };
const entry = { paperId: paper.id, variantId: variant.id, questions };

test('drills retain exact source objects, options and printed numbers without cloning', () => {
  const result = selectSourcePractice({ id: 'daily', mode: 'daily', subject: 'Mathematics', count: 10 }, [paper], [entry], 'en', '2026-10-26');
  assert.equal(result.variant, variant);
  assert.deepEqual(result.questions, questions);
  assert.equal(new Set(result.questions.map(question => question.id)).size, 4);
  result.questions.forEach(question => assert.equal(question, questions.find(item => item.id === question.id)));
});

test('daily selection is stable and a smaller selection preserves original ordering', () => {
  const request = { id: 'a', mode: 'daily', subject: 'Mathematics', count: 2 };
  const a = selectSourcePractice(request, [paper], [entry], 'en', '2026-10-26');
  const b = selectSourcePractice({ ...request, id: 'b' }, [paper], [entry], 'en', '2026-10-26');
  assert.deepEqual(a.questions, b.questions);
  assert.equal(a.questions.length, 2);
  assert.deepEqual(a.questions.map(question => question.number), [...a.questions.map(question => question.number)].sort((x, y) => x - y));
});

test('source retry fails closed rather than replacing missing or duplicate printed labels', () => {
  const request = { id: 'retry', mode: 'mistake', subject: 'Mathematics', variantId: 'source-en', questionIds: ['source-en-q3', 'source-en-q48'] };
  assert.deepEqual(selectSourcePractice(request, [paper], [entry], 'en').questions, [questions[1], questions[3]]);
  assert.equal(selectSourcePractice({ ...request, questionIds: ['source-en-q2'] }, [paper], [entry], 'en'), null);
  assert.equal(selectSourcePractice({ ...request, questionIds: ['source-en-q3', 'source-en-q3'] }, [paper], [entry], 'en'), null);
  assert.equal(selectSourcePractice({ ...request, variantId: 'different-source' }, [paper], [entry], 'en'), null);
  assert.deepEqual(questionsForAttempt({ questionIds: ['source-en-q3', 'source-en-q48'] }, entry), [questions[1], questions[3]]);
});

test('topic metadata is not invented and unavailable sources never feed a mode', () => {
  const result = selectSourcePractice({ id: 'topic', mode: 'topic', subject: 'Mathematics', moduleTitle: 'Functions' }, [paper], [entry], 'en');
  assert.equal(result.topicUnmapped, true);
  assert.equal(selectSourcePractice({ id: 'bad', mode: 'daily', subject: 'Mathematics' }, [{ ...paper, practiceUnavailable: true }], [entry], 'en'), null);
});

test('duplicate printed labels remain distinct source slots selected by exact ID', () => {
  const duplicateLabels = [{ ...questions[0], printedNumber: '2' }, { ...questions[1], printedNumber: '2' }];
  const duplicatedEntry = { ...entry, questions: duplicateLabels };
  const duplicatedVariant = { ...variant, questionNumbers: [1, 3] };
  const duplicatedPaper = { ...paper, variants: [duplicatedVariant], questionNumbers: [1, 3] };
  const chosen = selectSourcePractice({ id: 'both', mode: 'topic', subject: 'Mathematics', variantId: variant.id, questionIds: duplicateLabels.map(question => question.id) }, [duplicatedPaper], [duplicatedEntry], 'en');
  assert.equal(chosen.questions.length, 2);
  assert.deepEqual(chosen.questions.map(question => question.printedNumber), ['2', '2']);
  assert.equal(new Set(chosen.questions.map(question => question.id)).size, 2);
});
