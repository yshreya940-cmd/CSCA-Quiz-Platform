import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { extractionAvailability } from '../src/utils/extractionAvailability.ts';

const root = new URL('../', import.meta.url);
const read = name => JSON.parse(fs.readFileSync(new URL(name, root), 'utf8'));
const catalog = read('src/data/pastPapers.json');
const entries = read('src/data/extractedQuestions.json').papers;
const keys = read('server/data/pastPaperAnswerKeys.json');
const byVariant = new Map(entries.map(entry => [entry.variantId, entry]));

test('every usable supplied copy has a complete, explicitly accounted-for extraction', () => {
  const failures = [];
  for (const paper of catalog.papers) for (const variant of paper.variants) {
    if (paper.practiceUnavailable || variant.practiceUnavailable) continue;
    const status = extractionAvailability(paper, variant, byVariant.get(variant.id));
    if (!status.ready) failures.push(`${variant.id}: missing ${status.missing.join(',') || 'invalid question data'}`);
  }
  assert.deepEqual(failures, []);
});

test('all question and option assets exist and none refer to the whole PDF', () => {
  let count = 0;
  for (const entry of entries) for (const question of entry.questions) {
    for (const image of [...question.stemImages, ...(question.contextImages ?? []), ...question.options.flatMap(option => option.images ?? [])]) {
      assert.match(image.url, /^\/extracted-questions\/.*\.(webp|png)$/);
      assert.ok(image.width > 0 && image.height > 0, image.url);
      assert.ok(fs.statSync(new URL(`public${image.url}`, root)).size > 0, image.url);
      count++;
    }
    if (!question.optionsIncludedInStem) for (const option of question.options) {
      assert.ok(option.text?.trim() || option.images?.length, `${question.id}: option ${option.letter} has no content`);
    }
  }
  assert.ok(count > 100);
});

test('scientific options contain only their printed choices and verified keys remain selectable', () => {
  const failures = [];
  for (const entry of entries) {
    const paper = catalog.papers.find(paper => paper.id === entry.paperId);
    for (const question of entry.questions) {
      const choices = question.options.map(option => option.letter);
      if (paper.subject !== 'Professional Chinese') {
        const expected = entry.variantId === '2026-03-physics-paper-1' && question.number === 40 ? ['A', 'B', 'C', 'E'] : entry.variantId.startsWith('2026-03-chemistry-paper-') && question.number === 46 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
        if (choices.join('') !== expected.join('')) failures.push(`${question.id}: choices ${choices.join('')}`);
      }
      const key = keys[entry.variantId]?.[question.number];
      if (key && !choices.includes(key.answer)) failures.push(`${question.id}: supplied answer ${key.answer} absent`);
    }
  }
  assert.deepEqual(failures, []);
});
