import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import http from 'node:http';
import express from '../../../backend/node_modules/express/index.js';
import {createRequire} from 'node:module';
const sharp=createRequire(new URL('../../../backend/package.json',import.meta.url))('sharp');
import {once} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile,mkdir,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MongoMemoryReplSet} from '../../../backend/node_modules/mongodb-memory-server/index.js';
import {openDatabase} from '../../../backend/src/db.js';
import {createApp} from '../../../backend/src/app.js';
import {hashPassword} from '../../../backend/src/security.js';
import {totp} from '../../../backend/src/totp.js';

test('author editor preserves the About record, bilingual drafts and media while publishing names across the public site',async({page,context})=>{
  test.setTimeout(180000);
  const project=fileURLToPath(new URL('../../../',import.meta.url)),root=await mkdtemp(join(tmpdir(),'manzar-author-browser-'));
  const replica=await MongoMemoryReplSet.create({binary:{version:'8.2.6',systemBinary:join(project,'backend/tools/mongodb/mongod.exe')},replSet:{count:1,storageEngine:'wiredTiger'}});
  let db,backend,edge,port;
  try{
    db=await openDatabase({uri:replica.getUri(),name:'author_browser_'+randomUUID().replaceAll('-','')});
    const frontend=express(),vercel=JSON.parse(await readFile(join(project,'frontend/vercel.json'),'utf8'));
    frontend.use((req,res,next)=>{for(const h of vercel.headers[0].headers)res.set(h.key,h.value);if(!req.url.startsWith('/api/')&&req.url!=='/robots.txt')return next();const proxy=http.request({host:'127.0.0.1',port,path:req.url,method:req.method,headers:{...req.headers,host:`127.0.0.1:${port}`,'x-forwarded-host':req.headers.host,'x-forwarded-proto':'https'}},upstream=>{res.writeHead(upstream.statusCode,upstream.headers);upstream.pipe(res);});proxy.on('error',()=>{res.writeHead(502);res.end();});req.pipe(proxy);});
    frontend.use(express.static(join(project,'frontend/dist')));frontend.get('/{*path}',(req,res)=>res.sendFile(join(project,'frontend/dist/index.html')));
    edge=http.createServer(frontend).listen(0,'127.0.0.1');await once(edge,'listening');const origin=`http://localhost:${edge.address().port}`;
    const config={production:true,publicStaging:true,origin,mfaKey:randomBytes(32),disableRateLimits:true,mediaStorageMode:'mongodb',coverDirectory:join(root,'covers'),audioDirectory:join(root,'audio'),audioWorkDirectory:join(root,'work'),privateBookDirectory:join(root,'books')};
    const password='isolated-author-browser-password';await db.insert('users',{id:randomUUID(),email:'author-owner@qa.example',name:'Author editor',role:'owner',verified:1,suspended:0,language:'en',profile:{},marketing:0,password_hash:await hashPassword(password),created_at:Date.now()});
    backend=createApp({db,config,sendMail:async()=>{},stripe:null}).listen(0,'127.0.0.1');await once(backend,'listening');port=backend.address().port;
    const call=(path,options={})=>context.request.fetch(origin+'/api/v1'+path,{...options,headers:{Origin:origin,...options.headers}});
    expect((await call('/admin/content/pages/about')).status()).toBe(401);
    let response=await call('/auth/admin/login',{method:'POST',data:{email:'author-owner@qa.example',password}});let session=await response.json();expect(response.status()).toBe(202);
    const challenge=session.challenge,setup=await(await call('/auth/mfa/setup',{method:'POST',data:{challenge}})).json();response=await call('/auth/mfa/verify',{method:'POST',data:{challenge,code:totp(setup.secret)}});session=await response.json();expect(response.status()).toBe(200);
    const write=(path,method,data)=>call(path,{method,data,headers:{'X-CSRF-Token':session.csrfToken}});
    const legacy={slug:'about',status:'draft',translations:{en:{title:'Existing biography heading',summary:'Existing English introduction',body:'Existing English biography',audioUrl:'https://example.com/old-en.mp3'},ur:{title:'اصل تعارف',summary:'اصل مختصر تعارف',body:'اصل سوانح',audioUrl:'https://example.com/old-ur.mp3'}}};
    const created=await(await write('/admin/content/pages','POST',legacy)).json();expect(created.item.id).toBeTruthy();const id=created.item.id;expect((await write(`/admin/content/${id}/publish`,'POST',{})).status()).toBe(200);
    const publicPage=await context.newPage();await publicPage.goto(origin+'/en/about');await expect(publicPage.locator('.about-scene h2')).toHaveText('Dr/Surgeon Manzar Ul Haque');await expect(publicPage.locator('#biography')).toContainText('Existing English biography');
    await page.goto(origin+'/admin/dashboard?lang=en');await page.locator('.admin-sidebar').getByRole('link',{name:'Author Profile',exact:true}).click();await expect(page).toHaveURL(origin+'/admin/author-profile?lang=en');
    await expect(page.locator('[name=body]')).toHaveValue('Existing English biography');await expect(page.locator('[name=audioUrl]')).toHaveValue('https://example.com/old-en.mp3');
    const accessibility=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();expect(accessibility.violations).toEqual([]);
    await page.locator('[name=authorName]').fill('Published English Author');await page.locator('[name=summary]').fill('Updated English introduction');await page.locator('[name=body]').fill('Updated English biography');
    await page.locator('[name=qualifications]').fill('Verified qualifications');await page.locator('[name=professionalExperience]').fill('Professional career');await page.locator('[name=literaryContributions]').fill('Literary works');await page.locator('[name=achievements]').fill('Awards and achievements');await page.locator('[name=audioUrl]').fill('');
    await page.locator('.author-editor .language-tabs').getByRole('button',{name:'اردو',exact:true}).click();await expect(page.locator('[name=body]')).toHaveValue('اصل سوانح');await expect(page.locator('[name=authorName]')).toHaveValue('جراح منظر الحق');
    await page.locator('[name=authorName]').fill('مصنف کا نیا نام');await page.locator('[name=summary]').fill('نیا مختصر تعارف');await page.locator('[name=body]').fill('نئی سوانح حیات');await page.locator('[name=qualifications]').fill('تعلیمی اسناد');await page.locator('[name=audioUrl]').fill('');
    // Browsers may fall back to PNG when WebP canvas export is unsupported.
    await page.evaluate(()=>{window.originalAuthorToBlob=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(callback,type,quality){return window.originalAuthorToBlob.call(this,callback,'image/png',quality);};});
    const photo=await sharp({create:{width:800,height:600,channels:3,background:'#96682b'}}).png().toBuffer();await page.getByLabel('Choose author photograph',{exact:true}).setInputFiles({name:'author.png',mimeType:'image/png',buffer:photo});await expect(page.locator('.author-crop canvas')).toBeVisible();
    await page.getByLabel('Photo zoom',{exact:true}).focus();await page.getByLabel('Photo zoom',{exact:true}).press('ArrowRight');await page.getByRole('button',{name:'Use cropped photo',exact:true}).click();await expect(page.locator('.author-photo-editor .author-preview-photo')).toBeVisible();
    const firstPhoto=await page.locator('.author-photo-editor .author-preview-photo').getAttribute('src');const image=await context.request.get(origin+firstPhoto);expect(image.status()).toBe(200);const meta=await sharp(await image.body()).metadata();expect(meta.width/meta.height).toBeCloseTo(.8,1);
    await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=window.originalAuthorToBlob;delete window.originalAuthorToBlob;});
    await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Author draft saved'})).toBeVisible();expect((await(await call('/content/pages/about')).json()).item.translations.en.summary).toBe('Existing English introduction');
    expect((await(await call('/admin/content/pages/about')).json()).item.id).toBe(id);expect(await db.count('content',{kind:'pages'})).toBe(1);
    await page.getByRole('button',{name:'Preview',exact:true}).click();await expect(page.locator('dialog[open]')).toContainText('مصنف کا نیا نام');await page.locator('dialog[open]').getByRole('button',{name:'English',exact:true}).click();await expect(page.locator('dialog[open]')).toContainText('Verified qualifications');await page.getByRole('button',{name:'Close preview',exact:true}).click();
    await page.getByRole('button',{name:'Publish author profile',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Author profile published'})).toBeVisible();
    // The already-open public tab receives the timestamp-only storage event, without reload/deployment.
    await expect(publicPage.locator('.site-header .wordmark strong')).toHaveText('Published English Author');await expect(publicPage.locator('.about-scene h2')).toHaveText('Published English Author');await expect(publicPage.locator('.footer-brand')).toHaveText('Published English Author');await expect(publicPage.locator('#biography')).toContainText('Verified qualifications');
    await expect(publicPage).toHaveTitle(/Published English Author/);await expect(publicPage.locator('meta[name="description"]')).toHaveAttribute('content','Updated English introduction');
    const output=join(project,'output/author-profile');await mkdir(output,{recursive:true});await publicPage.screenshot({path:join(output,'english-about.png'),fullPage:true});
    await publicPage.goto(origin+'/en');await expect(publicPage.locator('.library-hero h1')).toHaveText('Published English Author');await expect(publicPage.locator('.author-introduction')).toContainText('Updated English introduction');
    await publicPage.goto(origin+'/ur/about');await expect(publicPage.locator('.about-scene h2')).toHaveText('مصنف کا نیا نام');await expect(publicPage.locator('#biography')).toContainText('نئی سوانح حیات');await expect(publicPage.locator('html')).toHaveAttribute('dir','rtl');await publicPage.screenshot({path:join(output,'urdu-about.png'),fullPage:true});
    await page.getByRole('button',{name:'Adjust crop',exact:true}).click();await expect(page.locator('.author-crop canvas')).toBeVisible();await page.getByRole('button',{name:'Use cropped photo',exact:true}).click();await expect(page.locator('.author-photo-editor .author-preview-photo')).not.toHaveAttribute('src',firstPhoto);const replacement=await page.locator('.author-photo-editor .author-preview-photo').getAttribute('src');expect(replacement).not.toBe(firstPhoto);
    await page.getByRole('button',{name:'Publish author profile',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Author profile published'})).toBeVisible();
    await unlink(join(config.coverDirectory,replacement.split('/').at(-1)));expect((await context.request.get(origin+replacement)).status()).toBe(200);
    for(const viewport of [{width:768,height:1024},{width:390,height:844}]){await page.setViewportSize(viewport);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);await publicPage.setViewportSize(viewport);expect(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);}
    await page.evaluate(()=>document.activeElement?.blur());await page.screenshot({path:join(output,'mobile-author-editor.png'),fullPage:true});
    await page.getByRole('button',{name:'Remove photograph',exact:true}).click();await page.getByRole('button',{name:'Publish author profile',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Author profile published'})).toBeVisible();await expect(publicPage.locator('.about-portrait > img')).toHaveCount(0);expect((await context.request.get(origin+firstPhoto)).status()).toBe(200);
    await page.getByRole('button',{name:'Revisions',exact:true}).click();await page.getByRole('button',{name:'Restore as draft',exact:true}).first().click();await expect(page.getByRole('status').filter({hasText:'Earlier version restored as a draft'})).toBeVisible();expect((await(await call('/content/pages/about')).json()).item.coverUrl).toBeUndefined();
    const final=(await(await call('/admin/content/pages/about')).json()).item;expect(final.id).toBe(id);expect(final.slug).toBe('about');expect(final.translations.ur.body).toBeTruthy();expect(await db.count('content',{kind:'pages'})).toBe(1);
    await publicPage.close();
  }finally{
    for(const server of [backend,edge])if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    if(db)await db.close();await replica.stop();const delta=relative(resolve(tmpdir()),resolve(root));if(!delta.startsWith('manzar-author-browser-'))throw Error('Unsafe cleanup');await rm(root,{recursive:true,force:true});
  }
});
