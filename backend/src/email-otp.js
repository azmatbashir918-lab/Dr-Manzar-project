import {randomInt,randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {token,digest} from './security.js';

export const OTP_TTL_MS=600000,OTP_COOLDOWN_MS=60000,OTP_WINDOW_MS=900000,RESET_GRANT_TTL_MS=300000;
const invalid=()=>Object.assign(new Error('Invalid, expired or unavailable code. Request a new code if needed.'),{status:400});
export function createEmailOtp({db,key,sendMail,origin}){
  const hash=(userId,purpose,generation,code)=>createHmac('sha256',key).update(JSON.stringify(['email-otp',userId,purpose,generation,code])).digest('hex');
  async function issue(user,purpose){
    const delivery=await db.transaction(async()=>{
      const current=await db.one('users',{id:user.id});
      if(!current||current.suspended||(purpose==='verify'&&current.verified))return null;
      await db.update('users',{id:user.id},{$inc:{auth_serial:1}});
      const now=Date.now(),previous=await db.one('email_otps',{user_id:user.id,purpose});
      if(previous&&now-previous.last_sent_at<OTP_COOLDOWN_MS)return null;
      const sameSendWindow=previous&&now-previous.send_window_at<3600000;
      if(sameSendWindow&&previous.sends>=5)return null;
      const sameAttemptWindow=previous&&now-previous.attempt_window_at<OTP_WINDOW_MS;
      if(sameAttemptWindow&&previous.attempts>=5)return null;
      const generation=randomUUID();let code;
      do{code=String(randomInt(0,1000000)).padStart(6,'0');}
      while(previous?.code_hash&&previous.code_hash===hash(user.id,purpose,previous.generation,code));
      const row={user_id:user.id,purpose,generation,code_hash:hash(user.id,purpose,generation,code),
        code_expires_at:now+OTP_TTL_MS,last_sent_at:now,send_window_at:sameSendWindow?previous.send_window_at:now,
        sends:sameSendWindow?previous.sends+1:1,attempt_window_at:sameAttemptWindow?previous.attempt_window_at:now,
        attempts:sameAttemptWindow?previous.attempts:0,password_hash:current.password_hash,expires_at:now+3600000};
      await db.update('email_otps',{user_id:user.id,purpose},{$set:row},{upsert:true});
      if(purpose==='reset')await db.delete('tokens',{user_id:user.id,purpose:'reset-otp'});
      return{code,generation,user:current};
    });
    if(!delivery)return;
    const {code,generation,user:current}=delivery,urdu=current.language==='ur',page=purpose==='verify'?'verify-email':'reset-password';
    try{
      await sendMail({to:current.email,subject:urdu?'ڈاکٹر منظر — تصدیقی کوڈ':purpose==='verify'?'Verify your email - Dr Manzar':'Reset your password - Dr Manzar',
        text:urdu?`آپ کا تصدیقی کوڈ: ${code}\nیہ کوڈ 10 منٹ کے لیے ہے اور صرف ایک بار استعمال ہو سکتا ہے۔\n${origin}/ur/${page}\nاگر آپ نے درخواست نہیں کی تو اس پیغام کو نظر انداز کریں۔`
          :`Your ${purpose==='verify'?'email verification':'password reset'} code is: ${code}\nIt expires in 10 minutes and can be used once.\n${origin}/en/${page}\nIf you did not request this, ignore this email.`});
    }catch(error){
      await db.update('email_otps',{user_id:user.id,purpose,generation},{$set:{code_hash:null,code_expires_at:0,last_sent_at:0}});
      const safeReasons=['test_recipient_restricted','sender_domain_unverified','rate_limited','authentication_or_scope','provider_rejected'];
      console.error(JSON.stringify({event:'email_otp_delivery_failed',purpose,
        ...(error?.provider==='resend'?{provider:'resend',status:Number.isInteger(error.providerStatus)?error.providerStatus:null,reason:safeReasons.includes(error.deliveryReason)?error.deliveryReason:'provider_rejected'}:{})}));
    }
  }
  async function verify(email,code,purpose){
    const result=await db.transaction(async()=>{
      const user=await db.one('users',{email});if(!user||user.suspended||(purpose==='verify'&&user.verified))return null;
      const row=await db.one('email_otps',{user_id:user.id,purpose}),now=Date.now();
      if(!row?.code_hash||row.code_expires_at<=now||row.attempts>=5||row.password_hash!==user.password_hash)return null;
      await db.update('users',{id:user.id},{$inc:{auth_serial:1}});
      const expected=hash(user.id,purpose,row.generation,code);
      if(!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(row.code_hash,'hex'))){
        await db.update('email_otps',{user_id:user.id,purpose},{$inc:{attempts:1}});return null;
      }
      await db.update('email_otps',{user_id:user.id,purpose},{$set:{code_hash:null,code_expires_at:0}});
      if(purpose==='verify'){
        await db.update('users',{id:user.id},{$set:{verified:1}});return{message:'Email verified. You can now sign in.'};
      }
      const resetToken=token();
      await db.delete('tokens',{user_id:user.id,purpose:'reset-otp'});
      await db.insert('tokens',{token_hash:digest(resetToken),user_id:user.id,purpose:'reset-otp',password_hash:user.password_hash,expires_at:now+RESET_GRANT_TTL_MS});
      return{resetToken,expiresAt:now+RESET_GRANT_TTL_MS};
    });
    if(!result)throw invalid();return result;
  }
  return{issue,verify};
}
