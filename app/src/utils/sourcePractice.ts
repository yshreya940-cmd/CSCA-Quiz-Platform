import type { Language, Subject } from '../types/csca';
import type { ExtractedPaper, ExtractedQuestion } from '../types/extractedQuestions';
import type { PaperAttempt, PaperDocument, PastPaper } from '../types/pastPapers';
import { extractionAvailability } from './extractionAvailability.ts';

export interface SourcePracticeRequest {
  id: string;
  mode: 'mock' | 'daily' | 'topic' | 'mistake';
  subject: Subject | 'All';
  variantId?: string;
  questionIds?: string[];
  moduleTitle?: string;
  count?: number;
  timeLimitSeconds?: number;
}

export interface SourceSelection {
  paper: PastPaper;
  variant: PaperDocument;
  questions: ExtractedQuestion[];
  topicUnmapped: boolean;
}

export interface CreateSourceAttemptInput {
  paper: PastPaper;
  variant: PaperDocument;
  questions: ExtractedQuestion[];
  mode: SourcePracticeRequest['mode'];
  timeLimitSeconds?: number;
  moduleTitle?: string;
}

function seedFrom(value: string): number {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function selectSourcePractice(request: SourcePracticeRequest, papers: PastPaper[], entries: ExtractedPaper[], lang: Language, day = new Date().toISOString().slice(0, 10)): SourceSelection | null {
  const byVariant = new Map(entries.map(entry => [entry.variantId, entry]));
  const choices = papers.filter(paper => request.subject === 'All' || paper.subject === request.subject).flatMap(paper => {
    const ready = paper.variants.filter(variant => extractionAvailability(paper, variant, byVariant.get(variant.id)).ready);
    const preferred = ready.filter(variant => variant.language === lang || variant.language === 'bilingual');
    return (request.variantId ? ready.filter(variant => variant.id === request.variantId) : preferred.length ? preferred : ready.slice(0, 1)).map(variant => ({ paper, variant }));
  });
  if (!choices.length) return null;
  const seed = seedFrom(request.mode === 'daily' ? `${day}:${request.subject}` : request.id);
  const chosen = choices[seed % choices.length];
  const original = byVariant.get(chosen.variant.id)!.questions;
  let questions = original;
  if (request.questionIds) {
    // An explicit retry must resolve every requested printed number in this
    // exact source version. Never substitute a different paper or renumber it.
    if (new Set(request.questionIds).size !== request.questionIds.length || request.questionIds.some(id => !original.some(question => question.id === id))) return null;
    const wanted = new Set(request.questionIds);
    questions = original.filter(question => wanted.has(question.id));
  } else if (request.count && request.count < original.length) {
    const ranked = original.map(question => ({ question, rank: seedFrom(`${seed}:${question.id}`) })).sort((a, b) => a.rank - b.rank).slice(0, Math.max(1, Math.floor(request.count)));
    const ids = new Set(ranked.map(item => item.question.id));
    // Keep the printed order even when practising a smaller selection.
    questions = original.filter(question => ids.has(question.id));
  }
  return questions.length ? { ...chosen, questions, topicUnmapped: Boolean(request.moduleTitle) } : null;
}

export function questionsForAttempt(attempt: PaperAttempt, entry?: ExtractedPaper): ExtractedQuestion[] {
  const source = attempt.sourceQuestions ?? entry?.questions ?? [];
  if (!attempt.questionIds) return source;
  if (new Set(attempt.questionIds).size !== attempt.questionIds.length) return [];
  const requested = new Set(attempt.questionIds);
  if (attempt.questionIds.some(id => !source.some(question => question.id === id))) return [];
  return source.filter(question => requested.has(question.id));
}
