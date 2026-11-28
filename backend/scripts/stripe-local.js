import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify,parseEnv} from 'node:util';
import {createStripeClient} from '../src/stripe-client.js';

const root=resolve(import.meta.dirname,'..'),cliConfig=join(root,'data/stripe-cli/active-config.toml');
const shim=process.env.STRIPE_CLI_SHIM||join(process.env.APPDATA||'', 'npm/node_modules/@stripe/cli/bin/shim.js');
const run=promisify(execFile);
function field(text,name){
  const value=text.match(new RegExp('^\\s*'+name+'\\s*=\\s*(.+)$','m'))?.[1]?.trim();
  if(!value)return '';
  if(value.startsWith("'")&&value.endsWith("'"))return value.slice(1,-1);
  if(value.startsWith('"'))return JSON.parse(value);
  return '';
}
const redact=text=>text.replace(/\b[a-z]{2,8}_(?:test|live)_[A-Za-z0-9_]+|whsec_[A-Za-z0-9_]+/g,'[secret withheld]');
try{
  let configText='';try{configText=readFileSync(cliConfig,'utf8');}catch{}
  const envPath=join(root,'.env'),configured=parseEnv(readFileSync(envPath,'utf8'));
  const key=configured.STRIPE_SECRET_KEY||field(configText,'test_mode_api_key');
  if(!/^(sk|rk|rkcs)_test_/.test(key))throw Error('Test sandbox credentials missing');
  if(process.argv.includes('--configure')){
    const {stdout,stderr}=await run(process.execPath,[shim,'listen','--print-secret','--config',cliConfig],{cwd:root,env:{...process.env,STRIPE_API_KEY:key},windowsHide:true,timeout:30000,maxBuffer:1024*1024});
    const secret=(stdout+'\n'+stderr).match(/whsec_[A-Za-z0-9_]+/)?.[0];if(!secret)throw Error('Signing secret unavailable');
    const path=envPath;let envText=readFileSync(path,'utf8');const existing=parseEnv(envText).STRIPE_SECRET_KEY||'';
    if(existing&&existing!==key)throw Error('Refusing to replace an existing application key');
    for(const [name,value]of Object.entries({STRIPE_SECRET_KEY:key,STRIPE_WEBHOOK_SECRET:secret})){
      const line=name+'='+JSON.stringify(value),pattern=new RegExp('^'+name+'=.*$','m');envText=pattern.test(envText)?envText.replace(pattern,line):envText+'\n'+line+'\n';
    }
    writeFileSync(path,envText,{mode:0o600});
    mkdirSync(join(root,'data/stripe-cli'),{recursive:true});
    writeFileSync(join(root,'data/stripe-cli/sandbox-info.json'),JSON.stringify({accountId:field(configText,'account_id'),claimUrl:field(configText,'sandbox_claim_url'),expiresAt:field(configText,'sandbox_expires_at')},null,2),{mode:0o600});
    console.log('Stripe test key and webhook signing secret configured privately in backend/.env.');
  }else if(process.argv.includes('--check')){
    const client=createStripeClient(key);await client.checkout.sessions.list({limit:1});
    console.log('Stripe sandbox API authentication succeeded. No payment was created.');
  }else if(process.argv.includes('--listen')){
    const child=spawn(process.execPath,[shim,'listen','--latest','--events','checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,charge.refunded','--forward-to','http://127.0.0.1:8000/api/v1/payments/webhook','--config',cliConfig],{cwd:root,env:{...process.env,STRIPE_API_KEY:key},windowsHide:true,stdio:['ignore','pipe','pipe']});
    for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>process.stdout.write(redact(chunk.toString())));
    child.on('error',()=>{console.error('Unable to start Stripe webhook forwarding.');process.exitCode=1;});
    child.on('exit',code=>{process.exitCode=code||0;});
    for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill());
  }else console.log('Use --configure, --check or --listen. Test-only sandbox credentials are read from ignored local data.');
}catch{
  console.error('Stripe local setup failed. Check the CLI installation, private sandbox profile, network access and existing .env settings. No secrets were printed.');process.exitCode=1;
}
