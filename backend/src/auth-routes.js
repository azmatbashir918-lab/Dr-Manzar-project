import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { token,digest,hashPassword,checkPassword,publicUser } from './security.js';
import * as schemas from './schemas.js';
import { createMfa,staffProofSatisfied } from './mfa.js';
import { createEmailOtp } from './email-otp.js';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const neutral={message:'If the address is eligible, an email will be sent.'};
export function installAuth(app,{db,config,sendMail,audit,limiter}){
  const cookieName='manzar_session';
  app.use(async(req,res,next)=>{
    req.requestId=randomUUID();res.set('X-Request-Id',req.requestId);
    if(['/api/v1/auth','/api/v1/users','/api/v1/admin'].some(path=>req.path.startsWith(path)))res.set('Cache-Control','private, no-store');
    if(!['GET','HEAD','OPTIONS'].includes(req.method)&&(config.publicStaging||req.headers.origin)&&req.headers.origin!==config.origin)throw fail(403,'Origin not allowed');
    if(req.cookies[cookieName]){
      const session=await db.one('sessions',{token_hash:digest(req.cookies[cookieName]),expires_at:{$gt:Date.now()}});
      const user=session?await db.one('users',{id:session.user_id}):null;
      if(user&&!user.suspended){req.session=session;req.user=user;}
    }next();
  });
  const auth=(req,res,next)=>req.user?next():next(fail(401,'Sign in required'));
  const verified=(req,res,next)=>req.user?.verified?next():next(fail(403,'Verify your email first'));
  const csrf=(req,res,next)=>req.session&&req.get('x-csrf-token')===req.session.csrf?next():next(fail(403,'Invalid CSRF token'));
  const staff=(req,res,next)=>['owner','editor'].includes(req.user?.role)?next():next(fail(403,'Staff access required'));
  const owner=(req,res,next)=>req.user?.role==='owner'?next():next(fail(403,'Owner access required'));
  const staffMfa=async(req,res,next)=>staffProofSatisfied(req.user,req.session,await db.one('mfa_secrets',{user_id:req.user.id}))?next():next(fail(403,'Admin two-factor verification required. Sign in again.'));
  async function makeSession(user,previous,mfa=false){
    const sessionToken=token(),csrfToken=token();
    if(previous)await db.delete('sessions',{token_hash:previous});
    await db.delete('sessions',{expires_at:{$lte:Date.now()}});
    await db.insert('sessions',{token_hash:digest(sessionToken),user_id:user.id,csrf:csrfToken,expires_at:Date.now()+28800000,mfa_verified:Number(mfa)});
    return{sessionToken,user:publicUser(user),csrfToken};
  }
  function sendSession(res,{sessionToken,...data}){
    res.cookie(cookieName,sessionToken,{httpOnly:true,secure:config.production,sameSite:'lax',path:'/api',maxAge:28800000});res.json(data);
  }
  const mfa=createMfa({db,key:config.mfaKey,audit,makeSession,sendSession}),emailLimiter=limiter(5,3600000),loginLimiter=limiter(12),mfaLimiter=limiter(20),dummyHash=hashPassword(token());
  app.post('/api/v1/auth/mfa/setup',mfaLimiter,mfa.setup);app.post('/api/v1/auth/mfa/verify',mfaLimiter,mfa.verify);
  app.get('/api/v1/auth/mfa/status',auth,verified,mfa.status);
  app.post('/api/v1/auth/mfa/enroll',auth,verified,csrf,mfaLimiter,mfa.enroll);
  app.post('/api/v1/auth/mfa/enroll/cancel',auth,verified,csrf,mfaLimiter,mfa.cancelEnrollment);
  app.post('/api/v1/auth/mfa/disable',auth,verified,csrf,mfaLimiter,mfa.disable);
  const otp=createEmailOtp({db,key:config.mfaKey,sendMail,origin:config.origin});
  const otpInput=z.object({email:schemas.email,code:z.string().regex(/^\d{6}$/)}).strict();
  async function consume(raw,purpose,fn){
    return db.transaction(async()=>{
      const row=await db.one('tokens',{token_hash:digest(raw),purpose,expires_at:{$gt:Date.now()}});
      if(!row)throw fail(400,'Invalid or expired reset authorization');
      const user=await db.one('users',{id:row.user_id});if(!user||user.suspended||row.password_hash!==user.password_hash)throw fail(400,'Invalid or expired reset authorization');
      await fn(user);await db.delete('tokens',{user_id:user.id,purpose});
    });
  }
  app.post('/api/v1/auth/register',emailLimiter,async(req,res)=>{
    const data=schemas.signup.parse(req.body),encoded=await hashPassword(data.password);
    if(!await db.one('users',{email:data.email})){
      const user={id:randomUUID(),email:data.email,name:data.name,password_hash:encoded,role:'reader',verified:0,suspended:0,language:data.language,profile:{},marketing:Number(data.marketingConsent),consent_at:data.marketingConsent?Date.now():null,terms_version:'1.1',created_at:Date.now()};
      try{await db.insert('users',user);}catch(error){if(error.code===11000)return res.status(202).json(neutral);throw error;}
      await otp.issue(user,'verify');
    }res.status(202).json(neutral);
  });
  app.post('/api/v1/auth/resend-verification',emailLimiter,async(req,res)=>{
    const {email}=z.object({email:schemas.email}).strict().parse(req.body),user=await db.one('users',{email});
    if(user&&!user.verified&&!user.suspended)await otp.issue(user,'verify');res.status(202).json(neutral);
  });
  app.post('/api/v1/auth/verify-email',limiter(20),async(req,res)=>{
    const data=otpInput.parse(req.body);res.json(await otp.verify(data.email,data.code,'verify'));
  });
  const login=(adminPortal=false)=>async(req,res)=>{
    const data=z.object({email:schemas.email,password:z.string().min(1).max(128)}).strict().parse(req.body),user=await db.one('users',{email:data.email});
    const correct=await checkPassword(data.password,user?.password_hash||await dummyHash);
    if(!user||!correct||user.suspended)throw fail(401,'Invalid credentials');if(!user.verified)throw fail(403,'Verify your email first');
    if(adminPortal&&!['owner','editor'].includes(user.role))throw fail(403,'Administrator access required. Use the reader login for your account.');
    const result=await db.transaction(async()=>{
      const current=await db.one('users',{id:user.id});
      if(!current||current.suspended||!current.verified||current.password_hash!==user.password_hash)throw fail(401,'Credentials changed. Sign in again.');
      if(adminPortal&&!['owner','editor'].includes(current.role))throw fail(403,'Administrator access required.');
      if(await mfa.required(current))return{mfa:await mfa.begin(current,adminPortal)};
      await db.update('users',{id:user.id},{$inc:{auth_serial:1}});
      return makeSession(current,req.session?.token_hash);
    });if(result.mfa)return res.status(202).json(result.mfa);sendSession(res,result);
  };
  app.post('/api/v1/auth/login',loginLimiter,login());
  app.post('/api/v1/auth/admin/login',loginLimiter,login(true));
  app.get('/api/v1/auth/me',auth,(req,res)=>res.json({user:publicUser(req.user),csrfToken:req.session.csrf}));
  app.post('/api/v1/auth/logout',auth,csrf,async(req,res)=>{await db.delete('sessions',{token_hash:req.session.token_hash});res.clearCookie(cookieName,{path:'/api',httpOnly:true,secure:config.production,sameSite:'lax'});res.status(204).end();});
  app.post('/api/v1/auth/forgot-password',emailLimiter,async(req,res)=>{const {email}=z.object({email:schemas.email}).strict().parse(req.body),user=await db.one('users',{email});if(user&&!user.suspended)await otp.issue(user,'reset');res.status(202).json(neutral);});
  app.post('/api/v1/auth/verify-reset-otp',limiter(20),async(req,res)=>{const data=otpInput.parse(req.body);res.json(await otp.verify(data.email,data.code,'reset'));});
  app.post('/api/v1/auth/reset-password',limiter(10),async(req,res)=>{
    const data=z.object({resetToken:z.string().regex(/^[a-f0-9]{64}$/),password:schemas.password}).strict().parse(req.body),encoded=await hashPassword(data.password);
    await consume(data.resetToken,'reset-otp',async user=>{await db.update('users',{id:user.id},{$set:{password_hash:encoded}});await db.delete('sessions',{user_id:user.id});await db.delete('mfa_challenges',{user_id:user.id});await db.updateMany('email_otps',{user_id:user.id},{$set:{code_hash:null,code_expires_at:0}});});res.json({message:'Password updated. Sign in again.'});
  });
  app.patch('/api/v1/users/me',auth,csrf,async(req,res)=>{
    const data=schemas.profile.parse(req.body);
    await db.transaction(async()=>{
      const user=await db.one('users',{id:req.user.id});
      await db.update('users',{id:user.id},{$set:{name:data.name??user.name,language:data.language??user.language,profile:{...user.profile,...data.profile},marketing:data.marketingConsent===undefined?user.marketing:Number(data.marketingConsent),consent_at:data.marketingConsent===undefined?user.consent_at:Date.now()}});
    });res.json({user:publicUser(await db.one('users',{id:req.user.id}))});
  });
  return{auth,verified,csrf,staff,owner,staffMfa};
}
