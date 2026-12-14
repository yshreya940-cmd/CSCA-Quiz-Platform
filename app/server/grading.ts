import type { ContentStore } from './content';
import { ApiError } from './supabase';

export function gradePractice(content: ContentStore, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'Answers must be a question-ID map.');
  const entries = Object.entries(value);
  if (entries.length < 1 || entries.length > 100) throw new ApiError(400, 'Submit between 1 and 100 source questions, including null for unanswered questions.');
  const results: Record<string, { status: string; correctAnswer?: string; source?: string; notes?: string }> = {};
  const summary = { total: entries.length, answered: 0, verified: 0, correct: 0, incorrect: 0, unanswered: 0, ungraded: 0, score: null as number | null };
  for (const [id, choice] of entries) {
    const question = content.questions.get(id);
    if (!question) throw new ApiError(400, 'Unknown source question.');
    if (choice !== null && (typeof choice !== 'string' || !question.options.some(o => o.letter === choice))) throw new ApiError(400, 'Selected choice is not an option of this exact source question.');
    if (choice !== null) summary.answered += 1;
    const key = content.keys.get(id);
    if (!key) {
      summary.ungraded += 1;
      results[id] = { status: 'ungraded' };
      continue;
    }
    summary.verified += 1;
    const status = choice === null ? 'unanswered' : choice === key.answer ? 'correct' : 'incorrect';
    if (status === 'unanswered') summary.unanswered += 1;
    if (status === 'correct') summary.correct += 1;
    if (status === 'incorrect') summary.incorrect += 1;
    results[id] = { status, correctAnswer: key.answer, source: key.source, ...(key.notes ? { notes: key.notes } : {}) };
  }
  if (summary.verified) summary.score = Math.round(summary.correct * 10000 / summary.verified) / 100;
  return { results, summary };
}
