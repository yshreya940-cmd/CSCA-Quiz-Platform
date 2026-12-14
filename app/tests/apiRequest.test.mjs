import test from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest, ApiError, setTokenProvider } from '../src/services/api.ts';

test('a stuck authentication lookup times out and public configuration skips that lookup', async () => {
  const original = globalThis.fetch;
  let requests = 0;
  setTokenProvider(() => new Promise(() => {}));
  globalThis.fetch = async () => { requests++; return Response.json({ ok: true }); };
  // AbortSignal.timeout is unref'ed in Node; keep this test alive until it fires.
  const keepAlive = setInterval(() => {}, 1000);
  try {
    await assert.rejects(apiRequest('/api/attempts', { timeoutMs: 20 }), error => error instanceof ApiError && error.status === 408);
    assert.equal(requests, 0);
    assert.deepEqual(await apiRequest('/api/config', { authenticated: false }), { ok: true });
    assert.equal(requests, 1);
  } finally { clearInterval(keepAlive); setTokenProvider(null); globalThis.fetch = original; }
});

test('network failures and non-JSON proxy responses give actionable errors', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    await assert.rejects(apiRequest('/api/practice/grade'), error => error.status === 503 && /could not be reached/.test(error.message));
    globalThis.fetch = async () => new Response('<html>Gateway timeout</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
    await assert.rejects(apiRequest('/api/practice/grade'), error => error.status === 503 && /unexpected response/.test(error.message));
  } finally { globalThis.fetch = original; }
});
