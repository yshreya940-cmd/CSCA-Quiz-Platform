import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { loadConfig } from './server/config';
import { loadContent } from './server/content';
import { createApp } from './server/app';
import { blockPrivateSources } from './server/privateSources';

const root = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();
const app = createApp(config, loadContent(root), root);
// Vite is a development file server: block private sources before its middleware.
app.use(blockPrivateSources);
if (config.production) {
  app.use(express.static(path.join(root, 'dist'), { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(root, 'dist/index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`CSCA source practice is listening on port ${config.port}; cloud ${config.cloudEnabled ? 'configured' : 'not configured'}.`);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
