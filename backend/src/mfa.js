import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { token,digest,checkPassword } from './security.js';
import { newSecret,seal,unseal,verifyTotp } from './totp.js';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const challengeSchema=z.string().regex(/^[a-f0-9]{64}$/);
export const needsMfa=(user,enabled)=>Boolean(enabled)||(['owner','editor'].includes(user.role)&&user.mfa_opt_out!==true);
export const staffProofSatisfied=(user,session,enabled)=>['owner','editor'].includes(user?.role)&&(enabled?session?.mfa_verified===1:user.mfa_opt_out===true);
const lockedError=until=>Object.assign(fail(429,'Two-factor verification is temporarily locked.'),{
  code:'MFA_LOCKED',lockedUntil:until,retryAfterSeconds:Math.max(1,Math.ceil((until-Date.now())/1000)),
});
export function createMfa({db,key,audit,makeSession,sendSession}){
  if(!Buffer.isBuffer(key)||key.length!==32)throw new Error('A 32-byte MFA key is required');
  async function checkLock(userId){
    const state=await db.one('mfa_attempts',{user_id:userId});
    if(state?.locked_until>Date.now())throw lockedError(state.locked_until);
  }
  async function challenge(raw){
    const row=await db.one('mfa_challenges',{token_hash:digest(raw),expires_at:{$gt:Date.now()}});
    if(!row)throw fail(401,'Invalid or expired two-factor challenge. Sign in again.');
    const user=await db.one('users',{id:row.user_id});
    if(!user||user.suspended||!user.verified)throw fail(401,'Account unavailable');
    if(row.admin_portal&&!['owner','editor'].includes(user.role))throw fail(403,'Administrator access required.');
    await checkLock(user.id);return{row,user};
  }
  async function begin(user,adminPortal=false){
    return db.transaction(async()=>{
      const current=await db.one('users',{id:user.id});
      if(!current||current.suspended||!current.verified||current.password_hash!==user.password_hash)throw fail(401,'Credentials changed. Sign in again.');
      await db.update('users',{id:user.id},{$inc:{auth_serial:1}});
      await db.update('mfa_attempts',{user_id:user.id},{$inc:{serial:1},$setOnInsert:{failures:0,locked_until:0}},{upsert:true});
      await checkLock(user.id);
      const mode=await db.one('mfa_secrets',{user_id:user.id})?'login':'setup',raw=token();
      let encryptedSecret=null;
      if(mode==='setup'){
        const state=await db.one('mfa_attempts',{user_id:user.id}),now=Date.now();
        // Keep an unconfirmed QR key stable through sign-in retries and a lockout.
        // Password changes invalidate it; successful enrollment removes it.
        let expiresAt=now+3600000;
        if(state?.pending_setup_secret&&state.pending_setup_expires_at>now&&state.pending_setup_password_hash===current.password_hash){
          encryptedSecret=state.pending_setup_secret;expiresAt=state.pending_setup_expires_at;
        }else{
          const previous=await db.one('mfa_challenges',{user_id:user.id,mode:'setup'});
          if(!state?.pending_setup_secret&&previous?.encrypted_secret&&previous.expires_at+3300000>now){encryptedSecret=previous.encrypted_secret;expiresAt=previous.expires_at+3300000;}
          else encryptedSecret=seal(newSecret(),key,user.id);
        }
        await db.update('mfa_attempts',{user_id:user.id},{$set:{pending_setup_secret:encryptedSecret,pending_setup_expires_at:expiresAt,pending_setup_password_hash:current.password_hash}});
      }
      await db.delete('mfa_challenges',{$or:[{user_id:user.id},{expires_at:{$lte:Date.now()}}]});
      await db.insert('mfa_challenges',{token_hash:digest(raw),user_id:user.id,mode,admin_portal:adminPortal,encrypted_secret:encryptedSecret,expires_at:Date.now()+300000});
      return{mfaRequired:true,setupRequired:mode==='setup',challenge:raw,expiresIn:300};
    });
  }
  async function setup(req,res){
    const {challenge:raw}=z.object({challenge:challengeSchema}).strict().parse(req.body);
    const data=await db.transaction(async()=>{
      const {row,user}=await challenge(raw);
      if(row.mode!=='setup'||await db.one('mfa_secrets',{user_id:user.id}))throw fail(409,'Two-factor authentication is already enabled');
      const secret=row.encrypted_secret?unseal(row.encrypted_secret,key,user.id):newSecret();
      await db.update('mfa_challenges',{token_hash:row.token_hash},{$set:{encrypted_secret:seal(secret,key,user.id)}});
      return{secret,otpauthUri:`otpauth://totp/${encodeURIComponent(`Dr Manzar:${user.email}`)}?secret=${secret}&issuer=Dr%20Manzar&algorithm=SHA1&digits=6&period=30`};
    });res.json(data);
  }
  async function verify(req,res){
    const {challenge:raw,code}=z.object({challenge:challengeSchema,code:z.string().min(6).max(40)}).strict().parse(req.body);
    const result=await db.transaction(async()=>{
      const first=await challenge(raw);
      await db.update('mfa_attempts',{user_id:first.user.id},{$inc:{serial:1},$setOnInsert:{failures:0,locked_until:0}},{upsert:true});
      const {row,user}=await challenge(raw),enabled=await db.one('mfa_secrets',{user_id:user.id});
      let accepted=false,usedRecovery=false,step=null,recoveryCodes;
      if(row.mode==='setup'){
        if(enabled||!row.encrypted_secret)throw fail(409,'Start authenticator setup first');
        step=verifyTotp(unseal(row.encrypted_secret,key,user.id),code);accepted=step!==null;
      }else if(enabled){
        step=verifyTotp(unseal(enabled.encrypted_secret,key,user.id),code,enabled.last_step);accepted=step!==null;
        if(!accepted&&/^[a-f0-9]{8}(?:-[a-f0-9]{8}){2}$/i.test(code)){
          accepted=Boolean((await db.delete('mfa_recovery',{user_id:user.id,code_hash:digest(code.toLowerCase())})).deletedCount);usedRecovery=accepted;
        }
      }
      if(!accepted){
        const state=await db.one('mfa_attempts',{user_id:user.id});
        const failures=(state?.locked_until>0&&state.locked_until<=Date.now()?0:state?.failures||0)+1;
        const lockedUntil=failures>=5?Date.now()+900000:0;
        await db.update('mfa_attempts',{user_id:user.id},{$set:{failures,locked_until:lockedUntil}});
        await audit(user.id,'mfa.failed',user.id);return lockedUntil?{mfaLockedUntil:lockedUntil}:null;
      }
      if(row.mode==='setup'){
        await db.insert('mfa_secrets',{user_id:user.id,encrypted_secret:row.encrypted_secret,last_step:step,enabled_at:Date.now()});
        await db.update('users',{id:user.id},{$set:{mfa_opt_out:false},$inc:{auth_serial:1}});
        recoveryCodes=Array.from({length:10},()=>randomBytes(12).toString('hex').match(/.{8}/g).join('-'));
        for(const value of recoveryCodes)await db.insert('mfa_recovery',{code_hash:digest(value),user_id:user.id});
        await db.delete('sessions',{user_id:user.id});await audit(user.id,'mfa.enabled',user.id);
      }else if(!usedRecovery)await db.update('mfa_secrets',{user_id:user.id},{$set:{last_step:step}});
      await db.update('mfa_attempts',{user_id:user.id},{$set:{failures:0,locked_until:0},$unset:{pending_setup_secret:'',pending_setup_expires_at:'',pending_setup_password_hash:''}});
      await db.delete('mfa_challenges',{user_id:user.id});
      await audit(user.id,usedRecovery?'mfa.recovery.used':'mfa.verified',user.id);
      return{...(await makeSession(user,req.session?.token_hash,true)),...(recoveryCodes?{recoveryCodes}:{})};
    });
    if(!result)throw fail(401,'Invalid or already-used two-factor code');
    if(result.mfaLockedUntil)throw lockedError(result.mfaLockedUntil);
    sendSession(res,result);
  }
  async function required(user){return needsMfa(user,await db.one('mfa_secrets',{user_id:user.id}));}
  async function activeAccount(req,{allowLocked=false}={}){
    const user=await db.one('users',{id:req.user.id}),session=await db.one('sessions',{token_hash:req.session.token_hash,user_id:req.user.id,expires_at:{$gt:Date.now()}});
    if(!user||user.suspended||!user.verified||!session)throw fail(401,'Sign in again to change security settings');
    await db.update('sessions',{token_hash:session.token_hash},{$inc:{security_serial:1}});
    await db.update('users',{id:user.id},{$inc:{auth_serial:1}});
    await db.update('mfa_attempts',{user_id:user.id},{$inc:{serial:1},$setOnInsert:{failures:0,locked_until:0}},{upsert:true});
    if(!allowLocked)await checkLock(user.id);return user;
  }
  async function failedSecurityCheck(userId){
    const state=await db.one('mfa_attempts',{user_id:userId});
    const failures=(state?.locked_until>0&&state.locked_until<=Date.now()?0:state?.failures||0)+1;
    const lockedUntil=failures>=5?Date.now()+900000:0;
    await db.update('mfa_attempts',{user_id:userId},{$set:{failures,locked_until:lockedUntil}});
    await audit(userId,'mfa.settings.failed',userId);return lockedUntil?{mfaLockedUntil:lockedUntil}:null;
  }
  function securityResult(result){
    if(!result)throw fail(401,'Could not verify account security details');
    if(result.mfaLockedUntil)throw lockedError(result.mfaLockedUntil);
    return result;
  }
  async function status(req,res){
    const enabled=Boolean(await db.one('mfa_secrets',{user_id:req.user.id}));res.json({enabled,required:needsMfa(req.user,enabled)});
  }
  async function enroll(req,res){
    const {password}=z.object({password:z.string().min(1).max(128)}).strict().parse(req.body);
    const result=await db.transaction(async()=>{
      const user=await activeAccount(req);
      if(await db.one('mfa_secrets',{user_id:user.id}))throw fail(409,'Two-factor authentication is already enabled');
      if(!await checkPassword(password,user.password_hash))return failedSecurityCheck(user.id);
      return begin(user);
    });res.status(202).json(securityResult(result));
  }
  async function cancelEnrollment(req,res){
    z.object({}).strict().parse(req.body);
    await db.transaction(async()=>{
      const user=await activeAccount(req,{allowLocked:true});
      if(await db.one('mfa_secrets',{user_id:user.id}))throw fail(409,'Two-factor authentication is already enabled');
      await db.delete('mfa_challenges',{user_id:user.id,mode:'setup'});
      await db.update('mfa_attempts',{user_id:user.id},{$unset:{pending_setup_secret:'',pending_setup_expires_at:'',pending_setup_password_hash:''}});
      await audit(user.id,'mfa.enrollment.cancelled',user.id);
    });res.status(204).end();
  }
  async function disable(req,res){
    const {password,code}=z.object({password:z.string().min(1).max(128),code:z.string().min(6).max(40)}).strict().parse(req.body);
    const result=await db.transaction(async()=>{
      const user=await activeAccount(req),enabled=await db.one('mfa_secrets',{user_id:user.id});
      if(!enabled)throw fail(409,'Two-factor authentication is not enabled');
      if(!await checkPassword(password,user.password_hash))return failedSecurityCheck(user.id);
      let accepted=verifyTotp(unseal(enabled.encrypted_secret,key,user.id),code,enabled.last_step)!==null;
      if(!accepted&&/^[a-f0-9]{8}(?:-[a-f0-9]{8}){2}$/i.test(code))accepted=Boolean((await db.delete('mfa_recovery',{user_id:user.id,code_hash:digest(code.toLowerCase())})).deletedCount);
      if(!accepted)return failedSecurityCheck(user.id);
      await db.delete('mfa_secrets',{user_id:user.id});await db.delete('mfa_recovery',{user_id:user.id});
      await db.delete('mfa_challenges',{user_id:user.id});await db.delete('mfa_attempts',{user_id:user.id});
      await db.update('users',{id:user.id},{$set:{mfa_opt_out:true}});
      await db.delete('sessions',{user_id:user.id});await audit(user.id,'mfa.disabled',user.id);
      return makeSession({...user,mfa_opt_out:true},null,false);
    });sendSession(res,securityResult(result));
  }
  return{begin,setup,verify,required,status,enroll,cancelEnrollment,disable};
}
