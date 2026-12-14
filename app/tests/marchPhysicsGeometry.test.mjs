import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const data = JSON.parse(fs.readFileSync(new URL('../src/data/extractedQuestions.json', import.meta.url), 'utf8'));
const entry = data.papers.find(paper => paper.variantId === '2026-03-physics-paper-1');
const byNumber = new Map(entry.questions.map(question => [question.number, question]));
const sourceLines = JSON.parse(fs.readFileSync(new URL('./fixtures/marchPhysicsSourceLines.json', import.meta.url), 'utf8')).lines;

// Independently checked against original PDF page images and embedded bitmap
// boundaries, in PDF points from the top-left. These are source constraints,
// not inferred from option-letter presence or the rendered UI.
const figures = {
  7: [2, [90, 140, 260, 225]], 9: [2, [89.88, 497, 401.64, 637.08]],
  12: [3, [90, 103, 315, 209]], 29: [6, [90, 465, 340, 596]],
  33: [7, [90, 330, 275, 438]], 34: [7, [90, 637, 320, 747]],
  40: [9, [90, 405, 300, 535]], 46: [10, [90, 465, 340, 542]],
};
const bitmapBlocks = {
  7: [2, [89.88, 120.6, 504.6, 256.32]], 9: [2, [89.88, 475.92, 401.64, 637.08]],
  12: [3, [89.88, 73.08, 476.76, 257.04]], 16: [3, [89.88, 675, 484.44, 741.84]],
  29: [6, [89.88, 417.6, 501.6, 635.76]], 33: [7, [89.88, 281.64, 468.6, 485.64]],
  34: [7, [89.88, 616.08, 392.88, 790.08]], 40: [9, [89.88, 370.56, 469.2, 581.04]],
  46: [10, [89.88, 416.16, 477, 600.6]],
};
const overlap = (a, b) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) + 0.01 && Math.min(a[3], b[3]) > Math.max(a[1], b[1]) + 0.01;

test('every original English Physics figure belongs only to its matching source question', () => {
  for (const [number, [page, bbox]] of Object.entries(figures)) {
    const question = byNumber.get(Number(number));
    assert.ok(question.stemImages.some(image => image.page === page && image.bbox.join(',') === bbox.join(',')), `Q${number} is missing its exact original diagram region`);
  }
  for (const [number, [page, bitmap]] of Object.entries(bitmapBlocks)) {
    for (const question of entry.questions) for (const image of question.stemImages) {
      if (image.page !== page || !overlap(image.bbox, bitmap)) continue;
      const expected = figures[number];
      assert.equal(question.number, Number(number), `Q${question.number} includes the bitmap for Q${number}`);
      assert.ok(expected, 'The Q16 duplicate Chinese text/options is not a diagram');
      assert.deepEqual(image.bbox, expected[1], `Q${number} includes duplicate Chinese stems/options or marked answers`);
    }
  }
});

test('page-bottom source choices remain visibly inside the actual crop geometry', () => {
  for (const [number, page, lastOptionBottom] of [[11, 2, 829.861], [30, 6, 827.135], [34, 7, 835.79], [48, 10, 835.473]]) {
    assert.ok(byNumber.get(number).stemImages.some(image => image.page === page && image.bbox[3] > lastOptionBottom), `Q${number} clips source option ink ending at ${lastOptionBottom}pt`);
  }
  assert.deepEqual(byNumber.get(11).sourcePages, [2], 'Q11 must not contain Q12 on page3');
  assert.ok(byNumber.get(34).stemImages.some(image => image.page === 8 && image.bbox[1] <= 72.95 && image.bbox[3] >= 93.59), 'Q34 must preserve its C/D continuation on page8');
  assert.deepEqual(byNumber.get(40).options.map(option => option.letter), ['A', 'B', 'C', 'E']);
});

test('reviewed source images have versioned content-addressed URLs', () => {
  for (const question of entry.questions) for (const image of question.stemImages) {
    assert.match(image.url, /\/source-review-v2\/q\d+-stem-\d+-[a-f0-9]{12}\.webp$/);
    assert.ok(fs.statSync(new URL(`../public${image.url}`, import.meta.url)).size > 0);
  }
});

test('every native English line belongs completely to the correct question crop', () => {
  const crops = entry.questions.flatMap(question => question.stemImages.map(image => ({ question: question.number, ...image })));
  for (const line of sourceLines) {
    const b = line.bbox;
    const owners = new Set(crops.filter(image => image.page === line.page &&
      image.bbox[0] <= b[0] + .02 && image.bbox[1] <= b[1] + .02 &&
      image.bbox[2] >= b[2] - .02 && image.bbox[3] >= b[3] - .02).map(image => image.question));
    assert.deepEqual([...owners], [line.ownerQuestion], `Source page${line.page} line${b.join(',')} is clipped or assigned to the wrong question`);
  }
});
