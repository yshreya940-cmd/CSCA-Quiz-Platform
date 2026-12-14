import test from 'node:test';
import assert from 'node:assert/strict';
import { extractionAvailability } from '../src/utils/extractionAvailability.ts';

const paper = { questionNumbers: [1, 3, 4], questionCount: 3 };
const variant = { id: 'original' };
const question = number => ({ id: `q${number}`, number, stemImages: [{ url: '/q.webp' }], options: [{ letter: 'A' }, { letter: 'B' }] });

test('missing extraction cannot silently become a shorter paper', () => {
  const result = extractionAvailability(paper, variant, { questions: [question(1), question(4)] });
  assert.equal(result.ready, false);
  assert.deepEqual(result.missing, [3]);
});

test('a confirmed blank original is disclosed while usable questions remain in original numbering', () => {
  const result = extractionAvailability(paper, variant, { questions: [question(1), question(4)],
    unavailableQuestions: [{ number: 3, status: 'source-missing', reason: 'Original contains only its number.' }] });
  assert.equal(result.ready, true);
  assert.equal(result.sourceMissing[0].number, 3);
});

test('duplicate questions, bad option labels, and disabled source copies remain unavailable', () => {
  assert.equal(extractionAvailability(paper, variant, { questions: [question(1), question(3), question(4), question(4)] }).ready, false);
  assert.equal(extractionAvailability(paper, variant, { questions: [question(1), question(3), { ...question(4), options: [{ letter: 'K' }, { letter: 'B' }] }] }).ready, false);
  assert.equal(extractionAvailability(paper, { ...variant, practiceUnavailable: true }, { questions: [question(1), question(3), question(4)] }).ready, false);
});
