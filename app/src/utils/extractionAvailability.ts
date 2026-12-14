import type { ExtractedPaper } from '../types/extractedQuestions';
import type { PaperDocument, PastPaper } from '../types/pastPapers';
import { getQuestionNumbers } from './pastPaperPractice.ts';

export function extractionAvailability(paper: PastPaper, variant: PaperDocument, entry?: ExtractedPaper) {
  const expected = getQuestionNumbers(paper, variant);
  const sourceMissing = entry?.unavailableQuestions?.filter(item => item.status === 'source-missing') ?? [];
  const missingFromSource = new Set(sourceMissing.map(item => item.number));
  const questions = entry?.questions ?? [];
  const extracted = new Set(questions.map(question => question.number));
  const missing = expected.filter(number => !extracted.has(number) && !missingFromSource.has(number));
  const invalid = new Set(expected).size !== expected.length || questions.some(question => !expected.includes(question.number) ||
    question.options.length < 2 || new Set(question.options.map(option => option.letter)).size !== question.options.length ||
    question.options.some(option => !/^[A-J]$/.test(option.letter)) ||
    !(question.stemText?.trim() || question.stemImages.length || question.contextText?.trim() || question.contextImages?.length));
  return {
    ready: !paper.practiceUnavailable && !variant.practiceUnavailable && questions.length > 0 &&
      extracted.size === questions.length && missing.length === 0 && !invalid,
    missing, sourceMissing,
  };
}
