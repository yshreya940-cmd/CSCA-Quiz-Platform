import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const entries = JSON.parse(fs.readFileSync(new URL('../src/data/extractedQuestions.json', import.meta.url), 'utf8')).papers;

// Actual rendered source ink bounds, independently checked against the PDF.
// Font metadata alone gave false positives in other documents, so these five
// checks protect the real formula/option ink that was previously cut off.
const cases = [
  ['2026-01-mathematics-paper-2', 6, 1, 808.97],
  ['2026-01-mathematics-paper-2', 28, 5, 806.97],
  ['2025-12-chemistry-paper-1', 9, 1, 815.50],
  ['2025-12-chemistry-paper-1', 21, 3, 815.50],
  ['2025-12-chemistry-paper-1', 48, 9, 810.30],
];

test('verified edge-of-page source options/formulas retain their actual rendered ink', () => {
  for (const [variantId, number, page, inkBottom] of cases) {
    const question = entries.find(entry => entry.variantId === variantId)?.questions.find(question => question.number === number);
    assert.ok(question, `${variantId} Q${number}`);
    assert.ok(question.stemImages.some(image => image.page === page && image.bbox[3] > inkBottom + 2), `${question.id} clips original ink ending at ${inkBottom}pt`);
    assert.deepEqual(question.options.map(option => option.letter), ['A', 'B', 'C', 'D']);
    for (const image of question.stemImages) {
      assert.match(image.url, /\/footer-source-v2\/.*-[a-f0-9]{12}\.webp$/);
      assert.ok(fs.statSync(new URL(`../public${image.url}`, import.meta.url)).size > 0);
    }
  }
});
