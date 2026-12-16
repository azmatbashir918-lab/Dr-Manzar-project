import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {mkdtemp,writeFile,readFile,readdir,rm,unlink,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {MongoClient} from 'mongodb';
import {PDFDocument,PDFName} from 'pdf-lib';
import sharp from 'sharp';
import ffmpeg from 'ffmpeg-static';
import Stripe from 'stripe';
import {openDatabase} from '../../src/db.js';
import {loadConfig} from '../../src/config.js';
import {startServer} from '../../src/server.js';

import {createApp} from '../../src/app.js';
import {hashPassword,digest,token} from '../../src/security.js';
import {base32,totp,verifyTotp,seal,unseal} from '../../src/totp.js';
import {createMailer} from '../../src/mail.js';
import {blankContent,contentPayload,cleanContent} from '../../../frontend/src/content-form.js';

let replica,client,encoded;
const password='migration-test-password-123',signer=new Stripe('sk_test_fixture'),secret='whsec_fixture',run=promisify(execFile);
before(async()=>{
  replica=await MongoMemoryReplSet.create({binary:{version:'8.2.6',...(process.env.MONGOMS_SYSTEM_BINARY?{systemBinary:process.env.MONGOMS_SYSTEM_BINARY}:{})},replSet:{count:1,storageEngine:'wiredTiger'}});
  client=new MongoClient(replica.getUri());await client.connect();encoded=await hashPassword(password);
});
after(async()=>{await client?.close();await replica?.stop();});
async function fixture(t,options={}){
  const name='test_manzar_'+randomUUID().replaceAll('-',''),db=await openDatabase({client,name}),root=await mkdtemp(join(tmpdir(),'manzar-mongo-'));
  const mail=[],config={origin:'http://localhost:5173',mfaKey:randomBytes(32),disableRateLimits:true,privateBookDirectory:join(root,'books'),coverDirectory:join(root,'covers'),audioDirectory:join(root,'audio'),audioWorkDirectory:join(root,'work'),webhookSecret:secret,...options};
  if(options.serveFrontend){config.frontendDirectory=join(root,'web');await mkdir(config.frontendDirectory);await writeFile(join(config.frontendDirectory,'index.html'),'<html>React shell</html>');await writeFile(join(config.frontendDirectory,'asset.js'),'/* built asset */');}
  let access={};
  let n=0;
  for(const role of ['owner','editor','reader','other'])await db.insert('users',{id:randomUUID(),email:role+'@example.com',name:role,password_hash:encoded,role:role==='other'?'reader':role,verified:1,suspended:0,language:'en',profile:{},marketing:0,consent_at:null,terms_version:'1.1',created_at:Date.now()});
  const checkoutSessions=new Map();
  const server=createApp({db,config,sendMail:async m=>{if(options.failMail)throw Error('Provider unavailable');mail.push(m);},stripe:{webhooks:signer.webhooks,checkout:{sessions:{create:async(payload,{idempotencyKey})=>{
    if(!checkoutSessions.has(idempotencyKey))checkoutSessions.set(idempotencyKey,{id:'cs_'+randomUUID(),url:'https://checkout.stripe.com/test',mode:'payment',livemode:false});
    if(options.throwAfterCheckoutOnce){options.throwAfterCheckoutOnce=false;throw Error('Remote accepted; response lost');}
    return checkoutSessions.get(idempotencyKey);
  }}}}}).listen(0,'127.0.0.1');
  await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}/api/v1`;
  if(config.privateTesting){
    const gate=await fetch(base+'/testing-access',{method:'POST',redirect:'manual',headers:{Origin:config.origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({username:config.testAccessUser,password:config.testAccessPassword})});
    assert.equal(gate.status,303);access={cookie:gate.headers.get('set-cookie').split(';')[0]};
  }

  t.after(async()=>{await new Promise(done=>server.close(done));if(!name.startsWith('test_manzar_'))throw Error('Unsafe DB cleanup');await db.database.dropDatabase();const delta=relative(resolve(tmpdir()),resolve(root));if(!delta||delta.startsWith('..')||isAbsolute(delta)||!delta.startsWith('manzar-mongo-'))throw Error('Unsafe file cleanup');await rm(root,{recursive:true,force:true});});
  async function api(path,{method='GET',body,actor,csrf=true,raw=false,headers={}}={}){
    const res=await fetch((path.startsWith('/api/')?base.replace('/api/v1',''):base)+path,{method,headers:{...access,...(config.publicStaging?{Origin:config.origin}:{}),...(body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:{}),...(actor?{cookie:[access.cookie,actor.cookie].filter(Boolean).join('; '),...(csrf?{'x-csrf-token':actor.csrfToken}:{})}:{}),...headers},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});
    if(raw)return res;return{status:res.status,data:res.status===204?null:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0],headers:res.headers};
  }
  async function primary(role){return api('/auth/login',{method:'POST',body:{email:role+'@example.com',password}});}
  async function login(role){
    let result=await primary(role),setupSecret,recoveryCodes;
    if(result.status===202){const challenge=result.data.challenge;const setup=await api('/auth/mfa/setup',{method:'POST',body:{challenge}});assert.equal(setup.status,200);setupSecret=setup.data.secret;result=await api('/auth/mfa/verify',{method:'POST',body:{challenge,code:totp(setupSecret)}});recoveryCodes=result.data.recoveryCodes;}
    assert.equal(result.status,200);return{cookie:result.cookie,csrfToken:result.data.csrfToken,user:result.data.user,setupSecret,recoveryCodes};
  }
  const reader=await login('reader'),other=await login('other');
  const staffSessions={};
  async function staff(role='owner'){return staffSessions[role]||=(await login(role));}
  function draft(slug='item-'+(++n)){return{slug,status:'draft',translations:{en:{title:'Original title',body:'Sample text',audioUrl:'https://example.com/en.mp3'},ur:{title:'اردو عنوان',body:'متن',audioUrl:'https://example.com/ur.mp3'}}};}
  async function book(actor){const result=await api('/admin/content/books',{method:'POST',body:draft(),actor});assert.equal(result.status,201);return result.data.item;}
  async function pdf(label='Private PDF'){const d=await PDFDocument.create();d.addPage().drawText(label);return Buffer.from(await d.save());}
  async function upload(path,bytes,{actor,field='document',filename='book.pdf',mime='application/pdf',csrf=true,second=false,extra=false}={}){
    const body=new FormData();if(bytes!==null)body.append(field,new Blob([bytes],{type:mime}),filename);
    if(second)body.append(field,new Blob([bytes],{type:mime}),filename);if(extra)body.append('unexpected','value');
    return api(path,{method:'POST',body,actor,csrf});
  }
  async function edition(item,actor,language='en'){
    const bytes=await pdf(language),result=await upload(`/admin/books/${item.id}/files/${language}`,bytes,{actor});assert.equal(result.status,201);return{...result.data.file,bytesData:bytes};
  }
  async function save(item,actor,changes={}){
    const {id,kind,createdAt,updatedAt,...body}=item;
    const result=await api('/admin/content/'+id,{method:'PUT',body:{...body,...changes},actor});return result;
  }
  async function sale(){const owner=await staff(),item=await book(owner),en=await edition(item,owner,'en'),ur=await edition(item,owner,'ur');
    const saved=await save(item,owner,{digitalAvailable:true,priceMinor:1000,currency:'usd',digitalFileIds:{en:en.id,ur:ur.id}});assert.equal(saved.status,200);
    assert.equal((await api(`/admin/content/${item.id}/publish`,{method:'POST',body:{},actor:owner})).status,200);return{owner,item,en,ur};
  }
  async function checkout(item){const r=await api('/payments/checkout',{method:'POST',body:{bookId:item.id},actor:reader});assert.equal(r.status,201);return r.data.orderId;}
  async function event(orderId,type='checkout.session.completed',paid=true){const o=await db.one('orders',{id:orderId});return{id:'evt_'+randomUUID(),type,livemode:false,data:{object:{id:o.stripe_session,mode:'payment',payment_status:paid?'paid':'unpaid',amount_total:o.amount,currency:o.currency,payment_intent:'pi_'+orderId,metadata:{orderId}}}};}
  const refund=(id,full=true)=>({id:'evt_'+randomUUID(),type:'charge.refunded',data:{object:{payment_intent:'pi_'+id,amount:1000,amount_refunded:full?1000:200,refunded:full}}});
  async function webhook(e,forged=false){const body=JSON.stringify({livemode:false,...e}),res=await fetch(base+'/payments/webhook',{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':forged?'forged':signer.webhooks.generateTestHeaderString({payload:body,secret})},body});await res.arrayBuffer();return res.status;}
  const library=()=>api('/library',{actor:reader});
  const link=(id,actor=reader,csrf=true)=>api(`/library/${id}/download-links`,{method:'POST',body:{},actor,csrf});
  async function paid(){const s=await sale(),orderId=await checkout(s.item);assert.equal(await webhook(await event(orderId)),200);return{...s,orderId};}
  return{db,config,root,mail,api,primary,login,reader,other,staff,draft,book,pdf,upload,edition,save,sale,checkout,event,refund,webhook,library,link,paid,base,checkoutSessions,access};
}

test('featured books persist through publishing and public filters never expose drafts or private file ids',async t=>{
  const f=await fixture(t),owner=await f.staff(),book=await f.book(owner);
  const saved=await f.save(book,owner,{featured:true});assert.equal(saved.status,200);assert.equal(saved.data.item.featured,true);
  assert.equal((await f.api('/content/books?featured=true')).data.items.length,0);
  assert.equal((await f.api(`/admin/content/${book.id}/publish`,{method:'POST',body:{},actor:owner})).status,200);
  const featured=await f.api('/content/books?featured=true');assert.equal(featured.status,200);assert.deepEqual(featured.data.items.map(item=>item.id),[book.id]);assert.equal(featured.data.items[0].digitalFileIds,undefined);
  await f.save(saved.data.item,owner,{featured:false});
  assert.equal((await f.api('/content/books?featured=true')).data.items.length,1,'unpublished edits do not change live featured flag');
  assert.equal((await f.api(`/admin/content/${book.id}/publish`,{method:'POST',body:{},actor:owner})).status,200);
  assert.equal((await f.api('/content/books?featured=true')).data.items.length,0);
});

test('confirmed book ownership prevents another purchase; full refund permits buying again',async t=>{
  const f=await fixture(t),{item,orderId}=await f.paid(),count=await f.db.database.collection('orders').countDocuments();
  const duplicate=await f.api('/payments/checkout',{method:'POST',body:{bookId:item.id},actor:f.reader});
  assert.equal(duplicate.status,409);assert.match(duplicate.data.error.message,/already own/);assert.equal(await f.db.database.collection('orders').countDocuments(),count);
  assert.equal(await f.webhook(f.refund(orderId,false)),200);
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{bookId:item.id},actor:f.reader})).status,409);
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{bookId:item.id},actor:f.other})).status,201);
  assert.equal(await f.webhook(f.refund(orderId)),200);
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{bookId:item.id},actor:f.reader})).status,201);
});

test('blogs support authorized draft/publish and catalogue search, categories, sorting and pagination',async t=>{
  const f=await fixture(t),owner=await f.staff();
  assert.equal((await f.api('/admin/content/blogs',{method:'POST',actor:f.reader,body:f.draft('forbidden')})).status,403);
  const draft=await f.api('/admin/content/blogs',{method:'POST',actor:owner,body:f.draft('journal-draft')});assert.equal(draft.status,201);
  assert.equal((await f.api('/content/blogs/journal-draft')).status,404);
  const records=[];
  for(const [slug,title,category]of [['journal-z','Zeta','Travel'],['journal-a','Alpha','Travel'],['journal-b','Beta','Essays']]){
    const body=f.draft(slug);body.category=category;body.translations.en.title=title;
    const result=await f.api('/admin/content/blogs',{method:'POST',actor:owner,body});assert.equal(result.status,201);records.push(result.data.item);
    assert.equal((await f.api(`/admin/content/${result.data.item.id}/publish`,{method:'POST',body:{},actor:owner})).status,200);
  }
  const first=await f.api('/content/blogs?category=Travel&sort=title&limit=1');assert.equal(first.status,200);assert.equal(first.data.total,2);assert.equal(first.data.items[0].slug,'journal-a');assert.deepEqual(first.data.categories,['Essays','Travel']);
  const second=await f.api('/content/blogs?category=Travel&sort=title&limit=1&offset=1');assert.equal(second.data.items[0].slug,'journal-z');
  const search=await f.api('/content/blogs?q=Beta');assert.equal(search.data.total,1);assert.equal(search.data.items[0].slug,'journal-b');
  assert.equal((await f.api('/content/blogs/journal-a')).status,200);
  assert.equal((await f.api('/content/blogs?sort=invalid')).status,400);assert.equal((await f.api('/content/blogs?language=invalid')).status,400);
});

test('an old pending checkout cannot be resumed after another order grants ownership',async t=>{
  const f=await fixture(t),{item}=await f.sale(),attemptId=randomUUID();
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{bookId:item.id,attemptId},actor:f.reader})).status,201);
  const paid=await f.checkout(item);assert.equal(await f.webhook(await f.event(paid)),200);
  const resume=await f.api('/payments/checkout',{method:'POST',body:{bookId:item.id,attemptId},actor:f.reader});
  assert.equal(resume.status,409);assert.match(resume.data.error.message,/already own/);
});

async function articleSale(f){
  const owner=await f.staff(),source=join(f.root,'article-narration.wav');
  await run(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.6','-c:a','pcm_s16le',source]);
  const body={...f.draft('paid-article'),paid:true,priceMinor:1000,currency:'usd'};
  for(const language of ['en','ur']){
    const upload=await f.upload('/admin/uploads/article-narration/'+language,await readFile(source),{actor:owner,field:'audio',filename:'voice.wav',mime:'audio/wav'});assert.equal(upload.status,201);
    body.translations[language].audioUrl=upload.data.audio.url;body.translations[language].preview='Public preview '+language;body.translations[language].body='hiddenorchidphrase Full paid article '+language;
  }
  const result=await f.api('/admin/content/articles',{method:'POST',body,actor:owner});assert.equal(result.status,201);
  assert.equal((await f.api(`/admin/content/${result.data.item.id}/publish`,{method:'POST',body:{},actor:owner})).status,200);
  return{item:result.data.item,owner};
}

test('paid article previews, searches and raw media never expose full text or narration',async t=>{
  const f=await fixture(t),{item,owner}=await articleSale(f);
  for(const path of ['/content/articles','/content/articles/'+item.slug]){
    const result=await f.api(path);assert.equal(result.status,200);assert.equal(JSON.stringify(result.data).includes('hiddenorchidphrase'),false);assert.equal(JSON.stringify(result.data).includes('/media/narration/'),false);
  }
  assert.equal((await f.api('/content/articles?q=hiddenorchidphrase')).data.total,0);
  assert.equal((await f.api(`/articles/${item.id}/read`)).status,401);assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);
  assert.equal((await f.api(`/articles/${item.id}/narration/en?preview=1`,{actor:f.reader})).status,403);
  const raw=await f.api(item.translations.en.audioUrl,{raw:true});assert.equal(raw.status,404);assert.equal((await f.api(item.translations.en.audioUrl,{method:'HEAD',raw:true})).status,404);
  const staff=await f.api(`/articles/${item.id}/narration/en?preview=1`,{actor:owner,raw:true});assert.equal(staff.status,200);assert.match(staff.headers.get('cache-control'),/private, no-store/);await staff.arrayBuffer();
});

test('confirmed article purchases unlock both languages and seeking; refunds revoke article text and audio',async t=>{
  const f=await fixture(t),{item}=await articleSale(f),attemptId=randomUUID();
  const create=()=>f.api('/payments/checkout',{method:'POST',body:{articleId:item.id,attemptId},actor:f.reader});
  const started=await create();assert.equal(started.status,201);assert.equal((await create()).data.orderId,started.data.orderId);
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{articleId:item.id,priceMinor:1},actor:f.reader})).status,400);
  assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);
  const event=await f.event(started.data.orderId);assert.equal(await f.webhook(event),200);assert.equal(await f.webhook(event),200);
  const read=await f.api(`/articles/${item.id}/read`,{actor:f.reader});assert.equal(read.status,200);assert.match(read.data.item.translations.en.body,/hiddenorchidphrase/);assert.match(read.data.item.translations.ur.body,/hiddenorchidphrase/);assert.equal(read.data.item.translations.en.audioUrl,`/api/v1/articles/${item.id}/narration/en`);
  assert.match(read.headers.get('cache-control'),/private, no-store/);
  assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.other})).status,403);
  const audio=await f.api(`/articles/${item.id}/narration/en`,{actor:f.reader,headers:{Range:'bytes=0-15'},raw:true});assert.equal(audio.status,206);assert.equal((await audio.arrayBuffer()).byteLength,16);assert.match(audio.headers.get('cache-control'),/private, no-store/);
  const list=await f.api('/articles/purchases',{actor:f.reader});assert.equal(list.data.items.length,1);assert.equal(list.data.items[0].id,item.id);assert.equal(JSON.stringify(list.data).includes('hiddenorchidphrase'),false);
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{articleId:item.id},actor:f.reader})).status,409);
  assert.equal(await f.webhook(f.refund(started.data.orderId,false)),200);assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,200);
  assert.equal(await f.webhook(f.refund(started.data.orderId)),200);assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);assert.equal((await f.api(`/articles/${item.id}/narration/en`,{actor:f.reader,raw:true})).status,403);assert.equal((await f.api('/articles/purchases',{actor:f.reader})).data.items.length,0);
  assert.equal(await f.webhook(event),200);assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);
});

test('purchased article snapshot survives editing, unpublishing and price changes',async t=>{
  const f=await fixture(t),{item,owner}=await articleSale(f);
  const checkout=await f.api('/payments/checkout',{method:'POST',body:{articleId:item.id},actor:f.reader});assert.equal(checkout.status,201);assert.equal(await f.webhook(await f.event(checkout.data.orderId)),200);
  const translations=structuredClone(item.translations);translations.en.body='Replacement article';
  assert.equal((await f.save(item,owner,{translations,priceMinor:2000})).status,200);
  assert.equal((await f.api(`/admin/content/${item.id}/unpublish`,{method:'POST',body:{},actor:owner})).status,200);
  assert.equal((await f.api('/content/articles/'+item.slug)).status,404);
  const read=await f.api(`/articles/${item.id}/read`,{actor:f.reader});assert.equal(read.status,200);assert.match(read.data.item.translations.en.body,/hiddenorchidphrase/);
  assert.equal((await f.db.one('orders',{id:checkout.data.orderId})).amount,1000);
});

test('paid article publishing requires price, full text and private narration',async t=>{
  const f=await fixture(t),owner=await f.staff(),body={...f.draft('article-not-ready'),paid:true};
  const created=await f.api('/admin/content/articles',{method:'POST',body,actor:owner});assert.equal(created.status,201);
  assert.equal((await f.api(`/admin/content/${created.data.item.id}/publish`,{method:'POST',body:{},actor:owner})).status,400);
  const saved=await f.save(created.data.item,owner,{priceMinor:1000,currency:'usd'});assert.equal(saved.status,200);
  assert.equal((await f.api(`/admin/content/${created.data.item.id}/publish`,{method:'POST',body:{},actor:owner})).status,400);
});

test('Render private gate protects frontend and API; health and signed webhook remain reachable',async t=>{
  const f=await fixture(t,{privateTesting:true,production:true,testAccessUser:'reviewer',testAccessPassword:'private-testing-long-password',serveFrontend:true});
  const root=f.base.replace('/api/v1',''),cookie=f.access.cookie;
  assert.equal((await fetch(root+'/en/books',{redirect:'manual'})).status,303);
  const health=await fetch(f.base+'/health');assert.equal(health.status,200);
  assert.deepEqual(await health.json(),{status:'ok'});
  assert.equal(health.headers.get('cache-control'),'no-store');
  assert.equal(health.headers.get('www-authenticate'),null);
  for(const path of ['/content/books','/users/me','/admin/content/books','/health/','/HEALTH','/health/extra'])assert.equal((await fetch(f.base+path)).status,401,path);
  for(const method of ['HEAD','POST','PUT','PATCH','DELETE'])assert.equal((await fetch(f.base+'/health',{method})).status,401,method);
  assert.equal((await fetch(f.base+'/orders',{headers:{cookie}})).status,401);
  assert.equal((await fetch(f.base+'/admin/content/books',{headers:{cookie}})).status,401);
  assert.equal((await fetch(root+'/healthz')).status,200);
  const page=await fetch(root+'/ur/books',{headers:{cookie}});assert.equal(page.status,200);assert.match(await page.text(),/React shell/);assert.match(page.headers.get('x-robots-tag'),/noindex/);
  assert.equal((await fetch(root+'/asset.js',{headers:{cookie}})).status,200);
  assert.equal((await fetch(f.base+'/unknown',{headers:{cookie}})).status,404);
  assert.equal((await f.api('/auth/login',{method:'POST',body:{email:'reader@example.com',password}})).headers.get('set-cookie').includes('Secure'),true);
  assert.equal(await f.webhook({id:'evt_invalid',type:'unknown',data:{object:{}}},true),400);
});

test('tester access uses a separate secure cookie, rejects CSRF/tampering and never challenges Basic auth',async t=>{
  const f=await fixture(t,{privateTesting:true,production:true,testAccessUser:'reviewer',testAccessPassword:'private-testing-long-password',serveFrontend:true});
  const request=(path,options={})=>fetch(f.base+path,{redirect:'manual',...options});
  const denied=await request('/content/books');assert.equal(denied.status,401);assert.equal(denied.headers.get('www-authenticate'),null);assert.equal((await denied.json()).error.code,'TEST_ACCESS_REQUIRED');
  const page=await request('/testing-access');assert.equal(page.status,200);const html=await page.text();assert.ok(!html.includes(f.config.testAccessPassword));assert.ok(!/localStorage|sessionStorage/.test(html));
  const body=new URLSearchParams({username:'reviewer',password:f.config.testAccessPassword});
  for(const origin of [undefined,'https://evil.example'])assert.equal((await request('/testing-access',{method:'POST',headers:{...(origin?{Origin:origin}:{})},body})).status,403);
  const wrong=await request('/testing-access',{method:'POST',headers:{Origin:f.config.origin},body:new URLSearchParams({username:'reviewer',password:'incorrect'})});assert.equal(wrong.status,401);assert.equal(wrong.headers.get('www-authenticate'),null);
  const login=await request('/testing-access',{method:'POST',headers:{Origin:f.config.origin},body});assert.equal(login.status,303);
  const raw=login.headers.get('set-cookie');for(const attribute of ['__Host-manzar_testing=','HttpOnly','Secure','SameSite=Lax','Path=/'])assert.ok(raw.includes(attribute),attribute);assert.ok(!raw.includes(f.config.testAccessPassword));
  const cookie=raw.split(';')[0];assert.equal((await request('/content/books',{headers:{cookie}})).status,200);
  assert.equal((await request('/orders',{headers:{cookie}})).status,401);
  const actor=await f.staff();assert.equal((await f.api('/admin/users',{actor})).status,200);
  assert.equal((await f.api('/users/me',{method:'PATCH',actor:f.reader,csrf:false,body:{name:'No CSRF'}})).status,403);
  assert.equal((await request('/content/books',{headers:{cookie:cookie+'bad'}})).status,401);
  const now=Date.now;try{Date.now=()=>now()+4*60*60*1000+1;assert.equal((await request('/content/books',{headers:{cookie}})).status,401);}finally{Date.now=now;}

  assert.equal((await request('/content/books',{headers:{Authorization:'Basic '+Buffer.from('reviewer:'+f.config.testAccessPassword).toString('base64')}})).status,401);
  assert.equal((await request('/testing-access/logout',{method:'POST',headers:{Origin:'https://evil.example',cookie}})).status,403);
  const logout=await request('/testing-access/logout',{method:'POST',headers:{Origin:f.config.origin,cookie}});assert.equal(logout.status,204);assert.match(logout.headers.get('set-cookie'),/Expires=Thu, 01 Jan 1970/);
});

test('tester origin policy supports canonical navigation and ignores spoofed proxy headers',async t=>{
  const f=await fixture(t,{privateTesting:true,production:true,origin:'https://dev.manzarulhaque.com',testAccessUser:'reviewer',testAccessPassword:'private-testing-long-password'});
  const body=()=>new URLSearchParams({username:'reviewer',password:f.config.testAccessPassword});
  for(const headers of [{},{'X-Forwarded-Host':'untrusted.example','X-Forwarded-Proto':'http'}]){
    const page=await fetch(f.base+'/testing-access',{headers});assert.equal(page.status,200);
    const html=await page.text();assert.ok(html.includes('action="https://dev.manzarulhaque.com/api/v1/testing-access"'));
    assert.ok(html.includes('window.location.origin'));assert.ok(html.includes('window.location.replace'));
    assert.ok(!html.includes(f.config.testAccessPassword));assert.ok(!html.includes('untrusted.example'));
    assert.equal(page.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
    assert.match(page.headers.get('content-security-policy'),/script-src 'nonce-/);
    assert.match(page.headers.get('content-security-policy'),/form-action https:\/\/dev\.manzarulhaque\.com/);
  }
  assert.equal((await fetch(f.base+'/testing-access',{method:'HEAD'})).status,200);
  for(const headers of [
    {'X-Forwarded-Host':'dev.manzarulhaque.com','X-Forwarded-Proto':'https'},
    {Referer:'https://dev.manzarulhaque.com/'},
    {Origin:'https://manzar-dev-backend.onrender.com','X-Forwarded-Host':'dev.manzarulhaque.com'},
    {Origin:'null'}, {Origin:'https://dev.manzarulhaque.com.evil.example'},
  ]){
    const response=await fetch(f.base+'/testing-access',{method:'POST',redirect:'manual',headers,body:body()});
    assert.equal(response.status,403);assert.equal((await response.json()).error.code,'TEST_ACCESS_ORIGIN');
  }
  const allowed=await fetch(f.base+'/testing-access',{method:'POST',redirect:'manual',headers:{Origin:f.config.origin,'X-Forwarded-Host':'untrusted.example','X-Forwarded-Proto':'http'},body:body()});
  assert.equal(allowed.status,303);assert.match(allowed.headers.get('set-cookie'),/__Host-manzar_testing=/);
  assert.equal((await fetch(f.base+'/health')).status,200);
});

test('public staging serves guests without tester access but preserves account, admin, CSRF and private file controls',async t=>{
 const f=await fixture(t,{publicStaging:true,production:true,serveFrontend:true}),root=f.base.replace('/api/v1','');
 const guest=await fetch(root+'/en/books');assert.equal(guest.status,200);assert.match(await guest.text(),/React shell/);assert.equal(guest.headers.get('set-cookie'),null);assert.equal(guest.headers.get('www-authenticate'),null);assert.match(guest.headers.get('x-robots-tag'),/noindex/);
 const stale=await fetch(root+'/en/books',{headers:{cookie:'__Host-manzar_testing=invalid'}});assert.equal(stale.status,200);assert.equal(stale.headers.get('set-cookie'),null);
 assert.equal((await fetch(f.base+'/content/books')).status,200);assert.equal((await fetch(f.base+'/health')).status,200);
 assert.ok((await(await fetch(root+'/robots.txt')).text()).includes('Disallow: /'));
 for(const path of ['/testing-access','/testing-access/logout'])for(const method of ['GET','POST','HEAD']){const response=await fetch(f.base+path,{method});assert.equal(response.status,404);assert.equal(response.headers.get('set-cookie'),null);assert.equal(response.headers.get('location'),null);}
 for(const path of ['/orders','/library','/articles/purchases','/admin/users','/admin/session']){const response=await fetch(f.base+path);assert.equal(response.status,401,path);assert.equal(response.headers.get('www-authenticate'),null);}
 assert.equal((await fetch(f.base+'/admin/uploads/covers',{method:'POST',headers:{Origin:f.config.origin}})).status,401);
 const response=await fetch(f.base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'reader@example.com',password})});assert.equal(response.status,403);
 assert.equal((await f.api('/users/me',{method:'PATCH',actor:f.reader,body:{name:'Safe edit'},headers:{Origin:'https://evil.example'}})).status,403);
 assert.equal((await f.api('/users/me',{method:'PATCH',actor:f.reader,csrf:false,body:{name:'No CSRF'}})).status,403);
 assert.equal((await f.api('/admin/users',{actor:f.reader})).status,403);
 const primary=await f.primary('owner');assert.equal(primary.status,202);assert.equal(primary.cookie,undefined);
 const owner=await f.staff();assert.equal((await f.api('/admin/users',{actor:owner})).status,200);
 const login=await f.primary('reader');assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/HttpOnly/);assert.match(login.headers.get('set-cookie'),/Secure/);assert.match(login.headers.get('set-cookie'),/SameSite=Lax/);
 for(const path of ['/media/private-books/hidden.pdf','/downloads/not-a-token'])assert.notEqual((await fetch(f.base+path)).status,200);
 const status=await f.api('/payments/status');assert.deepEqual(status.data,{mode:'test',ready:true});
});

test('staging database isolation inspects real scoped MongoDB privileges before writes',async t=>{
 const database='existing_client_database',username='scope_'+randomUUID().replaceAll('-',''),secretPassword='isolated-database-fixture-password';
 await client.db('admin').command({createUser:username,pwd:secretPassword,roles:[{role:'readWrite',db:database}]});
 const scopedClient=new MongoClient(replica.getUri(),{auth:{username,password:secretPassword},authSource:'admin'});
 t.after(async()=>{await scopedClient.close();await client.db(database).dropDatabase();await client.db('admin').command({dropUser:username});});
 const isolated=await openDatabase({client:scopedClient,name:database,enforceDatabaseScope:true});assert.equal(isolated.kind,'mongodb');
 await client.db('admin').command({updateUser:username,roles:[{role:'readWriteAnyDatabase',db:'admin'}]});
 const broadClient=new MongoClient(replica.getUri(),{auth:{username,password:secretPassword},authSource:'admin'});t.after(()=>broadClient.close());
 await assert.rejects(openDatabase({client:broadClient,name:database,enforceDatabaseScope:true}),{code:'DB_SCOPE_VIOLATION'});
});

test('public health fails safely with 503 and recovers without opening protected APIs',async t=>{
  const f=await fixture(t,{privateTesting:true,production:true,testAccessUser:'reviewer',testAccessPassword:'private-testing-long-password'});
  const command=f.db.database.command;
  f.db.database.command=async()=>{throw Error('sensitive database connection and credential details');};
  try{
    const health=await fetch(f.base+'/health');assert.equal(health.status,503);
    assert.equal(health.headers.get('cache-control'),'no-store');
    assert.deepEqual(await health.json(),{status:'unavailable'});
    assert.equal((await fetch(f.base+'/content/books')).status,401);
  }finally{f.db.database.command=command;}
  const recovered=await fetch(f.base+'/health?probe=ready');assert.equal(recovered.status,200);
  assert.deepEqual(await recovered.json(),{status:'ok'});
});

test('GridFS restores private PDFs after disposable disk loss without bypassing ownership',async t=>{
  const f=await fixture(t,{mediaStorageMode:'mongodb'}),s=await f.paid();
  assert.equal(await f.db.database.collection('media.files').countDocuments(),2);
  await unlink(join(f.root,'books',s.en.id+'.pdf'));
  await unlink(join(f.root,'books',s.ur.id+'.pdf'));
  const item=(await f.library()).data.items.find(i=>i.language==='en');
  assert.equal((await f.link(item.id,f.other)).status,404);
  const url=(await f.link(item.id)).data.url,result=await f.api(url,{actor:f.reader,raw:true});
  assert.equal(result.status,200);assert.deepEqual(Buffer.from(await result.arrayBuffer()),s.en.bytesData);
});

test('GridFS restores covers and narration after cache loss; failed metadata leaves no durable file',async t=>{
  const f=await fixture(t,{mediaStorageMode:'mongodb'}),actor=await f.staff();
  const image=await sharp({create:{width:10,height:10,channels:3,background:'red'}}).png().toBuffer();
  const cover=await f.upload('/admin/uploads/covers',image,{actor,field:'cover',filename:'cover.png',mime:'image/png'});assert.equal(cover.status,201);
  const filename=cover.data.cover.url.split('/').at(-1);await unlink(join(f.root,'covers',filename));
  const restored=await f.api(cover.data.cover.url,{raw:true});assert.equal(restored.status,200);await restored.arrayBuffer();
  const source=join(f.root,'voice.wav');await run(ffmpeg,['-f','lavfi','-i','sine=frequency=440:duration=1','-y',source],{windowsHide:true});
  const audio=await f.upload('/admin/uploads/narration/en',await readFile(source),{actor,field:'audio',filename:'voice.wav',mime:'audio/wav'});assert.equal(audio.status,201);
  await unlink(join(f.root,'audio',audio.data.audio.url.split('/').at(-1)));
  const response=await f.api(audio.data.audio.url,{raw:true,headers:{Range:'bytes=0-9'}});assert.equal(response.status,206);await response.arrayBuffer();
  const insert=f.db.insert;f.db.insert=(name,...args)=>name==='audit'?Promise.reject(new Error('Audit unavailable')):insert(name,...args);
  assert.equal((await f.upload('/admin/uploads/covers',image,{actor,field:'cover',filename:'cover.png',mime:'image/png'})).status,500);
  assert.equal(await f.db.database.collection('media.files').countDocuments(),2);
});

test('Render email uses HTTPS and fails safely without leaking provider responses',async()=>{
  let captured;
  const config={mailMode:'resend',resendApiKey:'test-only',mailFrom:'Author <author@example.com>'};
  const mail=createMailer(config,async(url,options)=>{captured={url,options};return{ok:true};});
  await mail({to:'reader@example.com',subject:'Verify',text:'Verification link'});
  assert.equal(captured.url,'https://api.resend.com/emails');assert.equal(captured.options.method,'POST');assert.deepEqual(JSON.parse(captured.options.body).to,['reader@example.com']);
  await assert.rejects(createMailer(config,async()=>({ok:false}))({to:'reader@example.com'}),/Email provider rejected/);
  await assert.rejects(createMailer(config,async()=>({ok:false,status:403,json:async()=>({name:'validation_error',message:'You can only send testing emails to your own email address (private@example.com). secret-key-must-not-leak'})}))({to:'reader@example.com'}),error=>{
    assert.equal(error.deliveryReason,'test_recipient_restricted');assert.equal(error.providerStatus,403);assert.equal(error.message.includes('private@example.com'),false);assert.equal(error.message.includes('secret-key'),false);return true;
  });
});

test('native MongoDB replica set, indexes and transaction rollback',async t=>{
  const f=await fixture(t);assert.equal(f.db.kind,'mongodb');
  assert.deepEqual((await f.api('/health')).data,{status:'ok'});
  await assert.rejects(f.db.transaction(async()=>{await f.db.insert('audit',{id:'rollback',action:'test'});await f.db.insert('users',{id:randomUUID(),email:'reader@example.com'});}),e=>e.code===11000);
  assert.equal(await f.db.one('audit',{id:'rollback'}),null);
  const index=await f.db.database.collection('sessions').indexes();assert.ok(index.some(i=>i.expireAfterSeconds===0));
});
test('registration, neutral duplicates, email verification and single-use tokens',async t=>{
  const f=await fixture(t),body={name:'New reader',email:'new@example.com',password,acceptTerms:true,language:'ur'};
  assert.equal((await f.api('/auth/register',{method:'POST',body})).status,202);
  assert.equal((await f.api('/auth/login',{method:'POST',body:{email:body.email,password}})).status,403);
  const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];
  assert.equal((await f.api('/auth/verify-email',{method:'POST',body:{email:body.email,code}})).status,200);
  assert.equal((await f.api('/auth/verify-email',{method:'POST',body:{email:body.email,code}})).status,400);
  assert.equal((await f.api('/auth/register',{method:'POST',body})).status,202);
  const r=await f.api('/auth/login',{method:'POST',body:{email:body.email,password}});assert.equal(r.status,200);assert.equal(r.data.user.password_hash,undefined);assert.equal(r.data.user.language,'ur');
});
test('profile updates require origin and CSRF; reader cannot promote self',async t=>{
  const f=await fixture(t);
  assert.equal((await f.api('/users/me',{method:'PATCH',body:{name:'Changed'},actor:f.reader,csrf:false})).status,403);
  assert.equal((await f.api('/users/me',{method:'PATCH',body:{name:'Changed'},actor:f.reader,headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await f.api('/users/me',{method:'PATCH',body:{role:'owner'},actor:f.reader})).status,400);
  const r=await f.api('/users/me',{method:'PATCH',body:{profile:{interests:['Travel']},marketingConsent:true},actor:f.reader});assert.deepEqual(r.data.user.profile.interests,['Travel']);assert.equal(r.data.user.marketingConsent,true);
});
test('password reset expires old sessions and outstanding challenges',async t=>{
  const f=await fixture(t);await f.api('/auth/forgot-password',{method:'POST',body:{email:'reader@example.com'}});
  const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];
  const verified=await f.api('/auth/verify-reset-otp',{method:'POST',body:{email:'reader@example.com',code}});assert.equal(verified.status,200);
  const resetToken=verified.data.resetToken;
  assert.equal((await f.api('/auth/reset-password',{method:'POST',body:{resetToken,password}})).status,200);
  assert.equal((await f.api('/auth/me',{actor:f.reader})).status,401);
  assert.equal((await f.api('/auth/reset-password',{method:'POST',body:{resetToken,password}})).status,400);
});

test('email OTP has no plaintext database value and expires without relying on TTL cleanup',async t=>{
  const f=await fixture(t),email='new-code@example.com';
  await f.api('/auth/register',{method:'POST',body:{name:'OTP reader',email,password,acceptTerms:true,language:'en'}});
  const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1],user=await f.db.one('users',{email}),row=await f.db.one('email_otps',{user_id:user.id,purpose:'verify'});
  assert.equal(row.code_hash.length,64);assert.notEqual(row.code_hash,digest(code));assert.equal(Object.hasOwn(row,'code'),false);
  assert.ok(row.expires_on instanceof Date);assert.equal((await f.api('/auth/verify-email',{method:'POST',body:{email,code:'12345'}})).status,400);
  await f.db.update('email_otps',{user_id:user.id,purpose:'verify'},{$set:{code_expires_at:1}});
  assert.equal((await f.api('/auth/verify-email',{method:'POST',body:{email,code}})).status,400);
  assert.equal((await f.db.one('users',{id:user.id})).verified,0);
});

test('resend cooldown, hourly limit and code replacement are enforced per account',async t=>{
  const f=await fixture(t),email='reader@example.com',body={email};
  await f.api('/auth/forgot-password',{method:'POST',body});
  const first=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];
  await Promise.all(Array.from({length:3},()=>f.api('/auth/forgot-password',{method:'POST',body})));
  assert.equal(f.mail.length,1);
  const old=await f.db.one('email_otps',{purpose:'reset'});
  await f.db.update('email_otps',{purpose:'reset'},{$set:{last_sent_at:Date.now()-61000}});
  await f.api('/auth/forgot-password',{method:'POST',body});assert.equal(f.mail.length,2);
  const newer=await f.db.one('email_otps',{purpose:'reset'});assert.notEqual(newer.generation,old.generation);
  const second=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];
  if(first!==second)assert.equal((await f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code:first}})).status,400);
  await f.db.update('email_otps',{purpose:'reset'},{$set:{sends:5,last_sent_at:Date.now()-61000}});
  await f.api('/auth/forgot-password',{method:'POST',body});assert.equal(f.mail.length,2);
  assert.equal((await f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code:second}})).status,200);
});

test('five concurrent wrong OTP guesses lock verification and resends cannot reset the budget',async t=>{
  const f=await fixture(t),email='reader@example.com';await f.api('/auth/forgot-password',{method:'POST',body:{email}});
  const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1],wrong=code==='000000'?'999999':'000000';
  const guesses=await Promise.all(Array.from({length:5},()=>f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code:wrong}})));
  assert.ok(guesses.every(r=>r.status===400));assert.equal((await f.db.one('email_otps',{purpose:'reset'})).attempts,5);
  assert.equal((await f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code}})).status,400);
  await f.db.update('email_otps',{purpose:'reset'},{$set:{last_sent_at:Date.now()-61000}});
  await f.api('/auth/forgot-password',{method:'POST',body:{email}});assert.equal(f.mail.length,1);
  await f.db.update('email_otps',{purpose:'reset'},{$set:{attempt_window_at:Date.now()-901000}});
  await f.api('/auth/forgot-password',{method:'POST',body:{email}});assert.equal(f.mail.length,2);
  const fresh=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];assert.equal((await f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code:fresh}})).status,200);
});

test('concurrent correct OTP and reset grant redemption accept once; passwords and MFA challenges change atomically',async t=>{
  const f=await fixture(t),email='owner@example.com',challenge=await f.primary('owner');
  await f.api('/auth/forgot-password',{method:'POST',body:{email}});const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];
  const results=await Promise.all([1,2].map(()=>f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code}})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);const resetToken=results.find(r=>r.status===200).data.resetToken;
  assert.equal((await f.api('/auth/reset-password',{method:'POST',body:{resetToken,password:'short'}})).status,400);
  const changed='new-otp-password-123456';
  const resets=await Promise.all([1,2].map(()=>f.api('/auth/reset-password',{method:'POST',body:{resetToken,password:changed}})));
  assert.deepEqual(resets.map(r=>r.status).sort(),[200,400]);
  assert.equal((await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:challenge.data.challenge}})).status,401);
  assert.equal((await f.primary('owner')).status,401);
  const login=await f.api('/auth/login',{method:'POST',body:{email,password:changed}});assert.equal(login.status,202);assert.equal(login.data.mfaRequired,true);
});

test('OTP purpose/user isolation, expired reset grants, suspension and legacy link rejection',async t=>{
  const f=await fixture(t),email='new-isolated@example.com';await f.api('/auth/register',{method:'POST',body:{name:'Isolation reader',email,password,acceptTerms:true}});
  const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];
  assert.equal((await f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code}})).status,400);
  assert.equal((await f.api('/auth/verify-email',{method:'POST',body:{email:'other@example.com',code}})).status,400);
  assert.equal((await f.api('/auth/verify-email',{method:'POST',body:{token:'a'.repeat(64)}})).status,400);
  await f.api('/auth/forgot-password',{method:'POST',body:{email:'reader@example.com'}});
  const resetCode=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];const grant=await f.api('/auth/verify-reset-otp',{method:'POST',body:{email:'reader@example.com',code:resetCode}});
  await f.db.updateMany('tokens',{purpose:'reset-otp'},{$set:{expires_at:1}});
  assert.equal((await f.api('/auth/reset-password',{method:'POST',body:{resetToken:grant.data.resetToken,password}})).status,400);
  await f.db.update('users',{email},{$set:{suspended:1}});
  assert.equal((await f.api('/auth/verify-email',{method:'POST',body:{email,code}})).status,400);
});

test('delivery failure keeps neutral responses and invalidates unsent codes',async t=>{
  const f=await fixture(t,{failMail:true});
  const existing=await f.api('/auth/forgot-password',{method:'POST',body:{email:'reader@example.com'}}),absent=await f.api('/auth/forgot-password',{method:'POST',body:{email:'missing@example.com'}});
  assert.equal(existing.status,202);assert.deepEqual(existing.data,absent.data);assert.equal(f.mail.length,0);
  assert.equal((await f.db.one('email_otps',{purpose:'reset'})).code_hash,null);
});

test('requesting a replacement reset code revokes the previously verified reset authorization',async t=>{
  const f=await fixture(t),email='reader@example.com';await f.api('/auth/forgot-password',{method:'POST',body:{email}});
  const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1],grant=await f.api('/auth/verify-reset-otp',{method:'POST',body:{email,code}});
  await f.db.update('email_otps',{purpose:'reset'},{$set:{last_sent_at:Date.now()-61000}});
  await f.api('/auth/forgot-password',{method:'POST',body:{email}});
  assert.equal((await f.api('/auth/reset-password',{method:'POST',body:{resetToken:grant.data.resetToken,password}})).status,400);
  assert.equal((await f.api('/auth/me',{actor:f.reader})).status,200);
});
test('staff password alone grants no session; enrolment encrypts secrets and enforces MFA',async t=>{
  const f=await fixture(t),first=await f.primary('owner');assert.equal(first.status,202);assert.equal(first.cookie,undefined);
  const setup=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:first.data.challenge}});
  const done=await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:first.data.challenge,code:totp(setup.data.secret)}});assert.equal(done.status,200);assert.equal(done.data.recoveryCodes.length,10);
  assert.notEqual((await f.db.one('mfa_secrets',{user_id:done.data.user.id})).encrypted_secret,setup.data.secret);
  assert.equal((await f.api('/admin/users',{actor:{cookie:done.cookie}})).status,200);
  const raw=token();await f.db.insert('sessions',{token_hash:digest(raw),user_id:done.data.user.id,csrf:'csrf',expires_at:Date.now()+60000,mfa_verified:0});
  assert.equal((await f.api('/admin/users',{actor:{cookie:`manzar_session=${raw}`}})).status,403);
});
test('concurrent MFA code attempts accept only once; recovery codes cannot replay',async t=>{
  const f=await fixture(t),owner=await f.staff();let next=await f.primary('owner');
  const code=totp(owner.setupSecret,(Math.floor(Date.now()/30000)+1)*30000),body={challenge:next.data.challenge,code};
  const results=await Promise.all([f.api('/auth/mfa/verify',{method:'POST',body}),f.api('/auth/mfa/verify',{method:'POST',body})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);
  next=await f.primary('owner');const recovery={challenge:next.data.challenge,code:owner.recoveryCodes[0]};assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:recovery})).status,200);
  next=await f.primary('owner');assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{...recovery,challenge:next.data.challenge}})).status,401);
});
test('MFA lockout survives fresh challenges and expired challenges fail',async t=>{
  const f=await fixture(t),actor=await f.staff();
  for(let i=0;i<5;i++){const r=await f.primary('owner');assert.equal(r.status,202);assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:r.data.challenge,code:'invalid-code'}})).status,i<4?401:429);}
  const locked=await f.primary('owner');assert.equal(locked.status,429);
  assert.equal(locked.data.error.code,'MFA_LOCKED');assert.ok(locked.data.error.lockedUntil>Date.now());
  assert.ok(Number(locked.headers.get('retry-after'))>0);
  const state=await f.db.one('mfa_attempts',{user_id:actor.user.id});assert.equal(state.locked_until,locked.data.error.lockedUntil);
  await f.primary('owner');assert.equal((await f.db.one('mfa_attempts',{user_id:actor.user.id})).locked_until,state.locked_until);
  await f.db.update('mfa_attempts',{user_id:actor.user.id},{$set:{locked_until:Date.now()-1}});
  const resumed=await f.primary('owner');assert.equal(resumed.status,202);
  assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:resumed.data.challenge,code:actor.recoveryCodes[0]}})).status,200);
  const editor=await f.primary('editor');await f.db.updateMany('mfa_challenges',{mode:'setup'},{$set:{expires_at:1}});
  assert.equal((await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:editor.data.challenge}})).status,401);
});

test('correct authenticator code works after four invalid setup attempts and clears failures',async t=>{
  const f=await fixture(t),first=await f.primary('owner'),setup=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:first.data.challenge}});
  for(let i=0;i<4;i++)assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:first.data.challenge,code:'invalid-code'}})).status,401);
  const done=await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:first.data.challenge,code:totp(setup.data.secret)}});
  assert.equal(done.status,200);assert.equal(done.data.recoveryCodes.length,10);
  const state=await f.db.one('mfa_attempts',{user_id:done.data.user.id});assert.equal(state.failures,0);assert.equal(state.locked_until,0);assert.equal(state.pending_setup_secret,undefined);
});

test('fifth failed setup immediately reports lock; correct code works after expiry with a fresh challenge and same QR key',async t=>{
  const f=await fixture(t),first=await f.primary('owner'),setup=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:first.data.challenge}});
  let fifth;
  for(let i=0;i<5;i++)fifth=await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:first.data.challenge,code:'invalid-code'}});
  assert.equal(fifth.status,429);assert.equal(fifth.data.error.code,'MFA_LOCKED');assert.equal(fifth.cookie,undefined);
  assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:first.data.challenge,code:totp(setup.data.secret)}})).status,429);
  const user=await f.db.one('users',{email:'owner@example.com'});assert.equal(await f.db.count('mfa_secrets',{user_id:user.id}),0);
  await f.db.update('mfa_attempts',{user_id:user.id},{$set:{locked_until:Date.now()-1}});
  const fresh=await f.primary('owner'),repeated=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:fresh.data.challenge}});
  assert.equal(repeated.data.secret,setup.data.secret);
  assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:first.data.challenge,code:totp(setup.data.secret)}})).status,401);
  assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:fresh.data.challenge,code:totp(setup.data.secret)}})).status,200);
});

test('restarting unfinished authenticator setup reuses its encrypted key without resetting attempt counters',async t=>{
  const f=await fixture(t),first=await f.primary('owner'),setup=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:first.data.challenge}});
  await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:first.data.challenge,code:'invalid-code'}});
  const next=await f.primary('owner'),repeated=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:next.data.challenge}});
  assert.equal(repeated.data.secret,setup.data.secret);
  const user=await f.db.one('users',{email:'owner@example.com'}),state=await f.db.one('mfa_attempts',{user_id:user.id});
  assert.equal(state.failures,1);assert.notEqual(state.pending_setup_secret,setup.data.secret);
});

test('pending authenticator setup key expires and changes when the password changes',async t=>{
  const f=await fixture(t),first=await f.primary('owner'),setup=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:first.data.challenge}});
  const user=await f.db.one('users',{email:'owner@example.com'});
  await f.db.update('mfa_attempts',{user_id:user.id},{$set:{pending_setup_expires_at:1}});
  const next=await f.primary('owner'),expired=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:next.data.challenge}});
  assert.notEqual(expired.data.secret,setup.data.secret);
  const changed='changed-authenticator-password-123';await f.db.update('users',{id:user.id},{$set:{password_hash:await hashPassword(changed)}});
  const login=await f.api('/auth/login',{method:'POST',body:{email:'owner@example.com',password:changed}}),fresh=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:login.data.challenge}});
  assert.notEqual(fresh.data.secret,expired.data.secret);
});
test('owner/editor permissions and suspension revoke customer sessions',async t=>{
  const f=await fixture(t),owner=await f.staff(),editor=await f.staff('editor');
  assert.equal((await f.api('/admin/users',{actor:editor})).status,403);assert.equal((await f.api('/admin/users',{actor:f.reader})).status,403);
  assert.equal((await f.api(`/admin/users/${f.reader.user.id}/status`,{method:'PATCH',body:{suspended:true,reason:'Testing suspension'},actor:owner})).status,200);
  assert.equal((await f.api('/auth/me',{actor:f.reader})).status,401);
  assert.equal((await f.api(`/admin/users/${owner.user.id}/status`,{method:'PATCH',body:{suspended:true,reason:'Cannot suspend owner'},actor:owner})).status,409);
});
test('draft preview, publish, draft/live isolation, restore and unpublish',async t=>{
  const f=await fixture(t),actor=await f.staff(),item=await f.book(actor);
  assert.equal((await f.api('/content/books/'+item.slug)).status,404);
  assert.equal((await f.api(`/admin/content/${item.id}/preview`,{actor})).data.readiness.canPublish,true);
  assert.equal((await f.api(`/admin/content/${item.id}/publish`,{method:'POST',body:{},actor})).status,200);
  const changed=await f.save(item,actor,{translations:{...item.translations,en:{...item.translations.en,title:'Draft rewrite'}}});assert.equal(changed.status,200);
  assert.equal((await f.api('/content/books/'+item.slug)).data.item.translations.en.title,'Original title');
  const revisions=(await f.api(`/admin/content/${item.id}/revisions`,{actor})).data.items;
  const revision=revisions.find(r=>r.snapshot.translations.en.title==='Original title');
  assert.equal((await f.api(`/admin/content/${item.id}/revisions/${revision.id}/restore`,{method:'POST',body:{},actor})).data.item.status,'draft');
  assert.equal((await f.api(`/admin/content/${item.id}/unpublish`,{method:'POST',body:{},actor})).status,200);assert.equal((await f.api('/content/books/'+item.slug)).status,404);
});

test('actual admin article form persists bilingual drafts, reloads and publishes through MongoDB',async t=>{
  const f=await fixture(t),actor=await f.staff(),form=blankContent();
  form.slug='my-first-article';form.category='Literature';
  form.translations.en={title:'My first article',summary:'A short introduction',body:'English paragraph one.\n\nEnglish paragraph two.',audioUrl:''};
  form.translations.ur={title:'میرا پہلا مضمون',summary:'مختصر تعارف',body:'اردو مضمون کا پہلا پیراگراف۔\n\nدوسرا پیراگراف۔',audioUrl:''};
  const body=cleanContent(form);
  assert.equal((await f.api('/admin/content/articles',{method:'POST',body,actor:f.reader})).status,403);
  assert.equal((await f.api('/admin/content/articles',{method:'POST',body,actor,csrf:false})).status,403);
  const created=await f.api('/admin/content/articles',{method:'POST',body,actor});assert.equal(created.status,201);
  const id=created.data.item.id,stored=await f.db.database.collection('content').findOne({id});
  assert.equal(stored.kind,'articles');assert.equal(stored.payload.translations.ur.body,form.translations.ur.body);
  assert.equal((await f.api('/content/articles/'+form.slug)).status,404);
  const reloaded=(await f.api('/admin/content/articles',{actor})).data.items.find(i=>i.id===id);
  assert.equal(reloaded.translations.en.body,form.translations.en.body);
  assert.equal((await f.api(`/admin/content/${id}/preview`,{actor})).data.readiness.canPublish,false);
  assert.equal((await f.api(`/admin/content/${id}/publish`,{method:'POST',body:{},actor})).status,400);
  const edited=contentPayload(reloaded);edited.translations.en.audioUrl='https://example.com/article-en.mp3';edited.translations.ur.audioUrl='https://example.com/article-ur.mp3';
  assert.equal((await f.api(`/admin/content/${id}`,{method:'PUT',body:cleanContent(edited),actor})).status,200);
  assert.equal((await f.api(`/admin/content/${id}/publish`,{method:'POST',body:{},actor})).status,200);
  const live=(await f.api('/content/articles/'+form.slug)).data.item;
  assert.equal(live.translations.ur.title,form.translations.ur.title);assert.equal(live.translations.en.body,form.translations.en.body);
  edited.translations.en.body='Unpublished changes';
  assert.equal((await f.api(`/admin/content/${id}`,{method:'PUT',body:cleanContent(edited),actor})).status,200);
  assert.equal((await f.api('/content/articles/'+form.slug)).data.item.translations.en.body,form.translations.en.body);
});

test('admin draft cannot silently discard article text entered without its language title',()=>{
  const form=blankContent();form.slug='untitled';form.translations.en.title='English title';form.translations.ur.body='نامکمل عنوان کے ساتھ اردو مضمون';
  assert.throws(()=>cleanContent(form),/عنوان/);
  form.translations.ur.body='';assert.equal(cleanContent(form).translations.ur,undefined);
});
test('publish validation and unique live slugs roll back revisions',async t=>{
  const f=await fixture(t),actor=await f.staff(),body=f.draft('reserved');
  const first=await f.api('/admin/content/articles',{method:'POST',body:{...body,status:'published'},actor});
  assert.equal((await f.save(first.data.item,actor,{slug:'working',status:'draft'})).status,200);
  const second=await f.api('/admin/content/articles',{method:'POST',body,actor});
  assert.equal((await f.api(`/admin/content/${second.data.item.id}/publish`,{method:'POST',body:{},actor})).status,409);
  assert.equal(await f.db.count('revisions',{content_id:second.data.item.id}),0);
  const bad=f.draft();delete bad.translations.en.audioUrl;
  const invalid=await f.api('/admin/content/articles',{method:'POST',body:bad,actor});assert.equal((await f.api(`/admin/content/${invalid.data.item.id}/publish`,{method:'POST',body:{},actor})).status,400);
});
test('bilingual search is literal and does not accept MongoDB operator injection',async t=>{
  const f=await fixture(t),actor=await f.staff();await f.api('/admin/content/articles',{method:'POST',body:{...f.draft(),status:'published'},actor});
  assert.equal((await f.api('/content/articles?q='+encodeURIComponent('اردو'))).data.items.length,1);
  assert.equal((await f.api('/content/articles?q='+encodeURIComponent('.*'))).data.items.length,0);
  assert.equal((await f.api('/auth/login',{method:'POST',body:{email:{$ne:null},password}})).status,400);
});
test('cover upload uses native MongoDB metadata, converts image and protects upload access',async t=>{
  const f=await fixture(t),actor=await f.staff(),bytes=await sharp({create:{width:30,height:45,channels:3,background:'#793044'}}).png().toBuffer();
  const route='/admin/uploads/covers',opts={actor,field:'cover',filename:'cover.png',mime:'image/png'};
  assert.equal((await f.upload(route,bytes,{...opts,actor:f.reader})).status,403);
  assert.equal((await f.upload(route,bytes,{...opts,csrf:false})).status,403);
  const r=await f.upload(route,bytes,opts);assert.equal(r.status,201);assert.equal(await f.db.count('cover_uploads'),1);
  const response=await f.api(r.data.cover.url,{raw:true});assert.equal(response.status,200);assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format,'webp');
  assert.equal((await f.upload(route,Buffer.from('<svg/>'),opts)).status,422);
  assert.equal((await f.upload(route,bytes,{...opts,second:true})).status,400);
});
test('cover database failure rolls back metadata and removes derivative',async t=>{
  const f=await fixture(t),actor=await f.staff(),bytes=await sharp({create:{width:10,height:10,channels:3,background:'#fff'}}).png().toBuffer();
  await f.db.database.command({collMod:'audit',validator:{_id:{$exists:false}}});
  assert.equal((await f.upload('/admin/uploads/covers',bytes,{actor,field:'cover',filename:'x.png',mime:'image/png'})).status,500);
  assert.equal(await f.db.count('cover_uploads'),0);assert.deepEqual(await readdir(f.config.coverDirectory),[]);
});
test('private PDFs parse, bind to book/language and remain staff-only',async t=>{
  const f=await fixture(t),actor=await f.staff(),item=await f.book(actor),file=await f.edition(item,actor,'ur');
  assert.equal((await f.api(`/admin/books/${item.id}/files/${file.id}/download`,{actor:f.reader})).status,403);
  const res=await f.api(`/admin/books/${item.id}/files/${file.id}/download`,{actor,raw:true});assert.equal(res.status,200);assert.deepEqual(Buffer.from(await res.arrayBuffer()),file.bytesData);
  assert.equal((await f.api(`/media/books/${file.id}.pdf`)).status,404);
  assert.equal((await f.save(item,actor,{digitalFileIds:{en:file.id}})).status,400);
  const js=await PDFDocument.create();js.addPage();js.addJavaScript('bad','app.alert("bad")');
  assert.equal((await f.upload(`/admin/books/${item.id}/files/en`,Buffer.from(await js.save()),{actor})).status,422);
});
test('narration is decoded to MP3, linked by language and supports seeking',async t=>{
  const f=await fixture(t),actor=await f.staff(),source=join(f.root,'voice.wav');
  await run(ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','sine=frequency=440:duration=0.6',source],{windowsHide:true});
  const r=await f.upload('/admin/uploads/narration/ur',await readFile(source),{actor,field:'audio',filename:'voice.wav',mime:'audio/wav'});assert.equal(r.status,201);assert.equal(await f.db.count('narration_uploads'),1);
  const response=await f.api(r.data.audio.url,{raw:true,headers:{Range:'bytes=0-31'}});assert.equal(response.status,206);await response.arrayBuffer();
  const item=await f.book(actor);assert.equal((await f.save(item,actor,{translations:{en:{title:'Wrong language',audioUrl:r.data.audio.url}}})).status,400);
  assert.deepEqual(await readdir(f.config.audioWorkDirectory),[]);
});
test('checkout snapshots editions; unpaid, forged and failed events never grant access',async t=>{
  const f=await fixture(t),s=await f.sale(),id=await f.checkout(s.item);
  assert.equal(await f.db.count('order_editions',{order_id:id}),2);assert.equal((await f.library()).data.items.length,0);
  assert.equal(await f.webhook(await f.event(id),true),400);
  assert.equal(await f.webhook(await f.event(id,'checkout.session.completed',false)),200);
  assert.equal(await f.webhook(await f.event(id,'checkout.session.async_payment_failed',false)),200);
  assert.equal((await f.library()).data.items.length,0);
});
test('concurrent signed payment events grant exactly once in MongoDB',async t=>{
  const f=await fixture(t),s=await f.sale(),id=await f.checkout(s.item),event=await f.event(id,'checkout.session.async_payment_succeeded');
  const results=await Promise.all([f.webhook(event),f.webhook(event)]);assert.deepEqual(results,[200,200]);
  assert.equal((await f.library()).data.items.length,2);assert.equal(await f.db.count('entitlements',{order_id:id}),2);
  assert.equal(await f.db.count('payment_events',{id:event.id}),1);
});
test('library and links enforce ownership, CSRF, expiry and one-time concurrent claims',async t=>{
  const f=await fixture(t);await f.paid();const item=(await f.library()).data.items[0];
  assert.equal((await f.api('/library')).status,401);assert.equal((await f.link(item.id,f.other)).status,404);assert.equal((await f.link(item.id,f.reader,false)).status,403);
  let url=(await f.link(item.id)).data.url;
  assert.equal((await f.api(url,{actor:f.other,raw:true})).status,404);
  await f.db.updateMany('download_links',{},{$set:{expires_at:1}});assert.equal((await f.api(url,{actor:f.reader,raw:true})).status,404);
  url=(await f.link(item.id)).data.url;
  const responses=await Promise.all([f.api(url,{actor:f.reader,raw:true}),f.api(url,{actor:f.reader,raw:true})]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,404]);
  const ok=responses.find(r=>r.status===200);assert.equal(ok.headers.get('cache-control'),'private, no-store');assert.match(ok.headers.get('content-disposition'),/^attachment/);await ok.arrayBuffer();
});
test('purchased edition stays immutable after book edits/unpublish',async t=>{
  const f=await fixture(t),s=await f.sale(),id=await f.checkout(s.item);
  await f.api(`/admin/content/${s.item.id}/unpublish`,{method:'POST',body:{},actor:s.owner});
  assert.equal(await f.webhook(await f.event(id)),200);
  const item=(await f.library()).data.items.find(i=>i.language==='en'),url=(await f.link(item.id)).data.url;
  const res=await f.api(url,{actor:f.reader,raw:true});assert.deepEqual(Buffer.from(await res.arrayBuffer()),s.en.bytesData);
});
test('refunds revoke old links and late payment cannot regrant; partial refund retains access',async t=>{
  const f=await fixture(t),s=await f.paid(),item=(await f.library()).data.items[0],url=(await f.link(item.id)).data.url;
  assert.equal(await f.webhook(f.refund(s.orderId,false)),200);assert.equal((await f.library()).data.items.length,2);
  assert.equal(await f.webhook(f.refund(s.orderId)),200);assert.equal((await f.library()).data.items.length,0);assert.equal((await f.api(url,{actor:f.reader,raw:true})).status,404);
  assert.equal(await f.webhook(await f.event(s.orderId)),200);assert.equal((await f.library()).data.items.length,0);
});
test('refund-before-payment and logout cannot be bypassed by stale links',async t=>{
  const f=await fixture(t),s=await f.sale(),id=await f.checkout(s.item);
  assert.equal(await f.webhook(f.refund(id)),200);assert.equal(await f.webhook(await f.event(id)),200);assert.equal((await f.library()).data.items.length,0);
  const id2=await f.checkout(s.item);assert.equal(await f.webhook(await f.event(id2)),200);const item=(await f.library()).data.items[0],url=(await f.link(item.id)).data.url;
  assert.equal((await f.api('/auth/logout',{method:'POST',actor:f.reader,raw:true})).status,204);assert.equal((await f.api(url,{actor:f.reader,raw:true})).status,401);
});
test('missing private files fail safely without consuming download links',async t=>{
  const f=await fixture(t),s=await f.paid(),item=(await f.library()).data.items.find(i=>i.language==='en'),url=(await f.link(item.id)).data.url;
  await unlink(join(f.config.privateBookDirectory,s.en.id+'.pdf'));assert.equal((await f.api(url,{actor:f.reader,raw:true})).status,503);
  assert.equal((await f.db.one('download_links',{})).used_at,null);assert.equal((await f.link(item.id)).status,503);
});
test('contact/enquiries and order data remain permission scoped',async t=>{
  const f=await fixture(t),actor=await f.staff();
  assert.equal((await f.api('/enquiries',{method:'POST',body:{name:'Reader',email:'reader@example.com',kind:'contact',message:'A literary enquiry',language:'en'}})).status,201);
  assert.equal((await f.api('/admin/enquiries',{actor})).data.items.length,1);
  const s=await f.sale(),id=await f.checkout(s.item);assert.equal((await f.api('/orders/'+id,{actor:f.other})).status,404);
});
test('TOTP matches RFC vectors; encryption stays authenticated and user-bound',()=>{
  const secret=base32(Buffer.from('12345678901234567890'));
  for(const [seconds,value]of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']])assert.equal(totp(secret,seconds*1000,8),value);
  const now=1234567890000;assert.equal(verifyTotp(secret,totp(secret,now),Math.floor(now/30000),now),null);
  const key=randomBytes(32),packed=seal('secret',key,'one');assert.equal(unseal(packed,key,'one'),'secret');assert.throws(()=>unseal(packed,key,'two'));
});
test('expired reset OTP rejects use without account enumeration',async t=>{
  const f=await fixture(t);const before=f.mail.length;
  const absent=await f.api('/auth/forgot-password',{method:'POST',body:{email:'absent@example.com'}});
  assert.equal(absent.status,202);assert.equal(f.mail.length,before);
  await f.api('/auth/forgot-password',{method:'POST',body:{email:'reader@example.com'}});
  const code=f.mail.at(-1).text.match(/\b(\d{6})\b/)[1];await f.db.updateMany('email_otps',{},{$set:{code_expires_at:1}});
  assert.equal((await f.api('/auth/verify-reset-otp',{method:'POST',body:{email:'reader@example.com',code}})).status,400);
});
test('cover byte/pixel/animation/type limits persist no invalid assets',async t=>{
  const f=await fixture(t),actor=await f.staff(),opts={actor,field:'cover',filename:'cover.png',mime:'image/png'},route='/admin/uploads/covers';
  assert.equal((await f.upload(route,Buffer.alloc(5*1024*1024+1),opts)).status,413);
  const large=await sharp({create:{width:5000,height:5000,channels:3,background:'#fff'}}).png().toBuffer();
  assert.equal((await f.upload(route,large,opts)).status,422);
  const animated=await sharp(Buffer.from([255,0,0,0,255,0]),{raw:{width:1,height:2,channels:3,pageHeight:1}}).webp({loop:0,delay:[100,100]}).toBuffer();
  assert.equal((await f.upload(route,animated,{...opts,filename:'cover.webp',mime:'image/webp'})).status,422);
  assert.equal((await f.upload(route,Buffer.from('fake'),{...opts,mime:'text/html'})).status,415);
  assert.equal(await f.db.count('cover_uploads'),0);
});
test('private files reject embedded attachments/forms, oversized content and extra fields',async t=>{
  const f=await fixture(t),actor=await f.staff(),item=await f.book(actor),route=`/admin/books/${item.id}/files/en`;
  const attachment=await PDFDocument.create();attachment.addPage();await attachment.attach(Buffer.from('payload'),'payload.exe');
  assert.equal((await f.upload(route,Buffer.from(await attachment.save()),{actor})).status,422);
  const form=await PDFDocument.create();form.getForm().createTextField('field').addToPage(form.addPage());
  assert.equal((await f.upload(route,Buffer.from(await form.save()),{actor})).status,422);
  assert.equal((await f.upload(route,Buffer.alloc(150*1024*1024+1),{actor})).status,413);
  assert.equal((await f.upload(route,await f.pdf(),{actor,extra:true})).status,400);
  assert.equal(await f.db.count('private_book_files'),0);
  assert.deepEqual(await readdir(f.config.privateBookDirectory),[]);
});
test('private PDF accepts exactly 150 MiB and preserves the full file',async t=>{
  const f=await fixture(t,{mediaStorageMode:'mongodb'}),actor=await f.staff(),item=await f.book(actor);
  const doc=await PDFDocument.create();doc.addPage();
  const padding=doc.context.stream(Buffer.alloc(150*1024*1024-4096));
  doc.context.register(padding);
  const pdf=Buffer.from(await doc.save({useObjectStreams:false}));
  const bytes=Buffer.alloc(150*1024*1024,32);
  const eof=pdf.lastIndexOf('%%EOF');
  pdf.copy(bytes,0,0,eof);
  bytes.write('%%EOF',bytes.length-5);
  const result=await f.upload('/admin/books/'+item.id+'/files/en',bytes,{actor});
  assert.equal(result.status,201);
  assert.equal(result.data.file.bytes,bytes.length);
  assert.equal(result.data.file.sha256,createHash('sha256').update(bytes).digest('hex'));
});
test('PDF metadata and file both roll back on audit failure',async t=>{
  const f=await fixture(t),actor=await f.staff(),item=await f.book(actor);
  await f.db.database.command({collMod:'audit',validator:{_id:{$exists:false}}});
  assert.equal((await f.upload(`/admin/books/${item.id}/files/en`,await f.pdf(),{actor})).status,500);
  assert.equal(await f.db.count('private_book_files'),0);assert.deepEqual(await readdir(f.config.privateBookDirectory),[]);
});
test('narration accepts all supported containers and rejects mismatched/corrupt/oversized data',async t=>{
  const f=await fixture(t),actor=await f.staff(),source=join(f.root,'recording.wav');
  await run(ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','sine=frequency=440:duration=0.6',source],{windowsHide:true});
  for(const [ext,mime]of [['mp3','audio/mpeg'],['m4a','audio/mp4']]){
    const path=join(f.root,'recording.'+ext);await run(ffmpeg,['-nostdin','-v','error','-i',source,path],{windowsHide:true});
    const r=await f.upload('/admin/uploads/narration/en',await readFile(path),{actor,field:'audio',filename:'recording.'+ext,mime});assert.equal(r.status,201);
  }
  const opts={actor,field:'audio',filename:'bad.wav',mime:'audio/wav'};
  assert.equal((await f.upload('/admin/uploads/narration/en',Buffer.from('RIFF1234WAVEbroken'),opts)).status,422);
  assert.equal((await f.upload('/admin/uploads/narration/en',Buffer.alloc(50*1024*1024+1),opts)).status,413);
  assert.equal((await f.upload('/admin/uploads/narration/fr',await readFile(source),opts)).status,400);
});
test('checkout rejects client prices and mismatched paid events roll back grants',async t=>{
  const f=await fixture(t),s=await f.sale();
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{bookId:s.item.id,amount:1},actor:f.reader})).status,400);
  const id=await f.checkout(s.item),event=await f.event(id);event.data.object.amount_total=1;
  assert.equal(await f.webhook(event),409);assert.equal((await f.db.one('orders',{id})).status,'pending');assert.equal(await f.db.count('entitlements'),0);
});

test('Stripe test configuration is required and status exposes no credentials',async t=>{
  const f=await fixture(t,{webhookSecret:''});
  const status=await f.api('/payments/status');assert.deepEqual(status.data,{mode:'test',ready:false});
  assert.equal((await f.api('/payments/checkout',{method:'POST',body:{bookId:randomUUID()},actor:f.reader})).status,503);
  assert.equal(await f.db.count('orders'),0);
});

test('repeated and concurrent checkout attempts reuse one Stripe session and preserve purchase ownership',async t=>{
  const f=await fixture(t),s=await f.sale(),attemptId=randomUUID(),body={bookId:s.item.id,attemptId};
  const results=await Promise.all([1,2].map(()=>f.api('/payments/checkout',{method:'POST',body,actor:f.reader})));
  assert.ok(results.every(r=>r.status===201));assert.equal(results[0].data.orderId,results[1].data.orderId);
  assert.equal(await f.db.count('orders'),1);assert.equal(f.checkoutSessions.size,1);assert.equal(await f.db.count('order_editions'),2);
  const again=await f.api('/payments/checkout',{method:'POST',body,actor:f.reader});assert.deepEqual(again.data,results[0].data);
  const other=await f.api('/payments/checkout',{method:'POST',body,actor:f.other});assert.equal(other.status,201);assert.notEqual(other.data.orderId,again.data.orderId);
});

test('checkout retry recovers a lost Stripe response using the original price and edition snapshot',async t=>{
  const f=await fixture(t,{throwAfterCheckoutOnce:true}),s=await f.sale(),attemptId=randomUUID(),body={bookId:s.item.id,attemptId};
  assert.equal((await f.api('/payments/checkout',{method:'POST',body,actor:f.reader})).status,502);
  const saved=await f.db.one('orders',{user_id:f.reader.user.id,checkout_attempt:attemptId});assert.equal(saved.amount,1000);
  await f.db.update('content',{id:s.item.id},{$set:{published_payload:null,published_slug:null}});
  const recovered=await f.api('/payments/checkout',{method:'POST',body,actor:f.reader});assert.equal(recovered.status,201);assert.equal(recovered.data.orderId,saved.id);
  assert.equal(f.checkoutSessions.size,1);assert.equal(await f.db.count('orders'),1);
});

test('live events, unexpected Checkout modes and missing PaymentIntents cannot grant books',async t=>{
  const f=await fixture(t),s=await f.sale(),id=await f.checkout(s.item);
  for(const mutate of [e=>e.livemode=true,e=>e.data.object.mode='subscription',e=>e.data.object.payment_intent=null]){
    const event=await f.event(id);mutate(event);assert.equal(await f.webhook(event),400);
  }
  assert.equal((await f.db.one('orders',{id})).status,'pending');assert.equal(await f.db.count('entitlements'),0);
  assert.equal(await f.webhook(await f.event(id)),200);assert.equal(await f.db.count('entitlements'),2);
});
test('HEAD and ranges cannot spend a single-use download and legacy paid orders inherit no files',async t=>{
  const f=await fixture(t),s=await f.paid(),item=(await f.library()).data.items[0],url=(await f.link(item.id)).data.url;
  assert.equal((await f.api(url,{method:'HEAD',actor:f.reader,raw:true})).status,405);
  assert.equal((await f.api(url,{actor:f.reader,headers:{Range:'bytes=0-20'},raw:true})).status,400);
  const response=await f.api(url,{actor:f.reader,raw:true});assert.equal(response.status,200);await response.arrayBuffer();
  await f.db.insert('orders',{id:randomUUID(),user_id:f.other.user.id,book_id:s.item.id,amount:1000,currency:'usd',status:'paid',created_at:Date.now()});
  assert.equal((await f.api('/library',{actor:f.other})).data.items.length,0);
});

test('MFA settings let a reader enroll, require a second factor at login, cancel pending setup and disable securely',async t=>{
  const f=await fixture(t),actor=f.reader;
  assert.deepEqual((await f.api('/auth/mfa/status',{actor})).data,{enabled:false,required:false});
  assert.equal((await f.api('/auth/mfa/enroll',{method:'POST',body:{password},actor,csrf:false})).status,403);
  assert.equal((await f.api('/users/me',{method:'PATCH',body:{mfa_opt_out:true},actor})).status,400);
  const start=await f.api('/auth/mfa/enroll',{method:'POST',body:{password},actor});assert.equal(start.status,202);
  const setup=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:start.data.challenge}});assert.equal(setup.status,200);
  assert.equal((await f.api('/auth/mfa/enroll/cancel',{method:'POST',body:{},actor})).status,204);
  assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:start.data.challenge,code:totp(setup.data.secret)}})).status,401);
  const next=await f.api('/auth/mfa/enroll',{method:'POST',body:{password},actor}),key=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge:next.data.challenge}});assert.notEqual(key.data.secret,setup.data.secret);
  const enabled=await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:next.data.challenge,code:totp(key.data.secret)}});assert.equal(enabled.status,200);assert.equal(enabled.data.recoveryCodes.length,10);
  const session={cookie:enabled.cookie,csrfToken:enabled.data.csrfToken};assert.equal((await f.api('/auth/me',{actor})).status,401);assert.equal((await f.api('/admin/content/books',{actor:session})).status,403);
  assert.deepEqual((await f.api('/auth/mfa/status',{actor:session})).data,{enabled:true,required:true});
  const primary=await f.primary('reader');assert.equal(primary.status,202);assert.equal(primary.cookie,undefined);
  const login=await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:primary.data.challenge,code:enabled.data.recoveryCodes[0]}});assert.equal(login.status,200);
  const signed={cookie:login.cookie,csrfToken:login.data.csrfToken};
  const disabled=await f.api('/auth/mfa/disable',{method:'POST',body:{password,code:enabled.data.recoveryCodes[1]},actor:signed});assert.equal(disabled.status,200);
  assert.equal((await f.api('/auth/me',{actor:session})).status,401);assert.equal((await f.api('/auth/me',{actor:signed})).status,401);
  assert.equal((await f.primary('reader')).status,200);assert.equal(await f.db.count('mfa_recovery',{user_id:actor.user.id}),0);assert.equal(await f.db.count('mfa_secrets',{user_id:actor.user.id}),0);
});

test('MFA settings support owner/editor opt-out without weakening role, CSRF or private-preview permissions',async t=>{
  const f=await fixture(t),sale=await articleSale(f);
  assert.equal((await f.api('/auth/mfa/status')).status,401);
  for(const role of ['owner','editor']){
    const actor=role==='owner'?sale.owner:await f.staff(role),body={password,code:actor.recoveryCodes[0]};
    const pending=await f.primary(role);assert.equal(pending.status,202);
    assert.equal((await f.api('/auth/mfa/disable',{method:'POST',body,actor,csrf:false})).status,403);
    assert.equal((await f.api('/auth/mfa/disable',{method:'POST',body:{...body,userId:f.reader.user.id},actor})).status,400);
    assert.equal((await f.api('/auth/mfa/disable',{method:'POST',body,actor,headers:{Origin:'https://untrusted.example'}})).status,403);
    const result=await f.api('/auth/mfa/disable',{method:'POST',body,actor});assert.equal(result.status,200);
    const replacement={cookie:result.cookie,csrfToken:result.data.csrfToken};
    assert.equal((await f.api('/auth/me',{actor})).status,401);assert.equal((await f.api('/admin/content/books',{actor:replacement})).status,200);
    assert.equal((await f.primary(role)).status,200);
    const audio=await f.api(`/articles/${sale.item.id}/narration/en?preview=1`,{actor:replacement,raw:true});assert.equal(audio.status,200);await audio.arrayBuffer();
    assert.equal((await f.api('/auth/mfa/verify',{method:'POST',body:{challenge:pending.data.challenge,code:actor.recoveryCodes[1]}})).status,401);
    assert.equal((await f.db.one('users',{id:actor.user.id})).mfa_opt_out,true);
  }
  assert.equal((await f.api('/admin/content/books',{actor:f.reader})).status,403);
  assert.equal(await f.db.count('audit',{action:'mfa.disabled'}),2);
});

test('MFA disable requires password and an unused factor; lockout cannot be bypassed by re-enrollment',async t=>{
  const f=await fixture(t),actor=await f.staff(),code=actor.recoveryCodes[0];
  assert.equal((await f.api('/auth/mfa/disable',{method:'POST',body:{password:'wrong-password',code},actor})).status,401);
  assert.equal(await f.db.count('mfa_recovery',{user_id:actor.user.id,code_hash:digest(code)}),1);
  for(let i=0;i<4;i++){const result=await f.api('/auth/mfa/disable',{method:'POST',body:{password,code:'not-a-valid-code'},actor});assert.equal(result.status,i===3?429:401);}
  assert.equal((await f.api('/auth/mfa/disable',{method:'POST',body:{password,code},actor})).data.error.code,'MFA_LOCKED');
  assert.equal((await f.api('/auth/mfa/enroll',{method:'POST',body:{password},actor})).status,429);
  assert.equal(await f.db.count('mfa_secrets',{user_id:actor.user.id}),1);
  await f.db.update('mfa_attempts',{user_id:actor.user.id},{$set:{locked_until:Date.now()-1}});
  assert.equal((await f.api('/auth/mfa/disable',{method:'POST',body:{password,code},actor})).status,200);
});

test('MFA disable rolls back secrets, recovery codes, preference and sessions on audit failure',async t=>{
  const f=await fixture(t),actor=await f.staff(),insert=f.db.insert;
  f.db.insert=async(name,row)=>{if(name==='audit'&&row.action==='mfa.disabled')throw Error('Synthetic audit failure');return insert(name,row);};
  const result=await f.api('/auth/mfa/disable',{method:'POST',body:{password,code:actor.recoveryCodes[0]},actor});assert.equal(result.status,500);f.db.insert=insert;
  assert.equal(await f.db.count('mfa_secrets',{user_id:actor.user.id}),1);assert.equal(await f.db.count('mfa_recovery',{user_id:actor.user.id}),10);
  assert.notEqual((await f.db.one('users',{id:actor.user.id})).mfa_opt_out,true);assert.equal((await f.api('/auth/me',{actor})).status,200);
});

test('concurrent MFA disabling succeeds once and old sessions cannot change security afterward',async t=>{
  const f=await fixture(t),actor=await f.staff(),body={password,code:actor.recoveryCodes[0]};
  const results=await Promise.all([f.api('/auth/mfa/disable',{method:'POST',body,actor}),f.api('/auth/mfa/disable',{method:'POST',body,actor})]);
  assert.equal(results.filter(result=>result.status===200).length,1);assert.ok(results.every(result=>[200,401,409].includes(result.status)));
  assert.equal(await f.db.count('audit',{action:'mfa.disabled'}),1);
  assert.equal((await f.api('/auth/mfa/enroll',{method:'POST',body:{password},actor})).status,401);
});

test('dedicated admin login rejects readers and shares verified staff accounts, MFA and logout',async t=>{
  const f=await fixture(t);
  const denied=await f.api('/auth/admin/login',{method:'POST',body:{email:'reader@example.com',password}});
  assert.equal(denied.status,403);assert.equal(denied.cookie,undefined);assert.match(denied.headers.get('cache-control'),/no-store/);
  assert.equal((await f.api('/admin/session',{actor:f.reader})).status,403);
  assert.equal((await f.api('/admin/session')).status,401);
  assert.equal((await f.api('/users/me',{actor:f.reader,method:'PATCH',body:{role:'owner'}})).status,400);
  assert.equal((await f.db.one('users',{id:f.reader.user.id})).role,'reader');
  for(const role of ['owner','editor']){
    const first=await f.api('/auth/admin/login',{method:'POST',body:{email:role+'@example.com',password}});assert.equal(first.status,202);
    const challenge=first.data.challenge,setup=await f.api('/auth/mfa/setup',{method:'POST',body:{challenge}});
    const verified=await f.api('/auth/mfa/verify',{method:'POST',body:{challenge,code:totp(setup.data.secret)}});assert.equal(verified.status,200);
    const actor={cookie:verified.cookie,csrfToken:verified.data.csrfToken};
    assert.equal((await f.api('/admin/session',{actor})).data.user.role,role);
    assert.equal((await f.api('/auth/me',{actor})).data.user.role,role);
    assert.equal((await f.api('/admin/content/books',{actor})).status,200);
    assert.equal((await f.api('/admin/users',{actor})).status,role==='owner'?200:403);
    const out=await f.api('/auth/logout',{actor,method:'POST'});assert.equal(out.status,204);
    const after=await f.api('/admin/content/books',{actor});assert.equal(after.status,401);assert.match(after.headers.get('cache-control'),/no-store/);
  }
});

test('admin portal rejects unverified and suspended accounts and rechecks role during MFA and session requests',async t=>{
  const f=await fixture(t),owner=await f.db.one('users',{email:'owner@example.com'});
  const login=()=>f.api('/auth/admin/login',{method:'POST',body:{email:owner.email,password}});
  await f.db.update('users',{id:owner.id},{$set:{verified:0}});assert.equal((await login()).status,403);
  await f.db.update('users',{id:owner.id},{$set:{verified:1,suspended:1}});assert.equal((await login()).status,401);
  await f.db.update('users',{id:owner.id},{$set:{suspended:0}});
  const first=await login(),challenge=first.data.challenge;assert.equal(first.status,202);
  await f.db.update('users',{id:owner.id},{$set:{role:'reader'}});
  assert.equal((await f.api('/auth/mfa/setup',{method:'POST',body:{challenge}})).status,403);
  await f.db.update('users',{id:owner.id},{$set:{role:'owner',mfa_opt_out:true}});
  const valid=await login();assert.equal(valid.status,200);const actor={cookie:valid.cookie,csrfToken:valid.data.csrfToken};
  assert.equal((await f.api('/admin/session',{actor})).status,200);
  await f.db.update('users',{id:owner.id},{$set:{role:'reader'}});assert.equal((await f.api('/admin/session',{actor})).status,403);
  await f.db.update('users',{id:owner.id},{$set:{role:'owner'}});await f.db.update('sessions',{user_id:owner.id},{$set:{expires_at:Date.now()-1000}});
  assert.equal((await f.api('/admin/session',{actor})).status,401);
  const malicious=await f.api('/auth/admin/login',{method:'POST',headers:{Origin:'https://untrusted.example'},body:{email:owner.email,password}});assert.equal(malicious.status,403);
});

test('free-form page names publish with safe English, Urdu and symbol-derived links',async t=>{
 const f=await fixture(t),actor=await f.staff();
 for(const name of ['میری پہلی کتاب!','My Book (2026) #1','🌹✨']){
  const form=blankContent();form.slug=name;form.translations.en={title:name,summary:'',body:'Page-name regression text.',audioUrl:'https://example.com/recording.mp3'};
  const data=cleanContent(form),created=await f.api('/admin/content/blogs',{method:'POST',actor,body:data});assert.equal(created.status,201);
  assert.equal(created.data.item.translations.en.title,name);
  assert.equal((await f.api(`/admin/content/${created.data.item.id}/publish`,{method:'POST',actor,body:{}})).status,200);
  const page=await f.api('/content/blogs/'+encodeURIComponent(data.slug));assert.equal(page.status,200);assert.equal(page.data.item.translations.en.title,name);
 }
 for(const slug of ['../escape','a/b','name?query','name#fragment'])assert.equal((await f.api('/admin/content/blogs',{method:'POST',actor,body:{...f.draft(),slug}})).status,400);
});

const membershipRecord=(userId,changes={})=>({user_id:userId,plan:'articles-monthly',livemode:false,stripe_subscription_id:'sub_'+randomUUID(),last_paid_invoice_id:'in_'+randomUUID(),status:'active',paid_period_start:Date.now()-60000,paid_through:Date.now()+3600000,cancel_at_period_end:false,revoked_at:null,...changes});

test('membership foundation status is private, read-only and cannot be self-assigned',async t=>{
 const f=await fixture(t);
 const guest=await f.api('/memberships/me');assert.equal(guest.status,401);assert.match(guest.headers.get('cache-control'),/no-store/);
 const empty=await f.api('/memberships/me',{actor:f.reader});assert.equal(empty.status,200);assert.deepEqual(empty.data,{active:false,status:'none',plan:null,paidThrough:null,cancelAtPeriodEnd:false,checkoutEnabled:false});
 await f.db.insert('memberships',membershipRecord(f.other.user.id));
 assert.equal((await f.api('/memberships/me?userId='+f.other.user.id,{actor:f.reader})).data.active,false);
 const own=await f.api('/memberships/me',{actor:f.other});assert.equal(own.data.active,true);assert.equal(own.data.checkoutEnabled,false);assert.equal(JSON.stringify(own.data).includes('sub_'),false);
 assert.equal((await f.api('/users/me',{actor:f.reader,method:'PATCH',body:{membership:{active:true}}})).status,400);
 assert.equal((await f.api('/memberships/me',{actor:f.reader,method:'PATCH',body:{active:true}})).status,404);
 assert.equal(await f.db.count('memberships',{user_id:f.reader.user.id}),0);
 await assert.rejects(f.db.insert('memberships',membershipRecord(f.other.user.id)),error=>error.code===11000);
 await f.db.update('users',{id:f.reader.user.id},{$set:{verified:0}});assert.equal((await f.api('/memberships/me',{actor:f.reader})).status,403);
});

test('membership foundation unlocks published paid text and narration without granting ownership or books',async t=>{
 const f=await fixture(t),{item,owner}=await articleSale(f);await f.db.insert('memberships',membershipRecord(f.reader.user.id));
 const access=await f.api(`/articles/${item.id}/access`,{actor:f.reader});assert.deepEqual(access.data,{owned:false,canRead:true,accessSource:'membership'});
 const read=await f.api(`/articles/${item.id}/read`,{actor:f.reader});assert.equal(read.status,200);assert.equal(read.data.item.purchased,false);assert.equal(read.data.item.accessSource,'membership');assert.match(read.data.item.translations.en.body,/hiddenorchidphrase/);
 for(const language of ['en','ur']){const response=await f.api(`/articles/${item.id}/narration/${language}`,{actor:f.reader,headers:{Range:'bytes=0-15'},raw:true});assert.equal(response.status,206);await response.arrayBuffer();}
 assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.other})).status,403);
 assert.equal((await f.api('/articles/purchases',{actor:f.reader})).data.items.length,0);
 assert.equal((await f.library()).data.items.length,0);
 const book=await f.book(owner);assert.equal((await f.api(`/articles/${book.id}/read`,{actor:f.reader})).status,403);
 const draft=await f.api('/admin/content/articles',{method:'POST',actor:owner,body:{...f.draft('member-hidden-draft'),paid:true,priceMinor:500,currency:'usd'}});assert.equal(draft.status,201);
 assert.equal((await f.api(`/articles/${draft.data.item.id}/read`,{actor:f.reader})).status,403);
 assert.equal((await f.api(`/articles/${item.id}/access`)).status,401);
 const publicPage=await f.api('/content/articles/'+item.slug);assert.equal(publicPage.data.item.locked,true);assert.equal(JSON.stringify(publicPage.data).includes('hiddenorchidphrase'),false);
});

test('membership foundation enforces paid periods, cancellation, revocation and payment proof for text and audio',async t=>{
 const f=await fixture(t),{item}=await articleSale(f);await f.db.insert('memberships',membershipRecord(f.reader.user.id));
 for(const changes of [{paid_through:Date.now()-1},{status:'canceled'},{status:'incomplete'},{status:'incomplete_expired'},{status:'unpaid'},{status:'paused'},{revoked_at:Date.now()},{last_paid_invoice_id:null},{paid_period_start:Date.now()+3600000},{livemode:true}]){
  await f.db.update('memberships',{user_id:f.reader.user.id},{$set:membershipRecord(f.reader.user.id,changes)});
  assert.equal((await f.api('/memberships/me',{actor:f.reader})).data.active,false,JSON.stringify(changes));
  assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);
  const audio=await f.api(`/articles/${item.id}/narration/en`,{actor:f.reader,raw:true});assert.equal(audio.status,403);await audio.arrayBuffer();
 }
 for(const changes of [{cancel_at_period_end:true},{status:'past_due'}]){
  await f.db.update('memberships',{user_id:f.reader.user.id},{$set:membershipRecord(f.reader.user.id,changes)});assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,200);
 }
 await f.db.update('memberships',{user_id:f.reader.user.id},{$set:{paid_through:Date.now()-1}});assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);
 await f.db.update('memberships',{user_id:f.reader.user.id},{$set:membershipRecord(f.reader.user.id)});
 const owner=await f.staff();assert.equal((await f.api(`/admin/content/${item.id}/unpublish`,{actor:owner,method:'POST',body:{}})).status,200);
 assert.equal((await f.api(`/articles/${item.id}/access`,{actor:f.reader})).data.canRead,false);assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);
});

test('membership foundation preserves purchased editions after expiry and falls back after refund only with paid access',async t=>{
 const f=await fixture(t),{item,owner}=await articleSale(f);
 const checkout=await f.api('/payments/checkout',{method:'POST',body:{articleId:item.id},actor:f.reader});assert.equal(checkout.status,201);assert.equal(await f.webhook(await f.event(checkout.data.orderId)),200);
 await f.db.insert('memberships',membershipRecord(f.reader.user.id));
 const translations=structuredClone(item.translations);translations.en.body='Updated member edition';assert.equal((await f.save(item,owner,{translations})).status,200);assert.equal((await f.api(`/admin/content/${item.id}/publish`,{actor:owner,method:'POST',body:{}})).status,200);
 let read=await f.api(`/articles/${item.id}/read`,{actor:f.reader});assert.equal(read.data.item.accessSource,'purchase');assert.match(read.data.item.translations.en.body,/hiddenorchidphrase/);
 await f.db.update('memberships',{user_id:f.reader.user.id},{$set:{paid_through:Date.now()-1}});read=await f.api(`/articles/${item.id}/read`,{actor:f.reader});assert.equal(read.data.item.accessSource,'purchase');
 await f.db.update('memberships',{user_id:f.reader.user.id},{$set:membershipRecord(f.reader.user.id)});assert.equal(await f.webhook(f.refund(checkout.data.orderId)),200);
 read=await f.api(`/articles/${item.id}/read`,{actor:f.reader});assert.equal(read.data.item.accessSource,'membership');assert.equal(read.data.item.translations.en.body,'Updated member edition');assert.equal(read.data.item.purchased,false);
 await f.db.update('memberships',{user_id:f.reader.user.id},{$set:{revoked_at:Date.now()}});assert.equal((await f.api(`/articles/${item.id}/read`,{actor:f.reader})).status,403);
});


test('Render API-only public staging starts without any frontend build and preserves proxy origin and authentication controls',async t=>{
 const previous=process.env,work=process.cwd(),root=await mkdtemp(join(tmpdir(),'manzar-api-startup-'));
 const name='api_only_'+randomUUID().replaceAll('-',''),username='api_'+randomUUID().replaceAll('-',''),pwd='disposable-startup-fixture';
 let running;
 await client.db('admin').command({createUser:username,pwd,roles:[{role:'readWrite',db:name}]});
 try{
  process.chdir(root);
  process.env={NODE_ENV:'production',DEPLOYMENT_MODE:'public-staging',MONGODB_URI:'mongodb+srv://fixture:fixture@cluster.example.mongodb.net/',MONGODB_DB:name,APP_ORIGIN:'https://dev.manzarulhaque.com',MFA_ENCRYPTION_KEY:'a'.repeat(64),MEDIA_STORAGE:'mongodb',MAIL_MODE:'resend',MAIL_FROM:'author@example.com',RESEND_API_KEY:'fixture',PORT:'0'};
  const config=loadConfig();assert.equal(config.frontendDirectory,undefined);assert.equal(config.enforceDatabaseScope,true);
  assert.deepEqual(await readdir(root),[]);
  // Only the network destination changes to a disposable local replica. Startup and scoped permissions are real.
  const uri=new URL(replica.getUri());uri.username=username;uri.password=pwd;uri.searchParams.set('authSource','admin');
  const records=[];running=await startServer({...config,mongoUri:uri.href},record=>records.push(record));
  for(const step of ['configuration','mongodb_connect','mongodb_scope','mongodb_topology','mongodb_indexes','mailer','application','http_listen'])assert.ok(records.some(r=>r.step===step&&r.status==='completed'));
  assert.equal(records.at(-1).event,'startup_ready');
  const identity=records.find(r=>r.event==='database_identity');assert.equal(identity.userMatchesConnectionString,true);assert.equal(identity.userMatchesDriver,true);assert.equal(identity.databaseMatchesConfigured,true);assert.equal(identity.targetMatchesConfigured,true);assert.ok(identity.roles.some(r=>r.name==='readWrite'&&r.scope==='configured_database'));assert.ok(identity.serverTags.length>0);
  assert.ok(['0.0.0.0','::'].includes(running.server.address().address));
  const base=`http://127.0.0.1:${running.server.address().port}`;
  const health=await fetch(base+'/api/v1/health');assert.equal(health.status,200);assert.deepEqual(await health.json(),{status:'ok'});assert.equal((await fetch(base+'/healthz')).status,200);
  for(const path of ['/','/en','/assets/missing.js','/.env','/api/v1/testing-access'])assert.equal((await fetch(base+path)).status,404);
  for(const path of ['/api/v1/orders','/api/v1/admin/users']){const response=await fetch(base+path);assert.equal(response.status,401);assert.equal(response.headers.get('www-authenticate'),null);}
  assert.equal((await fetch(base+'/api/v1/content/books',{headers:{Origin:config.origin,'X-Forwarded-Host':'dev.manzarulhaque.com'}})).status,200);
  for(const origin of [undefined,'https://attacker.example']){const response=await fetch(base+'/api/v1/auth/register',{method:'POST',headers:{'Content-Type':'application/json',...(origin?{Origin:origin}:{}),'X-Forwarded-Host':'dev.manzarulhaque.com'},body:'{}'});assert.equal(response.status,403);}
 }finally{
  process.env=previous;process.chdir(work);
  if(running){running.server.closeAllConnections();await new Promise(r=>running.server.close(r));await running.db.close();}
  await client.db(name).dropDatabase();await client.db('admin').command({dropUser:username});
  const delta=relative(resolve(tmpdir()),resolve(root));if(!delta.startsWith('manzar-api-startup-'))throw Error('Unsafe cleanup');await rm(root,{recursive:true,force:true});
 }
});


test('complete startup reports real scoped-permission and duplicate-index failures without changing existing records',async t=>{
 const previous=process.env,name='startup_failure_'+randomUUID().replaceAll('-',''),user='startup_'+randomUUID().replaceAll('-',''),pwd='disposable-startup-password';
 const root=await mkdtemp(join(tmpdir(),'manzar-startup-failure-'));
 const config={production:true,publicStaging:true,enforceDatabaseScope:true,origin:'https://dev.example.com',mfaKey:randomBytes(32),mediaStorageMode:'mongodb',mailMode:'resend',mailFrom:'author@example.com',resendApiKey:'fixture',privateBookDirectory:join(root,'books'),coverDirectory:join(root,'covers'),audioDirectory:join(root,'audio'),audioWorkDirectory:join(root,'work')};
 await client.db('admin').command({createUser:user,pwd,roles:[{role:'readWriteAnyDatabase',db:'admin'}]});
 try{
  process.env={...previous,PORT:'0',HOST:'127.0.0.1'};
  const uri=new URL(replica.getUri());uri.username=user;uri.password=pwd;uri.searchParams.set('authSource','admin');config.mongoUri=uri.href;config.mongoDb=name;
  let records=[];await assert.rejects(startServer(config,r=>records.push(r)),{code:'DB_SCOPE_VIOLATION'});
  const rejected=records.at(-1);assert.equal(rejected.event,'startup_failed');assert.equal(rejected.step,'mongodb_scope');assert.equal(rejected.errorCode,'DB_SCOPE_VIOLATION');assert.ok(rejected.databaseScope.rejectedPrivilegeCount>0);assert.ok(rejected.databaseScope.rejectedPrivileges.some(p=>p.failedConditions.includes('wildcard_database')));
  assert.equal(records.some(r=>r.step==='mongodb_indexes'),false);
  assert.equal(rejected.databaseIdentity.userMatchesConnectionString,true);assert.ok(rejected.databaseIdentity.roles.some(r=>r.name==='readWriteAnyDatabase'));
  await client.db('admin').command({updateUser:user,roles:[{role:'readWrite',db:name}]});
  await client.db(name).collection('users').insertMany([{id:'duplicate-fixture',email:'one@example.com'},{id:'duplicate-fixture',email:'two@example.com'}]);
  records=[];await assert.rejects(startServer(config,r=>records.push(r)),{code:11000});
  assert.equal(records.at(-1).step,'mongodb_indexes');assert.equal(records.at(-1).errorType,'MongoServerError');assert.equal(records.at(-1).errorCode,11000);
  assert.equal(await client.db(name).collection('users').countDocuments({}),2);
  for(const text of [pwd,uri.href,'duplicate-fixture','one@example.com','two@example.com'])assert.ok(!JSON.stringify(records).includes(text));
 }finally{
  process.env=previous;await client.db(name).dropDatabase();await client.db('admin').command({dropUser:user});
  const delta=relative(resolve(tmpdir()),resolve(root));if(!delta.startsWith('manzar-startup-failure-'))throw Error('Unsafe cleanup');await rm(root,{recursive:true,force:true});
 }
});


test('books preview and publish without narration in either language and still validate supplied audio',async t=>{
  const f=await fixture(t),actor=await f.staff(),item=await f.book(actor);
  const translations={en:{title:'English book'},ur:{title:'اردو کتاب'}};
  const route='/admin/content/'+item.id;
  assert.equal((await f.save(item,actor,{translations})).status,200);
  assert.equal((await f.api(route+'/preview',{actor})).data.readiness.canPublish,true);
  assert.equal((await f.api(route+'/publish',{actor,method:'POST',body:{}})).status,200);
  const live=(await f.api('/content/books/'+item.slug)).data.item;
  for(const lang of ['en','ur'])assert.equal(live.translations[lang].audioUrl,undefined);
  translations.en.audioUrl='https://example.com/en.mp3';
  assert.equal((await f.save(item,actor,{translations,status:'published'})).status,200);
  translations.en.audioUrl='invalid';
  assert.equal((await f.save(item,actor,{translations,status:'published'})).status,400);
});

test('author profile reuses the About record with scoped bilingual fields, optional narration and protected publication',async t=>{
 const f=await fixture(t),owner=await f.staff(),editor=await f.staff('editor');
 assert.equal((await f.api('/admin/content/pages/about')).status,401);assert.equal((await f.api('/admin/content/pages/about',{actor:f.reader})).status,403);
 const missing=await f.api('/admin/content/pages/about',{actor:owner});assert.equal(missing.status,404);assert.equal(missing.data.error.code,'AUTHOR_PROFILE_NOT_FOUND');
 const content={slug:'about',status:'draft',translations:{en:{title:'Original biography heading',authorName:'English Author',summary:'Original introduction',body:'Original biography',qualifications:'Medical qualification',professionalExperience:'Clinical practice',literaryContributions:'Novels',achievements:'Literary recognition'},ur:{title:'Urdu heading',authorName:'Urdu Author',summary:'Urdu introduction',body:'Urdu biography'}}};
 assert.equal((await f.api('/admin/content/pages',{actor:owner,method:'POST',body:content,csrf:false})).status,403);
 let created=await f.api('/admin/content/pages',{actor:owner,method:'POST',body:content});assert.equal(created.status,201);let item=created.data.item;
 assert.equal((await f.api('/admin/content/pages/about',{actor:editor})).data.item.id,item.id);
 assert.equal((await f.api(`/admin/content/${item.id}/preview`,{actor:owner})).data.readiness.canPublish,true);
 assert.equal((await f.save(item,owner,{slug:'accidentally-renamed'})).status,409);
 assert.equal((await f.api('/admin/content/pages',{actor:owner,method:'POST',body:content})).status,409);
 for(const [kind,slug] of [['blogs','about'],['articles','about'],['pages','privacy']])assert.equal((await f.api('/admin/content/'+kind,{actor:owner,method:'POST',body:{slug,status:'published',translations:{en:{title:'Unrelated',body:'Narration remains required'}}}})).status,400);
 assert.equal((await f.api('/admin/content/books',{actor:owner,method:'POST',body:{...f.draft(),translations:content.translations}})).status,400);
 assert.equal((await f.api(`/admin/content/${item.id}/publish`,{actor:owner,method:'POST',body:{}})).status,200);
 let live=(await f.api('/content/pages/about')).data.item;assert.equal(live.translations.en.authorName,'English Author');assert.equal(live.translations.en.professionalExperience,'Clinical practice');assert.equal(live.translations.ur.body,'Urdu biography');
 const changed=structuredClone(content.translations);changed.en.authorName='Draft Name';changed.ur.body='New Urdu biography';
 const saved=await f.save(item,owner,{translations:changed});assert.equal(saved.status,200);item=saved.data.item;
 assert.equal((await f.api('/content/pages/about')).data.item.translations.en.authorName,'English Author');
 const revisions=(await f.api(`/admin/content/${item.id}/revisions`,{actor:owner})).data.items;assert.ok(revisions.length>=2);
 assert.equal((await f.api(`/admin/content/${item.id}/publish`,{actor:owner,method:'POST',body:{}})).status,200);assert.equal((await f.api('/content/pages/about')).data.item.translations.en.authorName,'Draft Name');
 assert.equal((await f.api(`/admin/content/${item.id}/unpublish`,{actor:owner,method:'POST',body:{}})).status,200);assert.equal((await f.api('/content/pages/about')).status,404);
 const revision=revisions.find(r=>r.snapshot.translations.en.authorName==='English Author');assert.ok(revision);
 const restored=await f.api(`/admin/content/${item.id}/revisions/${revision.id}/restore`,{actor:owner,method:'POST',body:{}});assert.equal(restored.status,200);assert.equal(restored.data.item.slug,'about');assert.equal(restored.data.item.translations.en.qualifications,'Medical qualification');assert.equal(restored.data.item.status,'draft');
 assert.equal((await f.api(`/admin/content/${item.id}`,{actor:owner,method:'DELETE'})).status,404);assert.equal(await f.db.count('content',{kind:'pages'}),1);
});

test('author photos retain old media/revisions and restore GridFS images after local cache loss',async t=>{
 const f=await fixture(t,{mediaStorageMode:'mongodb'}),owner=await f.staff();let previous;
 for(const format of ['jpeg','png','webp']){
  const bytes=await sharp({create:{width:360,height:450,channels:3,background:'#986525'}}).toFormat(format).toBuffer();
  const uploaded=await f.upload('/admin/uploads/covers',bytes,{actor:owner,field:'cover',filename:'portrait.'+(format==='jpeg'?'jpg':format),mime:'image/'+format});assert.equal(uploaded.status,201);
  const url=uploaded.data.cover.url;
  let item;if(!previous){item=(await f.api('/admin/content/pages',{actor:owner,method:'POST',body:{slug:'about',status:'draft',coverUrl:url,translations:{en:{title:'Legacy biography',body:'Preserve this original text',audioUrl:'https://example.com/legacy.mp3'}}}})).data.item;}else{item=(await f.save(previous,owner,{status:'draft',coverUrl:url})).data.item;}
  assert.equal((await f.api(`/admin/content/${item.id}/publish`,{actor:owner,method:'POST',body:{}})).status,200);
  const path=join(f.config.coverDirectory,url.split('/').at(-1));await unlink(path);
  const response=await fetch(f.base.replace('/api/v1','')+url);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/webp');assert.ok((await response.arrayBuffer()).byteLength>0);
  previous=item;
 }
 const loaded=(await f.api('/admin/content/pages/about',{actor:owner})).data.item;assert.equal(loaded.translations.en.body,'Preserve this original text');assert.equal(loaded.translations.en.audioUrl,'https://example.com/legacy.mp3');
 const cleaned=cleanContent({...contentPayload(loaded),coverUrl:''});const {id,kind,createdAt,updatedAt,...body}=loaded;
 assert.equal((await f.api(`/admin/content/${id}`,{actor:owner,method:'PUT',body:cleaned})).status,200);assert.equal((await f.api(`/admin/content/${id}/publish`,{actor:owner,method:'POST',body:{}})).status,200);
 assert.equal((await f.api('/content/pages/about')).data.item.coverUrl,undefined);assert.equal(await f.db.count('cover_uploads'),3);assert.equal(await f.db.database.collection('media.files').countDocuments({}),3);
 const revisions=(await f.api(`/admin/content/${id}/revisions`,{actor:owner})).data.items;assert.ok(revisions.some(r=>r.snapshot.coverUrl===loaded.coverUrl));
 assert.equal((await f.upload('/admin/uploads/covers',Buffer.alloc(5*1024*1024+1),{actor:owner,field:'cover',filename:'oversized.png',mime:'image/png'})).status,413);
});

test('author lookup detects ambiguous legacy About records and restores legacy revisions without renaming the protected page',async t=>{
 const f=await fixture(t),owner=await f.staff();const initial=await f.api('/admin/content/pages',{actor:owner,method:'POST',body:{...f.draft('about'),status:'published'}});assert.equal(initial.status,201);const item=initial.data.item;
 await f.db.update('content',{id:item.id},{$set:{slug:'old-draft-name','payload.slug':'old-draft-name'}});
 assert.equal((await f.api('/admin/content/pages/about',{actor:owner})).data.item.id,item.id);
 const changed=await f.save({...item,slug:'about'},owner,{status:'draft'});assert.equal(changed.status,200);
 const revision=(await f.api(`/admin/content/${item.id}/revisions`,{actor:owner})).data.items[0];assert.equal(revision.snapshot.slug,'old-draft-name');
 const restored=await f.api(`/admin/content/${item.id}/revisions/${revision.id}/restore`,{actor:owner,method:'POST',body:{}});assert.equal(restored.status,200);assert.equal(restored.data.item.slug,'about');
 await f.db.update('content',{id:item.id},{$set:{slug:'legacy-renamed','payload.slug':'legacy-renamed'}});
 const duplicate=await f.api('/admin/content/pages',{actor:owner,method:'POST',body:f.draft('about')});assert.equal(duplicate.status,409);
 await f.db.insert('content',{id:randomUUID(),kind:'pages',slug:'about',status:'draft',payload:f.draft('about'),published_payload:null,created_at:Date.now(),updated_at:Date.now()});
 assert.equal((await f.api('/admin/content/pages/about',{actor:owner})).status,409);
});


test('author photo is available from a new local API instance using existing filesystem storage',async t=>{
 const f=await fixture(t),owner=await f.staff();const image=await sharp({create:{width:80,height:100,channels:3,background:'#564122'}}).png().toBuffer();
 const result=await f.upload('/admin/uploads/covers',image,{actor:owner,field:'cover',filename:'author.png',mime:'image/png'});assert.equal(result.status,201);
 const server=createApp({db:f.db,config:f.config,sendMail:async()=>{},stripe:null}).listen(0,'127.0.0.1');await once(server,'listening');
 try{const response=await fetch(`http://127.0.0.1:${server.address().port}`+result.data.cover.url);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/webp');assert.ok((await response.arrayBuffer()).byteLength>0);}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('owner removal archives books and PDFs without breaking paid downloads',async t=>{
  const f=await fixture(t),{owner,item,en,ur}=await f.paid(),editor=await f.staff('editor');
  const path='/admin/books/'+item.id, pdf=path+'/files/';
  const remove=(url,actor=owner,csrf=true)=>f.api(url,{method:'DELETE',actor,csrf});
  for(const url of [path,pdf+en.id]){
    assert.equal((await remove(url,editor)).status,403);
    assert.equal((await remove(url,owner,false)).status,403);
  }
  assert.equal((await remove(pdf+en.id)).status,204);
  assert.equal((await remove(pdf+en.id)).status,404);
  assert.deepEqual((await f.api(pdf.slice(0,-1),{actor:owner})).data.items.map(x=>x.id),[ur.id]);
  assert.equal((await f.save(item,owner,{digitalFileIds:{en:en.id}})).status,400);
  const live=()=>f.api('/content/books/'+item.slug);
  assert.deepEqual((await live()).data.item.digitalLanguages,['ur']);
  assert.equal((await remove(pdf+ur.id)).status,204);
  assert.equal((await live()).data.item.digitalAvailable,false);
  assert.equal((await remove(path)).status,204);
  assert.equal((await live()).status,404);
  assert.equal((await f.save(item,owner)).status,404);
  assert.equal((await f.api('/admin/content/books',{actor:owner})).data.items.length,0);
  const purchases=(await f.library()).data.items;
  assert.equal(purchases.length,2);
  const url=(await f.link(purchases[0].id)).data.url;
  const response=await f.api(url,{actor:f.reader,raw:true});
  assert.equal(response.status,200);
  await response.arrayBuffer();
});

test('PDF image-only scan with local opening view and searchable text retain original bytes',async t=>{
  const f=await fixture(t,{mediaStorageMode:'mongodb'}),actor=await f.staff(),book=await f.book(actor);
  const route='/admin/books/'+book.id+'/files/';
  const scan=await PDFDocument.create();
  const jpeg=await sharp({create:{width:1200,height:1800,channels:3,background:'ivory'}}).jpeg().toBuffer();
  const image=await scan.embedJpg(jpeg);
  for(let i=0;i<300;i++)scan.addPage([600,900]).drawImage(image,{width:600,height:900});
  scan.catalog.set(PDFName.of('OpenAction'),scan.context.obj([scan.getPage(0).ref,'XYZ',null,null,1]));
  const bytes=Buffer.from(await scan.save());
  for(const [lang,file,pages] of [['ur',bytes,300],['en',await f.pdf('Searchable book'),1]]){
    const result=await f.upload(route+lang,file,{actor});
    assert.equal(result.status,201,JSON.stringify(result.data.error));
    assert.equal(result.data.file.pageCount,pages);
    const id=result.data.file.id;
    await unlink(join(f.root,'books',id+'.pdf'));
    const response=await f.api(route+id+'/download',{actor,raw:true});
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),file);
  }
});

test('PDF validation gives safe, specific rejection reasons',async t=>{
  const f=await fixture(t),actor=await f.staff(),book=await f.book(actor);
  async function reject(bytes,reason){
    const r=await f.upload('/admin/books/'+book.id+'/files/en',bytes,{actor});
    assert.equal(r.status,422);
    assert.match(r.data.error.message,reason);
  }
  await reject(Buffer.from('not a pdf'),/header/);
  await reject(Buffer.from('%PDF-1.7\ntruncated'),/incomplete/);
  await reject(Buffer.from('%PDF-1.7\nbroken\n%%EOF'),/structure/);
  for(const [reason,prepare] of [
    [/encrypted/,d=>{d.context.trailerInfo.Encrypt=d.context.register(d.context.obj({Filter:'Standard',V:2,R:3}));}],
    [/JavaScript/,d=>d.catalog.set(PDFName.of('OpenAction'),d.context.obj({S:'JavaScript',JS:'blocked'}))],
    [/launch/,d=>d.catalog.set(PDFName.of('OpenAction'),d.context.obj({S:'Launch',F:'blocked'}))],
    [/action/,d=>d.catalog.set(PDFName.of('OpenAction'),d.context.obj([d.getPage(0).ref,'XYZ',null,null,{S:'GoToR'}]))],
    [/attached/,d=>d.attach(Buffer.from('data'),'file.bin')],
    [/form/,d=>d.getForm().createTextField('field').addToPage(d.getPage(0))],
    [/2,000/,d=>{for(let i=0;i<2000;i++)d.addPage();}],
  ]){
    const d=await PDFDocument.create();d.addPage();await prepare(d);
    await reject(Buffer.from(await d.save({useObjectStreams:false})),reason);
  }
  assert.equal(await f.db.count('private_book_files'),0);
  assert.deepEqual(await readdir(f.config.privateBookDirectory),[]);
});
