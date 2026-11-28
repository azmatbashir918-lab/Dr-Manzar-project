// Creates and expires one genuine TEST Checkout Session. No card is charged.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {spawn} from 'node:child_process';
import {PDFDocument} from 'pdf-lib';
import {loadConfig} from '../src/config.js';
import {createStripeClient} from '../src/stripe-client.js';
import {openDatabase} from '../src/db.js';
import {createApp} from '../src/app.js';
import {hashPassword} from '../src/security.js';

const config=loadConfig(),stripe=createStripeClient(config.stripeKey),name='stripe_smoke_'+randomBytes(8).toString('hex');
if(!stripe||!config.webhookSecret)throw Error('Configure test Stripe and its webhook first.');
let db,server,listener,root,sessionId;
try{
  db=await openDatabase({uri:config.mongoUri,name});root=await mkdtemp(join(tmpdir(),'manzar-stripe-'));
  const books=join(root,'books');await mkdir(books);
  const userId=randomUUID(),bookId=randomUUID(),fileId=randomUUID(),password=randomBytes(24).toString('hex'),now=Date.now();
  const doc=await PDFDocument.create();doc.addPage().drawText('Dr Manzar sandbox integration test.');const pdf=Buffer.from(await doc.save());
  await writeFile(join(books,fileId+'.pdf'),pdf,{mode:0o600});
  await db.insert('users',{id:userId,email:'stripe-smoke@example.invalid',name:'Stripe smoke test',password_hash:await hashPassword(password),role:'reader',verified:1,suspended:0,language:'en',profile:{},marketing:0,created_at:now});
  await db.insert('private_book_files',{id:fileId,book_id:bookId,language:'en',filename:fileId+'.pdf',bytes:pdf.length,page_count:1,sha256:createHash('sha256').update(pdf).digest('hex'),uploaded_by:userId,created_at:now});
  const payload={slug:'stripe-sandbox-smoke-test',status:'published',category:'Test',translations:{en:{title:'Dr Manzar TEST integration book',body:'Disposable integration test book.',audioUrl:'https://example.com/test.mp3'}},digitalAvailable:true,priceMinor:500,currency:'usd',digitalFileIds:{en:fileId}};
  await db.insert('content',{id:bookId,kind:'books',slug:payload.slug,status:'published',payload,published_payload:payload,published_slug:payload.slug,created_at:now,updated_at:now});
  server=createApp({db,config:{...config,privateTesting:false,disableRateLimits:true,privateBookDirectory:books},sendMail:async()=>{}}).listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}/api/v1`;
  const shim=process.env.STRIPE_CLI_SHIM||join(process.env.APPDATA||'','npm/node_modules/@stripe/cli/bin/shim.js');
  listener=spawn(process.execPath,[shim,'listen','--latest','--events','checkout.session.expired','--forward-to',base+'/payments/webhook','--config',resolve('data/stripe-cli/active-config.toml')],{windowsHide:true,env:{...process.env,STRIPE_API_KEY:config.stripeKey},stdio:['ignore','pipe','pipe']});
  await new Promise((resolveReady,reject)=>{
    let output='';const timer=setTimeout(()=>reject(Error('Webhook listener not ready')),25000);
    const read=chunk=>{output+=chunk.toString();if(output.includes('Ready!')){clearTimeout(timer);resolveReady();}};
    listener.stdout.on('data',read);listener.stderr.on('data',read);listener.once('error',()=>{clearTimeout(timer);reject(Error('Listener failed'));});listener.once('exit',()=>{clearTimeout(timer);reject(Error('Listener stopped'));});
  });
  const login=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'stripe-smoke@example.invalid',password})});assert.equal(login.status,200);
  const session=await login.json(),cookie=login.headers.get('set-cookie').split(';')[0],attemptId=randomUUID();
  async function checkout(){const response=await fetch(base+'/payments/checkout',{method:'POST',headers:{'Content-Type':'application/json',cookie,'x-csrf-token':session.csrfToken},body:JSON.stringify({bookId,attemptId})});assert.equal(response.status,201);return response.json();}
  const order=await checkout(),repeated=await checkout();assert.equal(order.orderId,repeated.orderId);assert.equal(await db.count('orders'),1);
  const stored=await db.one('orders',{id:order.orderId});sessionId=stored.stripe_session;
  const remote=await stripe.checkout.sessions.retrieve(sessionId);assert.equal(remote.livemode,false);assert.equal(remote.mode,'payment');assert.equal(remote.amount_total,500);assert.equal(remote.metadata.orderId,stored.id);
  console.log('PASS: genuine Stripe TEST Checkout created; amount/order verified; repeated attempt reused one session.');
  await stripe.checkout.sessions.expire(sessionId);sessionId=null;
  const deadline=Date.now()+30000;let failed=false;
  while(Date.now()<deadline){if((await db.one('orders',{id:stored.id})).status==='failed'){failed=true;break;}await new Promise(done=>setTimeout(done,500));}
  assert.equal(failed,true,'Signed test webhook did not update the order');assert.equal(await db.count('entitlements'),0);
  console.log('PASS: real signed Stripe expiry webhook reached API; order failed and no PDFs were granted.');
  console.log('A successful card payment still requires completing hosted TEST Checkout in a browser.');
}catch{
  console.error('Live Stripe test failed. Check test-key permissions, webhook listener, MongoDB and network access. No secrets are logged.');process.exitCode=1;
}finally{
  if(sessionId)await stripe.checkout.sessions.expire(sessionId).catch(()=>{});
  listener?.kill();
  if(server)await new Promise(done=>server.close(done));
  if(db){if(/^stripe_smoke_[a-f0-9]{16}$/.test(name))await db.database.dropDatabase();await db.close();}
  if(root){const delta=relative(resolve(tmpdir()),resolve(root));if(delta&&!delta.startsWith('..')&&!isAbsolute(delta)&&delta.startsWith('manzar-stripe-'))await rm(root,{recursive:true,force:true});}
  console.log('Disposable test database/files removed; application accounts and books were not changed.');
}
