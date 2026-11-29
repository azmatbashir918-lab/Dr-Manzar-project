import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { createMailer } from './mail.js';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export async function startServer(config = loadConfig()) {
  const db = await openDatabase({uri:config.mongoUri,name:config.mongoDb,enforceDatabaseScope:config.enforceDatabaseScope});
  try {
    const app = createApp({ db, config, sendMail: createMailer(config) });
    const port = Number(process.env.PORT || 8000);
    const host = process.env.HOST || (config.production ? '0.0.0.0' : '127.0.0.1');
    const server = app.listen(port, host);
    await once(server, 'listening');
    return {server, db};
  } catch (error) { await db.close(); throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const {server, db} = await startServer();
    console.log(`Dr Manzar API listening on port ${server.address().port}; health: /api/v1/health`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(async () => { await db.close(); process.exit(0); }));
  } catch (error) {
    console.error(error.code === 18 || error.code === 8000 ? 'MongoDB authentication failed. Check the configured Atlas credentials.' : 'API startup failed. Check staging configuration, database permissions, replica-set support, network access and port availability.');
    process.exitCode = 1;
  }
}
