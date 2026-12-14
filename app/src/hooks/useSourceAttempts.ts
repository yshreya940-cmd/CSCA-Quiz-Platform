import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { apiRequest, ApiError } from '../services/api';
import { sourceByVariant, sourcePapers } from '../utils/sourceCatalog';
import { isPaperAttempt } from '../utils/pastPaperPractice';
import type { CreateSourceAttemptInput } from '../utils/sourcePractice';
import type { ExtractedQuestion } from '../types/extractedQuestions';
import type { PaperAttempt, SourceGradeResponse, SourceGradeResult } from '../types/pastPapers';

export const GUEST_ATTEMPTS_KEY = 'csca-past-paper-attempts-v2';

type RequestOptions = { method?: string; body?: unknown; signal?: AbortSignal; authenticated?: boolean };
type Request = <T>(path: string, options?: RequestOptions) => Promise<T>;
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
type Snapshot = { scope: string; attempts: PaperAttempt[]; loading: boolean; error: string | null };
type Delta = { answers: Record<string, string | null>; flags: Record<string, boolean>; selectedQuestion?: string; page?: number };
type Entry = { attempt: PaperAttempt; version: number; pending: Delta[]; flush?: Promise<void>; finishing?: Promise<PaperAttempt>; locked: boolean; page: number; moduleTitle?: string };
type StoreOptions = { scope: string; cloud: boolean; request?: Request; storage?: StorageLike; now?: () => number; randomId?: () => string; isCurrent?: () => boolean };
const object = (value: unknown): value is Record<string, any> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const message = (error: unknown) => error instanceof Error ? error.message : 'Practice progress could not be saved. Please try again.';
const modeFromServer = (mode: unknown): PaperAttempt['mode'] => mode === 'paper' ? 'mock' : mode === 'daily' || mode === 'mistake' ? mode : 'topic';

function questionsFor(attempt: PaperAttempt): ExtractedQuestion[] {
  const source = attempt.sourceQuestions ?? sourceByVariant.get(attempt.variantId)?.questions ?? [];
  const ids = attempt.questionIds ?? source.map(question => question.id);
  const map = new Map(source.map(question => [question.id, question]));
  return ids.flatMap(id => map.has(id) ? [map.get(id)!] : []);
}

/** Validate a response against this exact question/choice set, never printed labels. */
export function validateSourceGrade(value: unknown, attempt: PaperAttempt): SourceGradeResponse {
  if (!object(value) || !object(value.results) || !object(value.summary)) throw new Error('The grading response could not be verified. Please retry review.');
  const questions = questionsFor(attempt);
  const ids = questions.map(question => question.id);
  if (!ids.length || Object.keys(value.results).length !== ids.length) throw new Error('The grading response does not match this source practice.');
  let verified = 0, correct = 0, incorrect = 0, answered = 0;
  const results: Record<string, SourceGradeResult> = {};
  for (const question of questions) {
    const result = value.results[question.id];
    const answer = attempt.answers[question.id];
    if (!object(result) || !['correct', 'incorrect', 'unanswered', 'ungraded'].includes(result.status)) throw new Error('A source result is incomplete. Please retry review.');
    if (answer) answered++;
    if (result.status === 'ungraded') {
      results[question.id] = { status: 'ungraded' };
      continue;
    }
    if (typeof result.correctAnswer !== 'string' || !question.options.some(option => option.letter === result.correctAnswer)) throw new Error('The supplied answer is not an option of this exact source question.');
    if (typeof result.source !== 'string' || !result.source.trim()) throw new Error('The answer source could not be verified. Please retry review.');
    const expected = !answer ? 'unanswered' : answer === result.correctAnswer ? 'correct' : 'incorrect';
    if (result.status !== expected) throw new Error('The grading response does not match the saved answers.');
    verified++;
    if (expected === 'correct') correct++;
    if (expected === 'incorrect') incorrect++;
    results[question.id] = { status: expected, correctAnswer: result.correctAnswer,
      ...(typeof result.source === 'string' ? { source: result.source } : {}),
      ...(typeof result.notes === 'string' ? { notes: result.notes } : {}) };
  }
  const expected = { total: ids.length, answered, verified, correct, incorrect, unanswered: verified - correct - incorrect, ungraded: ids.length - verified,
    score: verified ? Math.round(correct * 10000 / verified) / 100 : null };
  for (const [key, count] of Object.entries(expected)) {
    if (value.summary[key] !== count) throw new Error('The grading totals do not match the source questions.');
  }
  return { results, summary: expected };
}

/** Convert the server's immutable session snapshots into the existing native UI. */
export function adaptCloudAttempt(value: unknown): { attempt: PaperAttempt; version: number } {
  if (!object(value) || typeof value.id !== 'string' || !Array.isArray(value.items) || !value.items.length ||
      !Number.isInteger(value.version) || value.version < 1 || !Number.isFinite(value.startedAt) ||
      !(value.deadline === null || Number.isFinite(value.deadline)) ||
      !(value.completedAt === null || Number.isFinite(value.completedAt)) ||
      !['in_progress', 'submitted', 'expired'].includes(value.status) ||
      !['paper', 'practice', 'topic', 'daily', 'mistake'].includes(value.mode) || value.startedAt < 0 ||
      (value.deadline !== null && value.deadline <= value.startedAt) ||
      (value.completedAt !== null && value.completedAt < value.startedAt)) throw new Error('A saved cloud attempt is incomplete.');
  const items = [...value.items].sort((a, b) => a.position - b.position);
  const variantId = value.variantId ?? items[0]?.variantId;
  const paper = sourcePapers.find(item => item.variants.some(variant => variant.id === variantId));
  if (!paper || items.some((item, index) => !object(item) || item.variantId !== variantId || item.position !== index || typeof item.questionId !== 'string' || !object(item.question) || item.question.id !== item.questionId)) throw new Error('This saved attempt cannot be matched to one exact source variant.');
  const sourceQuestions = items.map(item => ({ ...item.question, id: item.questionId })) as ExtractedQuestion[];
  const ids = sourceQuestions.map(question => question.id);
  if (new Set(ids).size !== ids.length || sourceQuestions.some(question => !Number.isInteger(question.number) || !Array.isArray(question.options) || question.options.length < 2 ||
      question.options.some(option => !option || !/^[A-J]$/.test(option.letter)) || new Set(question.options.map(option => option.letter)).size !== question.options.length ||
      !Array.isArray(question.stemImages) || !Array.isArray(question.sourcePages))) throw new Error('A saved source question snapshot is incomplete.');
  if (!object(value.answers) || !object(value.flags) || !Number.isInteger(value.currentPosition) || !ids[value.currentPosition]) throw new Error('The saved response state is incomplete.');
  const byId = new Map(sourceQuestions.map(question => [question.id, question]));
  if (Object.entries(value.answers).some(([id, choice]) => typeof choice !== 'string' || !byId.get(id)?.options.some(option => option.letter === choice)) ||
      Object.entries(value.flags).some(([id, flagged]) => !byId.has(id) || typeof flagged !== 'boolean')) throw new Error('A saved response does not belong to this exact source question.');
  const terminal = value.status !== 'in_progress';
  if (terminal !== (value.completedAt !== null)) throw new Error('The saved attempt lifecycle is incomplete.');
  const attempt: PaperAttempt = { id: value.id, paperId: paper.id, variantId, startedAt: value.startedAt, deadline: value.deadline,
    completedAt: value.completedAt, answers: { ...value.answers }, flagged: ids.filter(id => value.flags[id]),
    selectedQuestion: ids[value.currentPosition], page: 1, mode: modeFromServer(value.mode), questionIds: ids, sourceQuestions };
  if (terminal) attempt.grading = validateSourceGrade({ results: value.results, summary: value.summary }, attempt);
  return { attempt, version: value.version };
}

/** Allowlist: answer keys, results, snapshots and tokens never enter guest storage. */
export function guestAttemptRecord(attempt: PaperAttempt): PaperAttempt {
  return { id: attempt.id, paperId: attempt.paperId, variantId: attempt.variantId, startedAt: attempt.startedAt,
    deadline: attempt.deadline, completedAt: attempt.completedAt, answers: { ...attempt.answers }, flagged: [...attempt.flagged],
    selectedQuestion: attempt.selectedQuestion, page: attempt.page,
    ...(attempt.mode ? { mode: attempt.mode } : {}), ...(attempt.questionIds ? { questionIds: [...attempt.questionIds] } : {}),
    ...(attempt.moduleTitle ? { moduleTitle: attempt.moduleTitle } : {}) };
}

function validGuestAttempt(value: unknown): PaperAttempt | null {
  if (!isPaperAttempt(value)) return null;
  const paper = sourcePapers.find(item => item.id === value.paperId && item.variants.some(variant => variant.id === value.variantId));
  if (!paper) return null;
  const source = sourceByVariant.get(value.variantId)?.questions ?? [];
  const ids = value.questionIds ?? source.map(question => question.id);
  const map = new Map(source.map(question => [question.id, question]));
  if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !map.has(id)) || !ids.includes(value.selectedQuestion) ||
      Object.entries(value.answers).some(([id, choice]) => !ids.includes(id) || !map.get(id)?.options.some(option => option.letter === choice)) ||
      value.flagged.some(id => !ids.includes(id)) || value.startedAt < 0 || (value.deadline !== null && value.deadline <= value.startedAt) ||
      (value.completedAt !== null && value.completedAt < value.startedAt)) return null;
  return guestAttemptRecord({ ...value, questionIds: ids });
}

function deltaFromPatch(attempt: PaperAttempt, patch: Partial<PaperAttempt>, baseline: PaperAttempt): Delta {
  const byId = new Map(questionsFor(attempt).map(question => [question.id, question]));
  const delta: Delta = { answers: {}, flags: {} };
  if (patch.answers !== undefined) {
    if (!object(patch.answers)) throw new Error('Answers must belong to this source question.');
    for (const id of new Set([...Object.keys(baseline.answers), ...Object.keys(patch.answers)])) {
      const next = patch.answers[id] ?? null;
      if (next === (baseline.answers[id] ?? null)) continue;
      if (!byId.has(id) || (next !== null && !byId.get(id)!.options.some(option => option.letter === next))) throw new Error('That choice is not an option of this source question.');
      delta.answers[id] = next;
    }
  }
  if (patch.flagged !== undefined) {
    if (!Array.isArray(patch.flagged) || patch.flagged.some(id => !byId.has(id))) throw new Error('A question flag does not belong to this source.');
    const before = new Set(baseline.flagged), after = new Set(patch.flagged);
    for (const id of new Set([...before, ...after])) if (before.has(id) !== after.has(id)) delta.flags[id] = after.has(id);
  }
  if (patch.selectedQuestion !== undefined) {
    if (!byId.has(patch.selectedQuestion)) throw new Error('That question is not in this practice attempt.');
    delta.selectedQuestion = patch.selectedQuestion;
  }
  if (patch.page !== undefined && Number.isInteger(patch.page) && patch.page > 0) delta.page = patch.page;
  return delta;
}

function applyDelta(attempt: PaperAttempt, delta: Delta): PaperAttempt {
  const answers = { ...attempt.answers };
  for (const [id, answer] of Object.entries(delta.answers)) { if (answer === null) delete answers[id]; else answers[id] = answer; }
  const flags = new Set(attempt.flagged);
  for (const [id, flag] of Object.entries(delta.flags)) { if (flag) flags.add(id); else flags.delete(id); }
  return { ...attempt, answers, flagged: [...flags], selectedQuestion: delta.selectedQuestion ?? attempt.selectedQuestion, page: delta.page ?? attempt.page };
}

/** One store per authentication identity. Exported for deterministic race tests. */
export class SourceAttemptStore {
  private entries = new Map<string, Entry>();
  private listeners = new Set<(snapshot: Snapshot) => void>();
  private errors = new Map<string, string>();
  private abort = new AbortController();
  private active = true;
  private loading = true;
  private snapshot: Snapshot;
  private request: Request;
  private now: () => number;
  constructor(private options: StoreOptions) {
    this.request = options.request ?? apiRequest;
    this.now = options.now ?? Date.now;
    this.snapshot = { scope: options.scope, attempts: [], loading: true, error: null };
  }
  getSnapshot = () => this.snapshot;
  subscribe(listener: (snapshot: Snapshot) => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  dispose() { this.active = false; this.abort.abort(); this.listeners.clear(); }
  private current() { return this.active && (this.options.isCurrent?.() ?? true); }
  private ensureCurrent() { if (!this.current()) throw new Error('Your account changed. Reopen practice to continue.'); }
  private ready() { this.ensureCurrent(); if (this.loading) throw new Error('Practice progress is loading. Please try again.'); }
  private emit() {
    if (!this.current()) return;
    this.snapshot = { scope: this.options.scope, attempts: [...this.entries.values()].map(entry => entry.attempt).sort((a, b) => b.startedAt - a.startedAt), loading: this.loading, error: [...this.errors.values()].at(-1) ?? null };
    this.listeners.forEach(listener => listener(this.snapshot));
  }
  private entry(attempt: PaperAttempt, version = 0): Entry { return { attempt, version, pending: [], locked: false, page: attempt.page, moduleTitle: attempt.moduleTitle }; }
  private fail(id: string, error: unknown) { if (this.current()) { this.errors.set(id, message(error)); this.emit(); } }
  private async call<T>(path: string, options: RequestOptions = {}) { this.ensureCurrent(); const result = await this.request<T>(path, { ...options, signal: this.abort.signal }); this.ensureCurrent(); return result; }

  async load() {
    try {
      if (this.options.cloud) {
        const value = await this.call<{ attempts: unknown[] }>('/api/attempts');
        if (!Array.isArray(value.attempts)) throw new Error('Cloud practice history could not be loaded.');
        for (const row of value.attempts) {
          try { const { attempt, version } = adaptCloudAttempt(row); this.entries.set(attempt.id, this.entry(attempt, version)); }
          catch { this.errors.set('load', 'Some saved attempts could not be opened safely. Please try reloading.'); }
        }
      } else {
        const raw = this.options.storage?.getItem(GUEST_ATTEMPTS_KEY);
        const values: unknown = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(values)) throw new Error('Guest practice history could not be read.');
        for (const row of values) {
          const attempt = validGuestAttempt(row);
          if (!attempt) continue;
          if (attempt.completedAt === null && attempt.deadline !== null && this.now() >= attempt.deadline) attempt.completedAt = attempt.deadline;
          this.entries.set(attempt.id, this.entry(attempt));
        }
        if (!this.options.storage) this.errors.set('storage', 'Browser storage is unavailable. Keep this page open to retain your guest answers.');
      }
    } catch (error) { this.fail('load', error); }
    finally { if (this.current()) { this.loading = false; this.emit(); } }
  }

  private persistGuest(changedId: string) {
    if (this.options.cloud || !this.current()) return;
    try {
      if (!this.options.storage) throw new Error('Browser storage is unavailable. Keep this page open to retain your guest answers.');
      // Keep other guest attempts created by a second tab instead of replacing
      // the complete storage array with this tab's older list.
      const raw = this.options.storage.getItem(GUEST_ATTEMPTS_KEY);
      const stored: unknown = raw ? JSON.parse(raw) : [];
      const merged = new Map<string, PaperAttempt>();
      if (Array.isArray(stored)) for (const value of stored) { const record = validGuestAttempt(value); if (record) merged.set(record.id, record); }
      for (const [id, entry] of this.entries) if (!merged.has(id) || id === changedId) merged.set(id, guestAttemptRecord(entry.attempt));
      this.options.storage.setItem(GUEST_ATTEMPTS_KEY, JSON.stringify([...merged.values()]));
      this.errors.delete('storage');
    } catch (error) { this.errors.set('storage', message(error)); }
  }

  async createAttempt(input: CreateSourceAttemptInput): Promise<PaperAttempt> {
    this.ready();
    if (input.timeLimitSeconds !== undefined && (!Number.isInteger(input.timeLimitSeconds) || input.timeLimitSeconds < 0 || input.timeLimitSeconds > 86400)) throw new Error('Choose a valid practice duration.');
    const canonical = sourceByVariant.get(input.variant.id)?.questions ?? [];
    const ids = input.questions.map(question => question.id);
    if (!sourcePapers.some(paper => paper.id === input.paper.id && !paper.practiceUnavailable && paper.variants.some(variant => variant.id === input.variant.id && !variant.practiceUnavailable)) ||
        !ids.length || new Set(ids).size !== ids.length || ids.some(id => !canonical.some(question => question.id === id))) throw new Error('Select questions from one exact original source.');
    if (input.mode === 'mock' && (ids.length !== canonical.length || ids.some((id, index) => canonical[index]?.id !== id))) throw new Error('A full paper practice must preserve all available source questions in order.');
    try {
      if (this.options.cloud) {
        const fullPaper = input.mode === 'mock';
        // A server commit can succeed even if its HTTP response is lost. Keep
        // one request ID across both our retry and apiRequest's token refresh.
        const requestId = this.options.randomId?.() ?? crypto.randomUUID();
        const body = {
          requestId,
          ...(fullPaper ? { variantId: input.variant.id } : { questionIds: ids }),
          mode: fullPaper ? 'paper' : input.mode, timed: Boolean(input.timeLimitSeconds && input.timeLimitSeconds > 0),
        };
        let value: { attempt: unknown };
        try { value = await this.call('/api/attempts', { method: 'POST', body }); }
        catch (error) {
          const retryable = error instanceof TypeError || (error instanceof ApiError && (error.status === 408 || error.status >= 500));
          if (!retryable || !this.current()) throw error;
          value = await this.call('/api/attempts', { method: 'POST', body });
        }
        const { attempt, version } = adaptCloudAttempt(value.attempt);
        if (attempt.variantId !== input.variant.id || attempt.questionIds?.length !== ids.length || ids.some((id, index) => attempt.questionIds?.[index] !== id)) throw new Error('The saved attempt does not match the requested source questions.');
        if (input.moduleTitle) attempt.moduleTitle = input.moduleTitle;
        this.entries.set(attempt.id, this.entry(attempt, version)); this.errors.delete('create'); this.emit(); return attempt;
      }
      const startedAt = this.now();
      const duration = input.timeLimitSeconds ?? 0;
      const attempt: PaperAttempt = { id: this.options.randomId?.() ?? crypto.randomUUID(), paperId: input.paper.id, variantId: input.variant.id,
        startedAt, deadline: duration > 0 ? startedAt + duration * 1000 : null, completedAt: null, answers: {}, flagged: [],
        selectedQuestion: ids[0], page: 1, mode: input.mode, questionIds: ids, ...(input.moduleTitle ? { moduleTitle: input.moduleTitle } : {}) };
      this.entries.set(attempt.id, this.entry(attempt)); this.persistGuest(attempt.id); this.errors.delete('create'); this.emit(); return attempt;
    } catch (error) { this.fail('create', error); throw error; }
  }

  updateAttempt(id: string, patch: Partial<PaperAttempt>, baseline?: PaperAttempt) {
    try {
      this.ready();
      const entry = this.entries.get(id); if (!entry) throw new Error('This practice attempt is no longer available.');
      const expired = entry.attempt.deadline !== null && this.now() >= entry.attempt.deadline;
      const delta = deltaFromPatch(entry.attempt, patch, baseline ?? entry.attempt);
      if (entry.attempt.completedAt !== null || entry.locked || expired) {
        // Navigation remains available during review; responses are immutable.
        delta.answers = {}; delta.flags = {};
        if (!this.options.cloud && expired && entry.attempt.completedAt === null) entry.attempt = { ...entry.attempt, completedAt: entry.attempt.deadline };
      }
      entry.attempt = applyDelta(entry.attempt, delta); entry.page = entry.attempt.page;
      if (!this.options.cloud) { this.persistGuest(id); this.errors.delete(id); this.emit(); if (expired && !entry.attempt.grading) void this.finishAttempt(id).catch(() => {}); return; }
      this.emit();
      if (entry.attempt.completedAt !== null || entry.locked) return;
      if (expired) { void this.finishAttempt(id).catch(() => {}); return; }
      if (Object.keys(delta.answers).length || Object.keys(delta.flags).length || delta.selectedQuestion !== undefined) {
        entry.pending.push(delta); void this.flush(id).catch(() => {});
      }
    } catch (error) { this.fail(id, error); }
  }

  private acceptCloud(entry: Entry, value: unknown) {
    const { attempt, version } = adaptCloudAttempt(value);
    if (attempt.id !== entry.attempt.id || attempt.variantId !== entry.attempt.variantId) throw new Error('The saved response belongs to another source attempt.');
    entry.version = version;
    entry.attempt = { ...attempt, page: entry.page, ...(entry.moduleTitle ? { moduleTitle: entry.moduleTitle } : {}) };
    if (attempt.completedAt !== null) entry.pending = [];
    else for (const delta of entry.pending) entry.attempt = applyDelta(entry.attempt, delta);
    this.emit();
  }

  private flush(id: string): Promise<void> {
    const entry = this.entries.get(id)!;
    if (entry.flush) return entry.flush;
    const run = async () => {
      let conflicts = 0;
      while (entry.pending.length && entry.attempt.completedAt === null) {
        this.ensureCurrent();
        const batch = entry.pending.splice(0);
        const answers = Object.assign({}, ...batch.map(delta => delta.answers));
        const flags = Object.assign({}, ...batch.map(delta => delta.flags));
        const selected = [...batch].reverse().find(delta => delta.selectedQuestion !== undefined)?.selectedQuestion;
        const currentPosition = selected === undefined ? undefined : entry.attempt.questionIds!.indexOf(selected);
        try {
          const value = await this.call<{ attempt: unknown }>(`/api/attempts/${encodeURIComponent(id)}`, { method: 'PATCH', body: {
            answers, flags, expectedVersion: entry.version, ...(currentPosition === undefined ? {} : { currentPosition }),
          } });
          this.acceptCloud(entry, value.attempt); this.errors.delete(id); conflicts = 0;
        } catch (error) {
          entry.pending.unshift(...batch);
          if (error instanceof ApiError && error.status === 409 && conflicts++ < 2) {
            const latest = await this.call<{ attempt: unknown }>(`/api/attempts/${encodeURIComponent(id)}`);
            this.acceptCloud(entry, latest.attempt); continue;
          }
          throw error;
        }
      }
    };
    // Start in a microtask so several changes from one render become one save.
    entry.flush = Promise.resolve().then(run).catch(error => { this.fail(id, error); throw error; }).finally(() => {
      entry.flush = undefined;
      this.emit();
    });
    return entry.flush;
  }

  async finishAttempt(id: string): Promise<PaperAttempt> {
    this.ready();
    const entry = this.entries.get(id); if (!entry) throw new Error('This practice attempt is no longer available.');
    if (entry.finishing) return entry.finishing;
    if (entry.attempt.completedAt !== null && entry.attempt.grading) return entry.attempt;
    entry.locked = true;
    entry.finishing = (async () => {
      if (this.options.cloud) {
        await this.flush(id);
        if (entry.attempt.completedAt === null) {
          try {
            const value = await this.call<{ attempt: unknown }>(`/api/attempts/${encodeURIComponent(id)}/submit`, { method: 'POST', body: { expectedVersion: entry.version } });
            this.acceptCloud(entry, value.attempt);
          } catch (error) {
            if (!(error instanceof ApiError) || error.status !== 409) throw error;
            const value = await this.call<{ attempt: unknown }>(`/api/attempts/${encodeURIComponent(id)}`);
            this.acceptCloud(entry, value.attempt);
            // Another tab's responses are authoritative after conflict. Do not
            // silently submit a different answer sheet on behalf of this tab.
            if (entry.attempt.completedAt === null) throw new Error('This attempt changed in another tab. Review the saved answers, then submit again.');
          }
        }
      } else {
        if (entry.attempt.completedAt === null) {
          const now = this.now();
          entry.attempt = { ...entry.attempt, completedAt: entry.attempt.deadline !== null && now >= entry.attempt.deadline ? entry.attempt.deadline : now };
          this.persistGuest(id); this.emit();
        }
        const answers = Object.fromEntries(questionsFor(entry.attempt).map(question => [question.id, entry.attempt.answers[question.id] ?? null]));
        const value = await this.call<unknown>('/api/practice/grade', { method: 'POST', body: { answers }, authenticated: false });
        entry.attempt = { ...entry.attempt, grading: validateSourceGrade(value, entry.attempt) };
      }
      this.errors.delete(id); this.emit(); return entry.attempt;
    })().catch(error => { this.fail(id, error); throw error; }).finally(() => { entry.locked = false; entry.finishing = undefined; });
    return entry.finishing;
  }
}

function browserStorage(): StorageLike | undefined { try { return globalThis.localStorage; } catch { return undefined; } }

export function useSourceAttempts() {
  const { user, loading: authLoading } = useAuth();
  const scope = authLoading ? 'pending' : user ? `cloud:${user.id}` : 'guest';
  const scopeRef = useRef(scope); scopeRef.current = scope;
  const storeRef = useRef<SourceAttemptStore | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>({ scope: 'pending', attempts: [], loading: true, error: null });

  useEffect(() => {
    if (authLoading) return;
    const store = new SourceAttemptStore({ scope, cloud: Boolean(user), storage: user ? undefined : browserStorage(), isCurrent: () => scopeRef.current === scope });
    storeRef.current = store;
    const unsubscribe = store.subscribe(setSnapshot);
    setSnapshot(store.getSnapshot()); void store.load();
    return () => { unsubscribe(); store.dispose(); if (storeRef.current === store) storeRef.current = null; };
  }, [scope, authLoading]);

  const currentStore = useCallback(() => {
    const store = storeRef.current;
    if (!store || store.getSnapshot().scope !== scope || scopeRef.current !== scope) throw new Error('Practice progress is loading. Please try again.');
    return store;
  }, [scope]);
  const createAttempt = useCallback(async (input: CreateSourceAttemptInput) => currentStore().createAttempt(input), [currentStore]);
  const updateAttempt = useCallback((id: string, patch: Partial<PaperAttempt>) => {
    // The callback's render snapshot is the baseline for full-map UI patches.
    // Diffing against it preserves other changes made before React rerenders.
    const baseline = snapshot.scope === scope ? snapshot.attempts.find(attempt => attempt.id === id) : undefined;
    try { currentStore().updateAttempt(id, patch, baseline); } catch { /* Identity/loading transitions cannot mutate another store. */ }
  }, [currentStore, scope, snapshot]);
  const finishAttempt = useCallback(async (id: string) => currentStore().finishAttempt(id), [currentStore]);
  const visible = snapshot.scope === scope && !authLoading;
  return { attempts: visible ? snapshot.attempts : [], loading: !visible || snapshot.loading, error: visible ? snapshot.error : null,
    createAttempt, updateAttempt, finishAttempt };
}
