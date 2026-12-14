import test from 'node:test';
import assert from 'node:assert/strict';
import { SourceAttemptStore, GUEST_ATTEMPTS_KEY, adaptCloudAttempt, validateSourceGrade } from '../src/hooks/useSourceAttempts.ts';
import { ApiError } from '../src/services/api.ts';
import { sourcePapers, sourceByVariant } from '../src/utils/sourceCatalog.ts';

const paper = sourcePapers.find(paper => paper.variants.some(variant => (sourceByVariant.get(variant.id)?.questions.length ?? 0) >= 3));
const variant = paper.variants.find(variant => (sourceByVariant.get(variant.id)?.questions.length ?? 0) >= 3);
const questions = sourceByVariant.get(variant.id).questions.slice(0, 3);
const ids = questions.map(question => question.id);
const choice = (index, option = 0) => questions[index].options[option].letter;
const input = { paper, variant, questions, mode: 'topic', timeLimitSeconds: 0 };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(check) { for (let i = 0; i < 100; i++) { if (check()) return; await tick(); } assert.fail('Expected asynchronous state was not reached.'); }
function storage() { const data = new Map(); return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; }
function grade(answers) {
  const results = {}, summary = { total: ids.length, answered: 0, verified: ids.length, correct: 0, incorrect: 0, unanswered: 0, ungraded: 0, score: null };
  ids.forEach((id, index) => { const answer = answers[id]; const status = !answer ? 'unanswered' : answer === choice(index) ? 'correct' : 'incorrect'; if (answer) summary.answered++; else summary.unanswered++; if (status === 'correct') summary.correct++; if (status === 'incorrect') summary.incorrect++; results[id] = { status, correctAnswer: choice(index), source: 'Test-only key fixture' }; });
  summary.score = Math.round(summary.correct * 10000 / summary.verified) / 100;
  return { results, summary };
}
function cloud(overrides = {}) {
  const value = { id: 'a46f2198-b86d-4f43-b8af-9c4087cc8f46', mode: 'topic', variantId: null, status: 'in_progress', startedAt: 10000, deadline: null, completedAt: null, version: 1, currentPosition: 0,
    items: questions.map((question, position) => ({ questionId: question.id, variantId: variant.id, position, question })), answers: {}, flags: Object.fromEntries(ids.map(id => [id, false])), summary: null, results: null, ...overrides };
  if (value.completedAt !== null) Object.assign(value, grade(value.answers));
  return value;
}
function save(remote, body) {
  assert.equal(body.expectedVersion, remote.version);
  const answers = { ...remote.answers };
  Object.entries(body.answers).forEach(([id, value]) => { if (value === null) delete answers[id]; else answers[id] = value; });
  return cloud({ ...remote, answers, flags: { ...remote.flags, ...body.flags }, currentPosition: body.currentPosition ?? remote.currentPosition, version: remote.version + 1 });
}

test('queued saves preserve rapid full-map updates from one render and submit only after saving', async () => {
  let remote = cloud(); const first = deferred(); const calls = [];
  const request = async (path, options = {}) => {
    calls.push({ path, ...options });
    if (!options.method) return { attempts: [structuredClone(remote)] };
    if (options.method === 'PATCH') { if (calls.filter(call => call.method === 'PATCH').length === 1) await first.promise; remote = save(remote, options.body); return { attempt: structuredClone(remote) }; }
    assert.ok(path.endsWith('/submit')); assert.equal(options.body.expectedVersion, remote.version);
    remote = cloud({ ...remote, status: 'submitted', completedAt: 20000, version: remote.version + 1 }); return { attempt: remote };
  };
  const store = new SourceAttemptStore({ scope: 'cloud:a', cloud: true, request }); await store.load();
  const rendered = store.getSnapshot().attempts[0];
  store.updateAttempt(rendered.id, { answers: { [ids[0]]: choice(0) } }, rendered);
  await until(() => calls.some(call => call.method === 'PATCH'));
  store.updateAttempt(rendered.id, { answers: { [ids[1]]: choice(1, 1) } }, rendered);
  assert.deepEqual(store.getSnapshot().attempts[0].answers, { [ids[0]]: choice(0), [ids[1]]: choice(1, 1) });
  const finish = store.finishAttempt(rendered.id);
  store.updateAttempt(rendered.id, { answers: { [ids[0]]: choice(0, 1) } }, rendered);
  assert.equal(calls.some(call => call.path.endsWith('/submit')), false);
  first.resolve(); await finish;
  const patches = calls.filter(call => call.method === 'PATCH');
  assert.deepEqual(patches.map(call => call.body.expectedVersion), [1, 2]);
  assert.deepEqual(patches[1].body.answers, { [ids[1]]: choice(1, 1) });
  assert.equal(remote.answers[ids[0]], choice(0));
  assert.equal(store.getSnapshot().attempts[0].grading.summary.correct, 1);
  assert.equal(calls.at(-1).body.expectedVersion, 3);
  store.dispose();
});

test('CAS conflict rebases field deltas and answer clearing sends null without losing another tab', async () => {
  let remote = cloud(), patches = 0; const bodies = [];
  const request = async (path, options = {}) => {
    if (!options.method) return path === '/api/attempts' ? { attempts: [structuredClone(remote)] } : { attempt: structuredClone(remote) };
    bodies.push(options.body); patches++;
    if (patches === 1) { remote = cloud({ answers: { [ids[1]]: choice(1) }, version: 3 }); throw new ApiError('Changed in another tab', 409); }
    remote = save(remote, options.body); return { attempt: structuredClone(remote) };
  };
  const store = new SourceAttemptStore({ scope: 'cloud:a', cloud: true, request }); await store.load();
  const initial = store.getSnapshot().attempts[0];
  store.updateAttempt(initial.id, { answers: { [ids[0]]: choice(0) } }, initial);
  await until(() => patches === 2 && store.getSnapshot().attempts[0].answers[ids[1]] === choice(1)); await tick();
  assert.deepEqual(bodies[1].answers, { [ids[0]]: choice(0) }); assert.equal(bodies[1].expectedVersion, 3);
  const current = store.getSnapshot().attempts[0];
  const cleared = { ...current.answers }; delete cleared[ids[0]];
  store.updateAttempt(current.id, { answers: cleared }, current);
  await until(() => patches === 3 && !store.getSnapshot().attempts[0].answers[ids[0]]); await tick();
  assert.deepEqual(bodies[2].answers, { [ids[0]]: null }); assert.equal(remote.answers[ids[1]], choice(1));
  store.dispose();
});

test('failed saves retain optimistic answers for a later retry instead of submitting lost input', async () => {
  let remote = cloud(), patches = 0;
  const request = async (_path, options = {}) => {
    if (!options.method) return { attempts: [structuredClone(remote)] };
    if (++patches === 1) throw new Error('Offline');
    remote = save(remote, options.body); return { attempt: structuredClone(remote) };
  };
  const store = new SourceAttemptStore({ scope: 'cloud:a', cloud: true, request }); await store.load();
  const initial = store.getSnapshot().attempts[0];
  store.updateAttempt(initial.id, { answers: { [ids[0]]: choice(0) } }, initial);
  await until(() => store.getSnapshot().error === 'Offline'); await tick();
  const rendered = store.getSnapshot().attempts[0];
  store.updateAttempt(initial.id, { answers: { ...rendered.answers, [ids[1]]: choice(1) } }, rendered);
  await until(() => patches === 2 && store.getSnapshot().error === null);
  assert.deepEqual(remote.answers, { [ids[0]]: choice(0), [ids[1]]: choice(1) }); store.dispose();
});

test('guest deadline rejects late input, persists no grading and hydrates review ephemerally after reload', async () => {
  const disk = storage(); let now = 100000, reviews = 0;
  const request = async (path, options) => { assert.equal(path, '/api/practice/grade'); reviews++; return grade(options.body.answers); };
  const store = new SourceAttemptStore({ scope: 'guest', cloud: false, storage: disk, request, now: () => now, randomId: () => 'guest-fixture' }); await store.load();
  const attempt = await store.createAttempt({ ...input, timeLimitSeconds: 1 });
  store.updateAttempt(attempt.id, { answers: { [ids[0]]: choice(0) } }, attempt);
  now = 101100;
  const rendered = store.getSnapshot().attempts[0];
  store.updateAttempt(attempt.id, { answers: { [ids[0]]: choice(0, 1) } }, rendered);
  await store.finishAttempt(attempt.id);
  const finished = store.getSnapshot().attempts[0];
  assert.equal(finished.completedAt, 101000); assert.equal(finished.answers[ids[0]], choice(0)); assert.ok(finished.grading);
  const saved = JSON.parse(disk.data.get(GUEST_ATTEMPTS_KEY))[0];
  assert.equal(saved.grading, undefined); assert.equal(saved.sourceQuestions, undefined); assert.equal(saved.results, undefined);
  assert.equal(JSON.stringify(saved).includes('correctAnswer'), false); store.dispose();
  const next = new SourceAttemptStore({ scope: 'guest', cloud: false, storage: disk, request, now: () => now }); await next.load();
  assert.equal(next.getSnapshot().attempts[0].grading, undefined);
  await next.finishAttempt(attempt.id); assert.equal(reviews, 2); assert.ok(next.getSnapshot().attempts[0].grading);
  assert.equal(JSON.parse(disk.data.get(GUEST_ATTEMPTS_KEY))[0].grading, undefined); next.dispose();
});

test('identity changes discard late cloud responses and cloud failures never load guest records', async () => {
  const wait = deferred(); let current = true, reads = 0;
  const disk = { getItem() { reads++; return '[]'; }, setItem() { assert.fail('Cloud records must not enter local storage'); } };
  const store = new SourceAttemptStore({ scope: 'cloud:a', cloud: true, storage: disk, request: async () => wait.promise, isCurrent: () => current });
  const load = store.load(); current = false; store.dispose(); wait.resolve({ attempts: [cloud()] }); await load;
  assert.deepEqual(store.getSnapshot().attempts, []); assert.equal(reads, 0);
  const failed = new SourceAttemptStore({ scope: 'cloud:b', cloud: true, storage: disk, request: async () => { throw new Error('Cloud offline'); } });
  await failed.load(); assert.deepEqual(failed.getSnapshot().attempts, []); assert.equal(failed.getSnapshot().error, 'Cloud offline'); assert.equal(reads, 0); failed.dispose();
});

test('canonical adapter keeps immutable source snapshots and rejects inconsistent or foreign grading', () => {
  const remote = cloud({ answers: { [ids[0]]: choice(0) }, status: 'submitted', completedAt: 20000 });
  const adapted = adaptCloudAttempt(remote).attempt;
  assert.equal(adapted.variantId, variant.id); assert.deepEqual(adapted.questionIds, ids); assert.equal(adapted.sourceQuestions[0].id, ids[0]);
  const forged = structuredClone(adapted.grading); forged.results[ids[0]].correctAnswer = 'Z';
  assert.throws(() => validateSourceGrade(forged, adapted), /not an option/);
  const other = structuredClone(remote); other.items[1].variantId = 'another-source';
  assert.throws(() => adaptCloudAttempt(other), /one exact source/);
});

test('a lost create response retries the same request UUID and never creates a duplicate session', async () => {
  const requestIds = ['2ae0e71b-4804-45b7-9f4b-b7dbf9eca5d5', '44e73182-843c-4695-8474-0968419cc51d'];
  const sessions = new Map(), bodies = []; let generated = 0;
  const request = async (_path, options = {}) => {
    if (!options.method) return { attempts: [] };
    assert.equal(options.method, 'POST'); bodies.push(structuredClone(options.body));
    const requestId = options.body.requestId;
    assert.match(requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    if (!sessions.has(requestId)) sessions.set(requestId, cloud({ id: requestId }));
    if (bodies.length === 1) throw new TypeError('The committed response was lost');
    return { attempt: sessions.get(requestId) };
  };
  const store = new SourceAttemptStore({ scope: 'cloud:a', cloud: true, request, randomId: () => requestIds[generated++] });
  await store.load();
  const first = await store.createAttempt(input);
  assert.equal(bodies.length, 2); assert.deepEqual(bodies[0], bodies[1]); assert.equal(generated, 1);
  assert.equal(sessions.size, 1); assert.equal(store.getSnapshot().attempts.length, 1);
  const second = await store.createAttempt(input);
  assert.notEqual(first.id, second.id); assert.equal(generated, 2); assert.equal(sessions.size, 2);
  store.dispose();
});

test('missing-key blank questions remain ungraded and do not also count as unanswered', () => {
  const attempt = adaptCloudAttempt(cloud({ answers: { [ids[0]]: choice(0) } })).attempt;
  const response = {
    results: {
      [ids[0]]: { status: 'correct', correctAnswer: choice(0), source: 'Test-only key fixture' },
      [ids[1]]: { status: 'ungraded' },
      [ids[2]]: { status: 'unanswered', correctAnswer: choice(2), source: 'Test-only key fixture' },
    },
    summary: { total: 3, answered: 1, verified: 2, correct: 1, incorrect: 0, unanswered: 1, ungraded: 1, score: 50 },
  };
  assert.deepEqual(validateSourceGrade(response, attempt), response);
  const completed = cloud({ answers: attempt.answers, status: 'submitted', completedAt: 20000 });
  Object.assign(completed, response);
  assert.equal(adaptCloudAttempt(completed).attempt.grading.summary.unanswered, 1);
  assert.throws(() => validateSourceGrade({ ...response, summary: { ...response.summary, unanswered: 2 } }, attempt), /totals do not match/);
});

test('switching accounts during a save aborts old work and cannot publish it to the new account', async () => {
  const delayedSave = deferred(); let aIsCurrent = true, aSaves = 0, saveSignal;
  const a = new SourceAttemptStore({ scope: 'cloud:a', cloud: true, isCurrent: () => aIsCurrent, request: async (_path, options = {}) => {
    if (!options.method) return { attempts: [cloud()] };
    aSaves++; saveSignal = options.signal;
    await delayedSave.promise;
    return { attempt: cloud({ answers: { [ids[0]]: choice(0) }, version: 2 }) };
  } });
  await a.load(); const before = a.getSnapshot().attempts[0];
  a.updateAttempt(before.id, { answers: { [ids[0]]: choice(0) } }, before);
  await until(() => aSaves === 1);
  a.updateAttempt(before.id, { answers: { [ids[1]]: choice(1) } }, before);
  aIsCurrent = false; a.dispose();
  const b = new SourceAttemptStore({ scope: 'cloud:b', cloud: true, request: async () => ({ attempts: [cloud({ id: 'ce37da23-f53f-40ad-89f9-c4d2c2419b45' })] }) });
  await b.load(); const bSnapshot = b.getSnapshot();
  assert.equal(saveSignal.aborted, true);
  delayedSave.resolve(); await tick(); await tick();
  assert.equal(aSaves, 1); assert.equal(b.getSnapshot(), bSnapshot);
  assert.deepEqual(b.getSnapshot().attempts[0].answers, {}); assert.equal(b.getSnapshot().error, null);
  b.dispose();
});
