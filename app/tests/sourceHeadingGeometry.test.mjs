import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

const read = name => JSON.parse(fs.readFileSync(new URL(name, import.meta.url), 'utf8'));
const papers = read('../src/data/extractedQuestions.json').papers;
// Independent source-PDF line bounds, including OCR for scanned pages.
const headings = read('./fixtures/sourceSectionHeadings.json');
const approved = read('./fixtures/approvedQuestionSemantics.json');
const supplement = read('./fixtures/aprilPhysicsPracticeSupplement.json');

test('every published crop excludes following section headings and worked answers', () => {
  const failures = [];
  let checked = 0;
  for (const paper of papers) {
    assert.ok(headings[paper.variantId], `Missing source evidence for ${paper.variantId}`);
    for (const q of paper.questions) {
      const images = [
        ...q.stemImages.map(image => ['stem', image]),
        ...(q.contextImages ?? []).map(image => ['context', image]),
        ...q.options.flatMap(option => (option.images ?? []).map(image => ['option', image])),
      ];
      for (const [role, image] of images) {
        checked++;
        for (const mark of headings[paper.variantId]) {
          if (mark.page !== image.page) continue;
          const [x0, y0, x1, y1] = image.bbox;
          const [a, b, c, d] = mark.bbox;
          if (Math.min(x1, c) - Math.max(x0, a) <= 3 || Math.min(y1, d) - Math.max(y0, b) <= 1) continue;
          if (role !== 'option' && mark.kind === 'group-heading' && mark.range[0] <= q.number && q.number <= mark.range[1]) continue;
          if (role !== 'option' && mark.kind === 'section-heading' && b < y0 + 12) continue;
          failures.push(`${q.id} ${role}: ${mark.text}`);
        }
      }
    }
  }
  assert.equal(checked, 4163);
  assert.deepEqual(failures, []);
});

test('crop cleanup preserves every approved question, number and answer-choice label/text', () => {
  assert.deepEqual(papers.map(p => p.variantId).sort(), Object.keys(approved).sort());
  for (const paper of papers) {
    // The owner explicitly requested added choices for one incomplete source.
    // Restore that original record only for this immutable baseline comparison.
    const original = paper.questions.map(q => q.id === supplement.practiceQuestionId ? supplement.originalQuestion : q);
    const semantic = original.map(q => ({
      id: q.id, number: q.number, printedNumber: q.printedNumber,
      stemText: q.stemText, contextText: q.contextText,
      optionsIncludedInStem: q.optionsIncludedInStem,
      options: q.options.map(o => ({letter: o.letter, text: o.text})),
    }));
    assert.equal(createHash('sha256').update(JSON.stringify(semantic)).digest('hex'), approved[paper.variantId], paper.variantId);
  }
});

test('corrected assets have immutable content hashes and Q1 option D ends before the next group', () => {
  let corrected = 0;
  for (const paper of papers) for (const q of paper.questions) {
    const images = [...q.stemImages, ...(q.contextImages ?? []), ...q.options.flatMap(o => o.images ?? [])];
    for (const image of images) {
      if (!image.url.includes('/heading-cleanup-v1/')) continue;
      const data = fs.readFileSync(new URL(`../public${image.url}`, import.meta.url));
      assert.ok(image.url.endsWith(`-${createHash('sha256').update(data).digest('hex').slice(0, 12)}.webp`));
      corrected++;
    }
    assert.deepEqual(q.sourcePages, [...new Set(images.map(image => image.page))].sort((a, b) => a - b), q.id);
  }
  assert.equal(corrected, 46);
  const q = papers.find(p => p.variantId === '2026-06-chinese-humanities-paper-1').questions[0];
  const image = q.options.find(o => o.letter === 'D').images[0];
  const next = headings['2026-06-chinese-humanities-paper-1'].find(h => h.range?.[0] === 2 && h.range[1] === 5);
  assert.ok(image.bbox[3] < next.bbox[1]);
  assert.ok(image.bbox[3] > 407, 'The original D. 答应 ink must remain intact');
});
