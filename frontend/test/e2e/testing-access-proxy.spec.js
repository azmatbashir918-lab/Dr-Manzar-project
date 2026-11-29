import {test,expect} from '@playwright/test';
import express from '../../../backend/node_modules/express/index.js';
import helmet from '../../../backend/node_modules/helmet/index.mjs';
import http from 'node:http';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {testingAccess} from '../../../backend/src/testing-access.js';

test('tester form preserves Origin through a host-rewriting proxy with Helmet and secure cookies',async({page,context})=>{
  const config={production:true,origin:'',mfaKey:randomBytes(32),testAccessUser:'isolated-tester',testAccessPassword:'isolated-proxy-test-password',disableRateLimits:true};
  const observed=[],app=express();app.use(helmet());
  app.use((req,res,next)=>{observed.push({method:req.method,path:req.path,origin:req.get('origin'),host:req.get('host')});next()});
  app.get('/api/v1/health',(req,res)=>res.json({status:'ok'}));
  app.use(testingAccess(config));app.get('/',(req,res)=>res.type('html').send('<h1>Protected library</h1><a href="/sign-up">Create account</a>'));
  app.get('/sign-up',(req,res)=>res.type('html').send('<h1>Reader registration</h1>'));
  app.get('/api/v1/content/books',(req,res)=>res.json({items:[]}));
  const backend=app.listen(0,'127.0.0.1');await once(backend,'listening');const internal=`127.0.0.1:${backend.address().port}`;
  const proxy=http.createServer((req,res)=>{const r=http.request({host:'127.0.0.1',port:backend.address().port,path:req.url,method:req.method,headers:{...req.headers,host:internal,'x-forwarded-host':req.headers.host,'x-forwarded-proto':'https'}},upstream=>{res.writeHead(upstream.statusCode,upstream.headers);upstream.pipe(res)});r.on('error',()=>{res.writeHead(502);res.end()});req.pipe(r)}).listen(0,'127.0.0.1');await once(proxy,'listening');config.origin=`http://localhost:${proxy.address().port}`;
  try{
    // Start on the backend host: canonical navigation must happen before login.
    await page.goto(`http://${internal}/api/v1/testing-access`);await expect(page).toHaveURL(config.origin+'/api/v1/testing-access');
    const entry=await context.request.get(config.origin+'/api/v1/testing-access');expect(entry.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
    await page.getByLabel('Tester username').fill(config.testAccessUser);await page.getByLabel('Tester password').fill(config.testAccessPassword);
    await page.getByRole('button',{name:'Enter development website'}).click();await expect(page.getByRole('heading')).toHaveText('Protected library');await expect(page).toHaveURL(config.origin+'/');
    const post=observed.find(r=>r.method==='POST'&&r.path==='/api/v1/testing-access');expect(post.origin).toBe(config.origin);expect(post.host).toBe(internal);expect(post.host).not.toBe(new URL(config.origin).host);
    const cookie=(await context.cookies()).find(c=>c.name==='__Host-manzar_testing');expect(cookie).toMatchObject({httpOnly:true,secure:true,sameSite:'Lax',path:'/'});expect(await page.evaluate(()=>document.cookie)).not.toContain('manzar_testing');expect(await page.evaluate(()=>localStorage.length+sessionStorage.length)).toBe(0);
    await page.getByRole('link',{name:'Create account'}).click();await page.reload();await expect(page.getByRole('heading')).toHaveText('Reader registration');
    const api=await context.request.get(config.origin+'/api/v1/content/books');expect(api.status()).toBe(200);expect(api.headers()['www-authenticate']).toBeUndefined();
    // No relaxation for forged, null, or absent origins, even with forged forwarding.
    for(const origin of ['null','https://evil.example']){const denied=await context.request.post(config.origin+'/api/v1/testing-access',{headers:{Origin:origin,'X-Forwarded-Host':new URL(config.origin).host},form:{username:config.testAccessUser,password:config.testAccessPassword}});expect(denied.status()).toBe(403);expect((await denied.json()).error.code).toBe('TEST_ACCESS_ORIGIN');}
    const missing=await context.request.post(config.origin+'/api/v1/testing-access',{form:{username:config.testAccessUser,password:config.testAccessPassword}});expect(missing.status()).toBe(403);
    await context.clearCookies();expect((await context.request.get(config.origin+'/api/v1/content/books')).status()).toBe(401);expect((await context.request.get(config.origin+'/api/v1/health')).status()).toBe(200);
  }finally{backend.closeAllConnections();proxy.closeAllConnections();await Promise.all([new Promise(r=>backend.close(r)),new Promise(r=>proxy.close(r))]);}
});
