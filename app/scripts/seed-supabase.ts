import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadContent } from '../server/content';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const content = loadContent(root);
const papers = content.papers.map(p => ({ ...p, published: true }));
const usableVariants = new Set([...content.questions.values()].map(q => q.variantId));
const variants = content.papers.flatMap(p => p.variants.map(v => ({ ...v, paperId: p.id, published: !v.practiceUnavailable && usableVariants.has(v.id) })));
const questions = content.extractedPapers.flatMap(p => p.questions.map((q, index) => {
  const source = content.questions.get(q.id);
  if (!source) return null;
  return { id: q.id, variantId: p.variantId, number: q.number, position: index + 1, subject: source.subject, content: q,
    contentHash: crypto.createHash('sha256').update(JSON.stringify(q)).digest('hex'), key: content.keys.get(q.id) ?? null };
})).filter(Boolean);
const batches: Record<string, unknown>[] = [{ p_papers: papers, p_variants: variants }];
for (let i = 0; i < questions.length; i += 25) batches.push({ p_questions: questions.slice(i, i + 25) });

if (process.argv.includes('--sql')) {
  fs.writeFileSync(path.join(root, 'supabase/seed-batches.json'), JSON.stringify(batches), { mode: 0o600 });
  const quote = (value: unknown) => `'${JSON.stringify(value ?? []).replaceAll("'", "''")}'::jsonb`;
  const sql = ['-- Server/private source seed. Never put this file in public/ or a frontend import.', 'begin;', `set local request.jwt.claims = '{"role":"service_role"}';`, `set local request.jwt.claim.role = 'service_role';`,
    ...batches.map(batch => `select public.seed_source_content(${quote(batch.p_papers)}, ${quote(batch.p_variants)}, ${quote(batch.p_questions)});`), 'commit;', ''].join('\n');
  const output = path.join(root, 'supabase/seed-source.sql');
  fs.writeFileSync(output, sql, { mode: 0o600 });
  console.log(`Prepared ${papers.length} papers, ${variants.length} variants, ${questions.length} questions and ${content.keys.size} source-verified keys at supabase/seed-source.sql and supabase/seed-batches.json (${batches.length} batches).`);
} else {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) locally to seed. These credentials are never needed by the web runtime.');
  if (!url.startsWith('https://') && !url.startsWith('http://127.0.0.1')) throw new Error('Seed Supabase URL must use HTTPS.');
  for (let i = 0; i < batches.length; i++) {
    const response = await fetch(`${url}/rest/v1/rpc/seed_source_content`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(batches[i]), signal: AbortSignal.timeout(60_000) });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      // Do not echo URLs, headers, request bodies, or upstream credential text.
      throw new Error(`Source seed batch ${i + 1}/${batches.length} failed (HTTP ${response.status}, code ${String(error.code || 'unknown').replace(/[^\w]/g, '').slice(0, 20)}).`);
    }
    console.log(`Source seed batch ${i + 1}/${batches.length} imported.`);
  }
  console.log(`Imported ${questions.length} exact source questions; ${content.keys.size} have verified source keys. Re-running is safe; saved attempt snapshots remain unchanged.`);
}
