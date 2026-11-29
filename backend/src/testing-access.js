import {createHash,createHmac,timingSafeEqual,randomBytes} from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import {rateLimit} from 'express-rate-limit';
const hash=v=>createHash('sha256').update(v).digest();
const equal=(a,b)=>timingSafeEqual(hash(a),hash(b));
const ttl=4*60*60*1000;
export function testingAccess(config){
  const router=express.Router(),name=config.production?'__Host-manzar_testing':'manzar_testing';
  const expected=`${config.testAccessUser}:${config.testAccessPassword}`;
  const key=createHmac('sha256',config.mfaKey).update('tester-access:'+expected).digest();
  const sign=v=>createHmac('sha256',key).update(v).digest('base64url');
  const valid=v=>{if(typeof v!=='string')return false;const [expires,nonce,mac,...extra]=v.split('.');return !extra.length&&/^\d+$/.test(expires)&&Number(expires)>Date.now()&&Number(expires)<=Date.now()+ttl&&/^[a-f0-9]{48}$/.test(nonce||'')&&equal(mac||'',sign(expires+'.'+nonce));};
  const cookie={httpOnly:true,secure:config.production,sameSite:'lax',path:'/'};
  router.use(cookieParser());
  router.use((req,res,next)=>{res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'});next();});
  router.get('/api/v1/testing-access', (req,res)=>{
    if(valid(req.cookies[name]))return res.redirect(303,'/');
    // Browser location, not forwarded host headers, selects the canonical UI.
    // Origin remains mandatory and exact for every state-changing request.
    // Helmet's default no-referrer policy serializes a navigation-form POST's
    // Origin as null. Preserve the real origin without relaxing POST validation.
    res.set('Referrer-Policy','strict-origin-when-cross-origin');
    const accessUrl=new URL('/api/v1/testing-access',config.origin).href;
    const nonce=randomBytes(18).toString('base64');
    const target=JSON.stringify(accessUrl).replace(/</g,'\\u003c');
    res.set('Content-Security-Policy',`default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action ${config.origin}; base-uri 'none'; frame-ancestors 'none'`);
    res.type('html').send(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Private development access</title><script nonce="${nonce}">{const target=new URL(${target});if(window.location.origin!==target.origin)window.location.replace(target.href);}</script><style>body{margin:0;background:#102c30;color:#321c15;font:18px Georgia,serif;display:grid;min-height:100vh;place-items:center}main{background:#fff4dc;border:2px solid #c69755;border-radius:12px;padding:32px;width:min(420px,80vw)}label{display:block;margin:20px 0}input,button{box-sizing:border-box;width:100%;padding:12px;font:inherit}button{background:#102c30;color:#fff4dc;border:1px solid #c69755}p{line-height:1.6}</style><main><h1>Private development access</h1><p>Enter your tester credentials before using the library. Reader and administrator sign-in remain separate.</p><p>Use the <a href="${accessUrl}">development website sign-in</a>. If JavaScript is disabled, open that link before entering credentials.</p><form method="post" action="${accessUrl}"><label>Tester username<input name="username" required autocomplete="username" maxlength="64"></label><label>Tester password<input name="password" type="password" required autocomplete="current-password" maxlength="512"></label><button>Enter development website</button></form></main></html>`);
  });
  const origin=(req,res,next)=>req.get('origin')===config.origin?next():res.status(403).json({error:{code:'TEST_ACCESS_ORIGIN',message:'Origin not allowed'}});
  router.post('/api/v1/testing-access',origin,rateLimit({windowMs:900000,limit:10,standardHeaders:'draft-8',legacyHeaders:false,skip:()=>config.disableRateLimits===true}),express.urlencoded({extended:false,limit:'2kb'}),(req,res)=>{
    if(typeof req.body?.username!=='string'||typeof req.body?.password!=='string'||!equal(`${req.body.username}:${req.body.password}`,expected))return res.status(401).type('html').send('<h1>Access denied</h1><p>Check your tester credentials.</p><a href="/api/v1/testing-access">Try again</a>');
    const value=(Date.now()+ttl)+'.'+randomBytes(24).toString('hex');
    res.cookie(name,value+'.'+sign(value),{...cookie,maxAge:ttl});return res.redirect(303,'/');
  });
  router.post('/api/v1/testing-access/logout',origin,(req,res)=>{res.clearCookie(name,cookie);res.status(204).end();});
  router.use((req,res,next)=>{
    if(req.method==='POST'&&req.path==='/api/v1/payments/webhook')return next();
    if(valid(req.cookies[name]))return next();
    if(req.method==='GET'&&!req.path.startsWith('/api/')&&req.accepts('html'))return res.redirect(303,'/api/v1/testing-access');
    return res.set('X-Testing-Access','required').status(401).json({error:{code:'TEST_ACCESS_REQUIRED',message:'Tester access required'}});
  });return router;
}
