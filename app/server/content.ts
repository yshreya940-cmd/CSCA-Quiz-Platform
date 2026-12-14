import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { PastPaper } from '../src/types/pastPapers';
import type { ExtractedPaper, ExtractedQuestion, VerifiedAnswer } from '../src/types/extractedQuestions';

export interface SourceQuestion extends ExtractedQuestion {
  paperId: string;
  variantId: string;
  subject: string;
  module: string | null;
  paperTitle: string;
  language: string;
}

export function loadContent(root: string) {
  const read = (name: string) => JSON.parse(fs.readFileSync(path.join(root, 'src/data', name), 'utf8'));
  const catalog = read('pastPapers.json');
  const extracted = read('extractedQuestions.json');
  const suppliedKeys: Record<string, Record<string, VerifiedAnswer>> = JSON.parse(fs.readFileSync(path.join(root, 'server/data/pastPaperAnswerKeys.json'), 'utf8'));
  const papers: PastPaper[] = catalog.papers ?? catalog;
  const extractedPapers: ExtractedPaper[] = extracted.papers;
  const questions = new Map<string, SourceQuestion>();
  const keys = new Map<string, VerifiedAnswer>();
  for (const source of extractedPapers) {
    const paper = papers.find(p => p.id === source.paperId);
    const variant = paper?.variants.find(v => v.id === source.variantId);
    if (!paper || !variant || variant.practiceUnavailable) continue;
    const printed = (q: ExtractedQuestion) => String((q as ExtractedQuestion & { printedNumber?: string }).printedNumber ?? q.number);
    const numberCounts = new Map<string, number>();
    for (const q of source.questions) numberCounts.set(printed(q), (numberCounts.get(printed(q)) ?? 0) + 1);
    for (const q of source.questions) {
      if (questions.has(q.id)) throw new Error(`Duplicate source question ID: ${q.id}`);
      const labels = q.options.map(o => o.letter);
      if (!q.id || !Number.isInteger(q.number) || labels.length < 2 || new Set(labels).size !== labels.length || labels.some(l => !/^[A-J]$/.test(l))) {
        throw new Error(`Invalid source question/options: ${q.id}`);
      }
      questions.set(q.id, { ...q, paperId: paper.id, variantId: variant.id, subject: paper.subject, module: null, paperTitle: paper.title, language: variant.language });
      const key = suppliedKeys[variant.id]?.[String(q.number)];
      // A printed number can occur twice in an original paper. A number-only
      // answer table cannot establish which occurrence its answer belongs to.
      if (numberCounts.get(printed(q)) === 1 && key && (!key.appliesToQuestionId || key.appliesToQuestionId === q.id) && labels.includes(key.answer) && key.source) keys.set(q.id, key);
    }
  }
  const publicCatalog = { papers, extractedPapers };
  const revision = crypto.createHash('sha256').update(JSON.stringify(publicCatalog)).digest('hex');
  return { papers, extractedPapers, questions, keys, publicCatalog, revision };
}

export type ContentStore = ReturnType<typeof loadContent>;
