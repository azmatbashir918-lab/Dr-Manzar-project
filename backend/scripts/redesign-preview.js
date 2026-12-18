// Disposable browser-QA server. Never reads .env or connects to the project database.
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {randomUUID,randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {existsSync} from 'node:fs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {PDFDocument} from 'pdf-lib';
import Stripe from 'stripe';
import ffmpeg from 'ffmpeg-static';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {stat} from 'node:fs/promises';
import {openDatabase} from '../src/db.js';
import {createApp} from '../src/app.js';
import {hashPassword} from '../src/security.js';

const backend=fileURLToPath(new URL('../',import.meta.url));
const binary=join(backend,'tools/mongodb/mongod.exe');
const replica=await MongoMemoryReplSet.create({binary:{version:'8.2.6',...(existsSync(binary)?{systemBinary:binary}:{})},replSet:{count:1,storageEngine:'wiredTiger'}});
const name='redesign_qa_'+randomUUID().replaceAll('-','');
const db=await openDatabase({uri:replica.getUri(),name});
const root=await mkdtemp(join(tmpdir(),'manzar-redesign-qa-'));
const config={origin:'http://127.0.0.1:5188',disableRateLimits:true,mfaKey:randomBytes(32),privateBookDirectory:join(root,'books'),coverDirectory:join(root,'covers'),audioDirectory:join(root,'audio'),audioWorkDirectory:join(root,'work'),webhookSecret:'whsec_isolated_qa_fixture'};
for(const key of ['privateBookDirectory','coverDirectory','audioDirectory','audioWorkDirectory'])await mkdir(config[key],{recursive:true});
const password=await hashPassword('isolated-qa-password-123');
const ids={pdfowner:randomUUID(),phoneowner:randomUUID(),memberreader:randomUUID(),expiredmember:randomUUID(),portalowner:randomUUID(),portaleditor:randomUUID(),portalurdu:randomUUID(),securityowner:randomUUID(),securityreader:randomUUID(),securitycancel:randomUUID(),typographyowner:randomUUID(),urduowner:randomUUID(),menuowner:randomUUID(),menueditor:randomUUID(),articlebuyer:randomUUID(),articleowner:randomUUID(),auditowner:randomUUID(),reader:'00000000-0000-4000-8000-000000000101',owner:'00000000-0000-4000-8000-000000000102',order:'00000000-0000-4000-8000-000000000201'};
for(const role of ['memberreader','expiredmember','portalowner','portaleditor','portalurdu','reader','owner','pdfowner','phoneowner','auditowner','articlebuyer','articleowner','menuowner','menueditor','urduowner','typographyowner','securityowner','securityreader','securitycancel'])await db.insert('users',{id:ids[role],name:role==='owner'?'QA Administrator':'QA Reader',email:`${role}@qa.example`,password_hash:password,role:['portalowner','portalurdu','owner','pdfowner','phoneowner','auditowner','articleowner','menuowner','urduowner','typographyowner','securityowner'].includes(role)?'owner':['menueditor','portaleditor'].includes(role)?'editor':'reader',verified:1,suspended:0,language:'en',profile:{},marketing:0,terms_version:'1.1',created_at:Date.now()});
for(const role of ['memberreader','expiredmember'])await db.insert('memberships',{user_id:ids[role],plan:'articles-monthly',livemode:false,stripe_subscription_id:'sub_qa_'+role,last_paid_invoice_id:'in_qa_'+role,status:'active',paid_period_start:Date.now()-3600000,paid_through:Date.now()+(role==='memberreader'?3600000:-1000),cancel_at_period_end:false,revoked_at:null});
for(let i=1;i<=4;i++){
  const id=`00000000-0000-4000-8000-00000000000${i}`,fileId=randomUUID(),filename=randomUUID()+'.pdf',pdf=await PDFDocument.create();pdf.addPage().drawText('Isolated QA edition - not a real publication');const bytes=Buffer.from(await pdf.save());await writeFile(join(config.privateBookDirectory,filename),bytes);
  await db.insert('private_book_files',{id:fileId,book_id:id,language:'en',filename,bytes:bytes.length,page_count:1,created_at:Date.now()});
  const payload={slug:`qa-edition-${i}`,status:'published',category:['Novels','Travel','Essays','Social & Culture'][i-1],featured:i<4,digitalAvailable:true,priceMinor:500+i*100,currency:'usd',digitalFileIds:{en:fileId},translations:{en:{title:`QA edition ${i}`,summary:'Isolated browser-testing content. This is not an actual published book.',body:'This temporary edition verifies the library layout, reader access and purchase flow. It is never inserted into the project database.',audioUrl:'https://example.com/qa-audio.mp3'},ur:{title:`جانچ کا نسخہ ${i}`,summary:'صرف علیحدہ جانچ کے لیے عارضی مواد۔ یہ حقیقی شائع شدہ کتاب نہیں ہے۔',body:'یہ عارضی نسخہ صرف ویب سائٹ کی جانچ کے لیے ہے۔',audioUrl:'https://example.com/qa-urdu.mp3'}}};
  await db.insert('content',{id,kind:'books',slug:payload.slug,published_slug:payload.slug,status:'published',payload,published_payload:payload,created_at:Date.now()-i*1000,updated_at:Date.now()});
  if(i===1){await db.insert('orders',{id:ids.order,user_id:ids.reader,book_id:id,status:'paid',amount:600,currency:'usd',created_at:Date.now()});await db.insert('entitlements',{id:randomUUID(),user_id:ids.reader,order_id:ids.order,file_id:fileId,language:'en',title:'QA edition 1',created_at:Date.now(),revoked_at:null});}
}
const paidArticleId='00000000-0000-4000-8000-000000000301',paidArticleOrder='00000000-0000-4000-8000-000000000302';
const paidPayload={slug:'qa-paid-article',status:'published',paid:true,priceMinor:500,currency:'usd',category:'Literature',translations:{}};
for(const language of ['en','ur']){
  const id=randomUUID(),filename=id+'.mp3',destination=join(config.audioDirectory,filename);
  await promisify(execFile)(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.3',destination],{windowsHide:true});
  await db.insert('narration_uploads',{id,filename,language,bytes:(await stat(destination)).size,private:1,created_at:Date.now()});
  paidPayload.translations[language]={title:language==='en'?'QA paid article':'جانچ کا قیمتی مضمون',summary:'Paid article QA fixture.',preview:'Public article preview.',body:'PAID_PRIVATE_BODY_QA '+language,audioUrl:'/api/v1/media/narration/'+filename};
}
await db.insert('content',{id:paidArticleId,kind:'articles',slug:paidPayload.slug,published_slug:paidPayload.slug,status:'published',payload:paidPayload,published_payload:paidPayload,created_at:Date.now(),updated_at:Date.now()});
await db.insert('orders',{id:paidArticleOrder,user_id:ids.articlebuyer,article_id:paidArticleId,content_kind:'articles',status:'paid',amount:500,currency:'usd',created_at:Date.now()});
await db.insert('article_editions',{order_id:paidArticleOrder,article_id:paidArticleId,payload:paidPayload});
for(const [kind,slug,title]of [['articles','qa-article','QA article'],['blogs','qa-blog','QA journal note'],['videos','qa-video','QA reading'],['pages','about','About the Author'],['pages','privacy','Privacy policy']]){
  const payload={slug,status:'published',category:'Literature',digitalAvailable:false,translations:{en:{title,summary:'This is isolated QA content, not approved editorial copy.',body:'The approved author photograph, biography and other editorial details must be supplied by the project owner.\n\nThis disposable fixture tests readable paragraphs and preserves the real database.',audioUrl:'https://example.com/qa-audio.mp3'},ur:{title:'جانچ کی تحریر',summary:'صرف جانچ کے لیے عارضی مواد۔',body:'یہ عارضی مواد صرف ویب سائٹ کی جانچ کے لیے استعمال کیا گیا ہے۔',audioUrl:'https://example.com/qa-urdu.mp3'}}};
  await db.insert('content',{id:randomUUID(),kind,slug,published_slug:slug,status:'published',payload,published_payload:payload,created_at:Date.now(),updated_at:Date.now()});
}
const signer=new Stripe('sk_test_isolated_fixture'),sessions=new Map();
const stripe={webhooks:signer.webhooks,checkout:{sessions:{create:async(payload,{idempotencyKey})=>{
  if(!sessions.has(idempotencyKey))sessions.set(idempotencyKey,{id:'cs_qa_'+randomUUID(),url:'https://checkout.stripe.com/isolated-qa-fixture',mode:'payment',livemode:false});return sessions.get(idempotencyKey);
}}}};
const mailbox=new Map(),mailboxPath=resolve(backend,'../output/qa/mailbox.json');
await mkdir(resolve(backend,'../output/qa'),{recursive:true});
await writeFile(mailboxPath,'{}');
const sendMail=async message=>{if(!message.to.endsWith('@qa.example'))throw Error('Only synthetic QA mail is supported');const purpose=message.text.includes('reset-password')?'reset':'verify';mailbox.set(message.to+':'+purpose,message.text.match(/\b[0-9]{6}\b/)?.[0]);await writeFile(mailboxPath,JSON.stringify(Object.fromEntries(mailbox)));};
const server=createApp({db,config,sendMail,stripe}).listen(8188,'127.0.0.1',()=>console.log('Disposable redesign QA API ready on 8188; no project credentials or data used.'));
let stopping=false;
async function stop(){if(stopping)return;stopping=true;await new Promise(done=>server.close(done));if(!name.startsWith('redesign_qa_'))throw Error('Unsafe QA cleanup');await db.database.dropDatabase();await db.close();await replica.stop();const delta=relative(resolve(tmpdir()),resolve(root));if(!delta||delta.startsWith('..')||isAbsolute(delta)||!delta.startsWith('manzar-redesign-qa-'))throw Error('Unsafe directory cleanup');await rm(root,{recursive:true,force:true});process.exit(0);}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>stop().catch(()=>process.exit(1)));
