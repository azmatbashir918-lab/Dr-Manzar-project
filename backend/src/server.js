import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { createMailer } from './mail.js';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { startupStep, startupFailure } from './startup-diagnostics.js';

export async function startServer(config, report = record => console.log(JSON.stringify(record))) {
  let db;
  try {
    config = await startupStep('configuration',()=>config || loadConfig(),report);
    db = await startupStep('database',()=>openDatabase({uri:config.mongoUri,name:config.mongoDb,enforceDatabaseScope:config.enforceDatabaseScope,onStartup:report}),report);
    const sendMail = await startupStep('mailer',()=>createMailer(config),report);
    const app = await startupStep('application',()=>createApp({db,config,sendMail}),report);
    const server = await startupStep('http_listen',async()=>{
      const port = Number(process.env.PORT || 8000);
      const host = process.env.HOST || (config.production ? '0.0.0.0' : '127.0.0.1');
      const listener = app.listen(port, host);
      await once(listener, 'listening');return listener;
    },report);
    report({event:'startup_ready'});
    return {server, db};
  } catch (error) {
    report(startupFailure(error));
    await db?.close().catch(()=>{});throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const {server, db} = await startServer();
    console.log(`Dr Manzar API listening on port ${server.address().port}; health: /api/v1/health`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(async () => { await db.close(); process.exit(0); }));
  } catch (error) {
    // startServer already emitted a sanitized, structured failure. Never print raw errors.
    process.exitCode = 1;
  }
}
