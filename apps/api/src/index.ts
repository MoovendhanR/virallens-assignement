import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { migrate } from './db/migrate.js';
import { startWorker, stopWorker } from './ingest/worker.js';
import { getLlm } from './llm/index.js';

await migrate();
await startWorker();
const app = createApp();
const server = app.listen(config.port, () => {
  console.log(
    `DocChat API on http://localhost:${config.port} (database: ${getDb().kind}, AI: ${getLlm().name})`,
  );
  if (getLlm().name === 'offline') {
    console.log('No GEMINI_API_KEY set: running in offline demo mode. See .env.example.');
  }
});

async function shutdown() {
  server.close();
  await stopWorker();
  await getDb().close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
