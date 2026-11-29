import { resolve,relative,isAbsolute } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
export function loadConfig() {
  const production = process.env.NODE_ENV === 'production';
  const privateTesting = process.env.DEPLOYMENT_MODE === 'private-testing';
  const publicStaging = process.env.DEPLOYMENT_MODE === 'public-staging';
  const hostedStaging = privateTesting || publicStaging;
  // MFA is implemented; the rest of the production release review is still outstanding.
  if (production && !hostedStaging) throw new Error('Production release blocked: operational controls and deployment security review remain outstanding.');
  if (hostedStaging && !production) throw new Error('Hosted staging requires NODE_ENV=production for secure cookies.');
  const mongoUri = process.env.MONGODB_URI || '', mongoDb = process.env.MONGODB_DB || 'dr_manzar';
  if (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://')) throw new Error('Set MONGODB_URI in backend/.env. MongoDB is required.');
  if (/[<>\s]/.test(mongoUri)) throw new Error('MONGODB_URI contains placeholders or whitespace.');
  const origin = process.env.APP_ORIGIN || (privateTesting ? process.env.RENDER_EXTERNAL_URL : '') || 'http://localhost:5173';
  if (new URL(origin).origin !== origin) throw new Error('APP_ORIGIN must be an exact origin without a trailing slash');
  if (hostedStaging) {
    if (!origin.startsWith('https://')) throw new Error('Hosted staging requires an HTTPS APP_ORIGIN.');
    if (!process.env.MFA_ENCRYPTION_KEY) throw new Error('Hosted staging requires a persistent MFA_ENCRYPTION_KEY.');
    if (privateTesting && (!/^[a-zA-Z0-9_-]{3,64}$/.test(process.env.TEST_ACCESS_USER || '') || (process.env.TEST_ACCESS_PASSWORD || '').length < 20)) throw new Error('Private testing requires TEST_ACCESS_USER and a TEST_ACCESS_PASSWORD of at least 20 characters.');
    if (process.env.MAIL_MODE !== 'resend' || !process.env.RESEND_API_KEY || !process.env.MAIL_FROM) throw new Error('Hosted staging requires Resend HTTPS email configuration.');
    if (process.env.MEDIA_STORAGE !== 'mongodb') throw new Error('Hosted staging requires durable MongoDB media storage.');
  }
  const stagingDatabase = publicStaging ? process.env.STAGING_MONGODB_DB : undefined;
  if (publicStaging) {
    if (!process.env.APP_ORIGIN) throw new Error('Public staging requires an explicit HTTPS APP_ORIGIN.');
    if (!/^dr_manzar_(development|staging|testing)$/.test(stagingDatabase || '') || process.env.MONGODB_DB !== stagingDatabase) throw new Error('Public staging requires matching MONGODB_DB and STAGING_MONGODB_DB using an approved development database name.');
    let parsed;try{parsed=new URL(mongoUri);}catch{throw new Error('Invalid staging database configuration.');}
    if(parsed.protocol!=='mongodb+srv:' || !parsed.hostname.endsWith('.mongodb.net') || !parsed.username || !parsed.password || (parsed.pathname!=='/' && parsed.pathname!=='' && decodeURIComponent(parsed.pathname.slice(1))!==stagingDatabase))throw new Error('Public staging requires scoped Atlas credentials and an unambiguous staging database URI.');
    if([...parsed.searchParams].some(([key,value])=>{key=key.toLowerCase();value=value.toLowerCase();return (['tls','ssl'].includes(key)&&value==='false')||(['tlsinsecure','tlsallowinvalidcertificates','tlsallowinvalidhostnames'].includes(key)&&value==='true');}))throw new Error('Staging requires verified TLS for Atlas.');
    if(!process.env.FRONTEND_DIRECTORY || resolve(process.env.FRONTEND_DIRECTORY)!==resolve('../frontend/dist'))throw new Error('Public staging must serve only the built frontend/dist directory.');
    const frontend=resolve(process.env.FRONTEND_DIRECTORY),inside=(a,b)=>{const delta=relative(a,b);return !delta || (!delta.startsWith('..')&&!isAbsolute(delta));};
    for(const directory of [process.env.PRIVATE_BOOK_DIRECTORY||'data/private-books',process.env.AUDIO_DIRECTORY||'data/narration',process.env.AUDIO_WORK_DIRECTORY||'data/narration-work',process.env.COVER_DIRECTORY||'data/covers']){
      const data=resolve(directory);if(inside(frontend,data)||inside(data,frontend))throw new Error('Staging media and private files must be outside the static frontend directory.');
    }
    if(/@(?:[^>\s]+\.)?resend\.dev\b/i.test(process.env.MAIL_FROM||''))throw new Error('Public staging requires a verified sender domain, not the Resend sandbox sender.');

  }
  const stripeKey = process.env.STRIPE_SECRET_KEY || '';
  if (stripeKey && !/^(sk|rk|rkcs)_test_/.test(stripeKey)) throw new Error('Only Stripe test keys are accepted in this development release');
  if(publicStaging && stripeKey && !/^whsec_[A-Za-z0-9_]+$/.test(process.env.STRIPE_WEBHOOK_SECRET||''))throw new Error('Staging test payments require a webhook signing secret.');
  let mfaKey;
  if (process.env.MFA_ENCRYPTION_KEY) {
    if (!/^[a-fA-F0-9]{64}$/.test(process.env.MFA_ENCRYPTION_KEY)) throw new Error('MFA_ENCRYPTION_KEY must be 64 hexadecimal characters');
    mfaKey = Buffer.from(process.env.MFA_ENCRYPTION_KEY, 'hex');
  } else {
    // Local-only persistent key. Never expose it through an API or console output.
    mkdirSync(resolve('data'), { recursive: true });
    const path = resolve('data/mfa.key');
    try { writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    mfaKey = readFileSync(path);
    if (mfaKey.length !== 32) throw new Error('Local MFA encryption key is invalid');
  }
  return {
    production, privateTesting, publicStaging, stagingDatabase, origin, mfaKey, mongoUri, mongoDb,
    mediaStorageMode: process.env.MEDIA_STORAGE || 'local',
    resendApiKey: process.env.RESEND_API_KEY || '', mailFrom: process.env.MAIL_FROM || '',
    testAccessUser: publicStaging?'':process.env.TEST_ACCESS_USER || '', testAccessPassword: publicStaging?'':process.env.TEST_ACCESS_PASSWORD || '',
    frontendDirectory: process.env.FRONTEND_DIRECTORY ? resolve(process.env.FRONTEND_DIRECTORY) : undefined,
    mailMode: process.env.MAIL_MODE || 'file', mailDirectory: resolve('data/mail'),
    coverDirectory: resolve(process.env.COVER_DIRECTORY || 'data/covers'),
    audioDirectory: resolve(process.env.AUDIO_DIRECTORY || 'data/narration'),
    audioWorkDirectory: resolve(process.env.AUDIO_WORK_DIRECTORY || 'data/narration-work'),
    ffmpegPath: process.env.FFMPEG_PATH || undefined,
    privateBookDirectory: resolve(process.env.PRIVATE_BOOK_DIRECTORY || 'data/private-books'),
    stripeKey, webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  };
}
