import { cp, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const packageRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
  const target = path.join(projectRoot, 'public', 'pdfjs', directory);
  await mkdir(target, { recursive: true });
  await cp(path.join(packageRoot, directory), target, { recursive: true });
}
