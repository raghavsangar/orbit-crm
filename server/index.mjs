import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from './app.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const { app, close } = createApp({
  databasePath: process.env.ORBIT_DB ?? resolve(root, 'data', 'orbit.sqlite'),
  staticDir: resolve(root, 'dist'),
  publicOrigin: process.env.ORBIT_PUBLIC_ORIGIN || undefined,
  meta: {
    appSecret: process.env.META_APP_SECRET, verifyToken: process.env.META_VERIFY_TOKEN,
    pageToken: process.env.META_PAGE_ACCESS_TOKEN, pageId: process.env.META_PAGE_ID,
    graphVersion: process.env.META_GRAPH_VERSION,
  },
});
const server = app.listen(port, '127.0.0.1', () => console.log(`Orbit CRM is ready at http://localhost:${port}`));
const shutdown = () => server.close(async () => { await close(); process.exit(0); });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('error', async (error) => { console.error(error.message); await close(); process.exit(1); });
