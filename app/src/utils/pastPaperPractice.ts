import type { PaperAttempt, PaperDocument, PastPaper } from '../types/pastPapers';

export const PAPER_ATTEMPTS_KEY = 'csca-past-paper-attempts-v1';

export function getQuestionNumbers(paper: PastPaper, variant: PaperDocument): number[] {
  const supplied = variant.questionNumbers ?? paper.questionNumbers;
  if (supplied) return supplied.filter(n => Number.isInteger(n) && n > 0);
  const count = variant.questionCount ?? paper.questionCount;
  return count ? Array.from({ length: count }, (_, index) => index + 1) : [];
}

export function remainingSeconds(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60).toString().padStart(2, '0')}:${(safe % 60).toString().padStart(2, '0')}`;
}

export function applyAttemptPatch(attempt: PaperAttempt, patch: Partial<PaperAttempt>, now: number): PaperAttempt {
  if (!attempt.completedAt && attempt.deadline !== null && now >= attempt.deadline) {
    return { ...attempt, completedAt: attempt.deadline,
      page: patch.page ?? attempt.page,
      selectedQuestion: patch.selectedQuestion ?? attempt.selectedQuestion };
  }
  if (attempt.completedAt && (patch.answers !== undefined || patch.flagged !== undefined)) return attempt;
  return { ...attempt, ...patch };
}

export function isPaperAttempt(value: unknown): value is PaperAttempt {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<PaperAttempt>;
  return typeof item.id === 'string' && typeof item.paperId === 'string' &&
    typeof item.variantId === 'string' && Number.isFinite(item.startedAt) &&
    (item.deadline === null || Number.isFinite(item.deadline)) &&
    (item.completedAt === null || Number.isFinite(item.completedAt)) &&
    !!item.answers && typeof item.answers === 'object' && !Array.isArray(item.answers) &&
    Object.entries(item.answers).every(([number, answer]) => number.startsWith(`${item.variantId}-q`) && typeof answer === 'string' && /^[A-J]$/.test(answer)) &&
    Array.isArray(item.flagged) && item.flagged.every(id => typeof id === 'string' && id.startsWith(`${item.variantId}-q`)) &&
    (item.questionIds === undefined || (Array.isArray(item.questionIds) && item.questionIds.length > 0 &&
      item.questionIds.every(id => typeof id === 'string' && id.startsWith(`${item.variantId}-q`)) && new Set(item.questionIds).size === item.questionIds.length)) &&
    (item.mode === undefined || ['mock', 'daily', 'topic', 'mistake'].includes(item.mode)) &&
    typeof item.selectedQuestion === 'string' && item.selectedQuestion.startsWith(`${item.variantId}-q`) && Number.isInteger(item.page) && item.page! > 0;
}

export function loadPaperAttempts(): PaperAttempt[] {
  try {
    const value = JSON.parse(localStorage.getItem(PAPER_ATTEMPTS_KEY) || '[]');
    return Array.isArray(value) ? value.filter(isPaperAttempt) : [];
  } catch {
    return [];
  }
}
