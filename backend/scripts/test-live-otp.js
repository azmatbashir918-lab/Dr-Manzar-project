// Explicitly opt-in: sends two real emails to the supplied recipient.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {loadConfig} from '../src/config.js';
import {openDatabase} from '../src/db.js';
import {createApp} from '../src/app.js';
import {createMailer} from '../src/mail.js';
import {email as emailSchema} from '../src/schemas.js';

if(!process.argv.includes('--send')||!process.env.OTP_TEST_EMAIL){
  console.error('Explicit --send and OTP_TEST_EMAIL are required. This test sends two emails.');process.exit(1);
}
const recipient=emailSchema.parse(process.env.OTP_TEST_EMAIL),config=loadConfig();
if(config.mailMode!=='resend')throw Error('Set MAIL_MODE=resend for the live provider test.');
const name='otp_smoke_'+randomBytes(8).toString('hex');
let db,server;
try{
  db=await openDatabase({uri:config.mongoUri,name});
  const delivered=[],mail=createMailer(config);
  server=createApp({db,config:{...config,privateTesting:false,disableRateLimits:true},sendMail:async message=>{await mail(message);delivered.push(message);}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const endpoint=`http://127.0.0.1:${server.address().port}/api/v1`,password=randomBytes(24).toString('hex');
  async function post(path,body){const response=await fetch(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return{status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
  const code=()=>delivered.at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
  assert.equal((await post('/auth/register',{name:'OTP integration test',email:recipient,password,acceptTerms:true,language:'en'})).status,202);
  assert.equal(delivered.length,1,'Resend did not accept the signup email');
  assert.equal((await post('/auth/verify-email',{email:recipient,code:code()})).status,200);
  const session=await post('/auth/login',{email:recipient,password});assert.equal(session.status,200);
  console.log('PASS: Resend accepted signup OTP; MongoDB verification and sign-in succeeded.');
  await post('/auth/forgot-password',{email:recipient});assert.equal(delivered.length,2,'Resend did not accept the reset email');
  const grant=await post('/auth/verify-reset-otp',{email:recipient,code:code()});assert.equal(grant.status,200);
  const changed=randomBytes(24).toString('hex');assert.equal((await post('/auth/reset-password',{resetToken:grant.data.resetToken,password:changed})).status,200);
  assert.equal((await post('/auth/login',{email:recipient,password})).status,401);
  assert.equal((await post('/auth/login',{email:recipient,password:changed})).status,200);
  const revoked=await fetch(endpoint+'/auth/me',{headers:{cookie:session.cookie}});assert.equal(revoked.status,401);
  assert.equal((await post('/auth/reset-password',{resetToken:grant.data.resetToken,password})).status,400);
  console.log('PASS: Resend accepted reset OTP; password changed, old session revoked, replay rejected.');
  console.log('Provider acceptance verified. Inbox arrival must be confirmed by the recipient.');
}catch{
  console.error('Live OTP test failed. Check MongoDB access, Resend sender permissions and quota. No credentials or codes are logged.');process.exitCode=1;
}finally{
  if(server)await new Promise(done=>server.close(done));
  if(db){
    if(name.startsWith('otp_smoke_')&&/^otp_smoke_[a-f0-9]{16}$/.test(name))await db.database.dropDatabase();
    await db.close();
    console.log('Isolated OTP test database removed; application accounts were not modified.');
  }
}
