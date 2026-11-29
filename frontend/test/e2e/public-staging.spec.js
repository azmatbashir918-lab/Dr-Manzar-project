import {test,expect} from '@playwright/test';
import http from 'node:http';
import express from '../../../backend/node_modules/express/index.js';
import {once} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MongoMemoryReplSet} from '../../../backend/node_modules/mongodb-memory-server/index.js';
import {openDatabase} from '../../../backend/src/db.js';
import {createApp} from '../../../backend/src/app.js';

test('public staging visitors register, verify, sign in and reset passwords through the frontend proxy without tester access',async({page,context})=>{
 test.setTimeout(180000);
 const project=fileURLToPath(new URL('../../../',import.meta.url));
 const replica=await MongoMemoryReplSet.create({binary:{version:'8.2.6',systemBinary:join(project,'backend/tools/mongodb/mongod.exe')},replSet:{count:1,storageEngine:'wiredTiger'}});
 const root=await mkdtemp(join(tmpdir(),'manzar-public-browser-'));let backend,edge,db;const mail=[];let port;
 try{
  db=await openDatabase({uri:replica.getUri(),name:'public_browser_'+randomUUID().replaceAll('-','')});
  // Vercel owns the React files and SPA fallback; Render receives API requests only.
  const vercel=JSON.parse(await readFile(join(project,'frontend/vercel.json'),'utf8'));
  const frontend=express();frontend.use((req,res,next)=>{for(const h of vercel.headers[0].headers)res.set(h.key,h.value);if(!req.url.startsWith('/api/')&&req.url!=='/robots.txt')return next();const r=http.request({host:'127.0.0.1',port,path:req.url,method:req.method,headers:{...req.headers,host:`127.0.0.1:${port}`,'x-forwarded-host':req.headers.host,'x-forwarded-proto':'https'}},up=>{res.writeHead(up.statusCode,up.headers);up.pipe(res)});r.on('error',()=>{res.writeHead(502);res.end()});req.pipe(r)});frontend.use(express.static(join(project,'frontend/dist')));frontend.get('/{*path}',(req,res)=>res.sendFile(join(project,'frontend/dist/index.html')));edge=http.createServer(frontend).listen(0,'127.0.0.1');await once(edge,'listening');const origin=`http://localhost:${edge.address().port}`;
  const config={publicStaging:true,production:true,origin,mfaKey:randomBytes(32),disableRateLimits:true,mediaStorageMode:'mongodb',coverDirectory:join(root,'covers'),audioDirectory:join(root,'audio'),audioWorkDirectory:join(root,'work'),privateBookDirectory:join(root,'books')};
  backend=createApp({db,config,sendMail:async m=>mail.push(m),stripe:null}).listen(0,'127.0.0.1');await once(backend,'listening');port=backend.address().port;
  const entry=await page.goto(origin+'/en');expect(entry.status()).toBe(200);expect(entry.headers()['x-robots-tag']).toContain('noindex');await expect(page.locator('.library-hero')).toBeVisible();expect(page.url()).not.toContain('testing-access');expect((await context.cookies()).filter(c=>c.name.includes('testing'))).toHaveLength(0);
  expect((await context.request.get(origin+'/api/v1/testing-access')).status()).toBe(404);expect((await context.request.get(origin+'/api/v1/orders')).status()).toBe(401);expect((await context.request.get(origin+'/api/v1/health')).status()).toBe(200);expect(await(await context.request.get(origin+'/robots.txt')).text()).toContain('Disallow: /');
  const email=`public-${randomUUID()}@qa.example`,password='isolated-public-browser-password';
  await page.goto(origin+'/en/sign-up');await page.locator('[name=name]').fill('Public Staging Reader');await page.locator('main [name=email]').first().fill(email);await page.locator('[name=password]').fill(password);await page.locator('[name=confirmPassword]').fill(password);await page.locator('[name=acceptTerms]').check();await page.getByRole('button',{name:'Create account',exact:true}).click();await expect(page).toHaveURL(/verify-email/);
  const code=()=>mail.at(-1)?.text.match(/\b\d{6}\b/)?.[0];await expect.poll(code).toMatch(/^\d{6}$/);await page.locator('[name=code]').fill(code());await page.getByRole('button',{name:'Verify code',exact:true}).click();await expect(page.getByRole('status')).toContainText('Email verified');await page.locator('main').getByRole('link',{name:'Sign in',exact:true}).click();
  await page.locator('main [name=email]').first().fill(email);await page.locator('[name=password]').fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/en\/account/);
  const cookies=await context.cookies();expect(cookies.find(c=>c.name==='manzar_session')).toMatchObject({secure:true,httpOnly:true,sameSite:'Lax'});expect(cookies.some(c=>c.name.includes('testing'))).toBe(false);
  const admin=await context.request.get(origin+'/api/v1/admin/users');expect(admin.status()).toBe(403);expect(admin.headers()['www-authenticate']).toBeUndefined();
  await page.getByRole('button',{name:'Open account menu'}).click();await page.locator('#account-shortcuts').getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL(origin+'/en');
  await page.goto(origin+'/en/forgot-password');await page.locator('main [name=email]').first().fill(email);await page.getByRole('button',{name:'Send reset code',exact:true}).click();await expect(page).toHaveURL(/reset-password/);await page.locator('[name=code]').fill(code());await page.getByRole('button',{name:'Verify code',exact:true}).click();await page.locator('[name=password]').fill(password+'-new');await page.locator('[name=confirm]').fill(password+'-new');await page.getByRole('button',{name:'Update password',exact:true}).click();await expect(page.getByRole('status')).toContainText('Password updated');expect(page.url()).not.toContain('testing-access');
 }finally{
  for(const s of [backend,edge])if(s){s.closeAllConnections();await new Promise(r=>s.close(r));}
  if(db)await db.close();await replica.stop();const delta=relative(resolve(tmpdir()),resolve(root));if(!delta.startsWith('manzar-public-browser-'))throw Error('Unsafe test cleanup');await rm(root,{recursive:true,force:true});
 }
});
