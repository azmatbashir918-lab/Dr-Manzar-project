import React,{useEffect,useState} from 'react';
import QRCode from 'qrcode';
import {ShieldCheck,ShieldOff} from 'lucide-react';
import {api} from './api';
import {useApp} from './context';
import {useText,useApiData,ErrorMessage,Notice,Loading} from './ui';

export function SecuritySettings(){
  const t=useText(),{acceptSession,user}=useApp(),[refresh,setRefresh]=useState(0),status=useApiData('/auth/mfa/status',refresh);
  const [mode,setMode]=useState(null),[setup,setSetup]=useState(null),[qr,setQr]=useState(''),[recovery,setRecovery]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[lockedUntil,setLockedUntil]=useState(0),[now,setNow]=useState(Date.now());
  const seconds=Math.max(0,Math.ceil((lockedUntil-now)/1000));
  useEffect(()=>{let active=true;setQr('');if(setup?.otpauthUri)QRCode.toDataURL(setup.otpauthUri,{margin:2,width:220}).then(value=>{if(active)setQr(value);}).catch(()=>{});return()=>{active=false;};},[setup]);
  useEffect(()=>{if(!lockedUntil)return;const timer=setInterval(()=>{const time=Date.now();setNow(time);if(time>=lockedUntil){setLockedUntil(0);setError('');}},1000);return()=>clearInterval(timer);},[lockedUntil]);
  function failed(e){setError(e.message);if(e.code==='MFA_LOCKED'&&Number.isFinite(e.lockedUntil)){setLockedUntil(e.lockedUntil);setNow(Date.now());}}
  async function submit(event){
    event.preventDefault();if(seconds>0)return;const values=Object.fromEntries(new FormData(event.currentTarget));setBusy(true);setError('');setMessage('');
    try{
      if(mode==='disable'){
        const session=await api('/auth/mfa/disable',{method:'POST',body:{password:values.password,code:values.code.trim()}});acceptSession(session);setMode(null);setRefresh(value=>value+1);setMessage(t('Two-factor verification is off. Your other sessions have been signed out.','دو مرحلوں کی تصدیق بند کر دی گئی ہے۔ دوسرے آلات پر آپ کے سیشن ختم کر دیے گئے ہیں۔'));
      }else if(setup){
        const session=await api('/auth/mfa/verify',{method:'POST',body:{challenge:setup.challenge,code:values.code.trim()}});acceptSession(session);setRecovery(session.recoveryCodes);setSetup(null);setMode(null);setRefresh(value=>value+1);setMessage(t('Two-factor verification is on. Save your recovery codes now.','دو مرحلوں کی تصدیق فعال ہو گئی ہے۔ بازیابی کے کوڈ ابھی محفوظ کر لیں۔'));
      }else{
        const challenge=await api('/auth/mfa/enroll',{method:'POST',body:{password:values.password}}),key=await api('/auth/mfa/setup',{method:'POST',body:{challenge:challenge.challenge}});setSetup({...key,challenge:challenge.challenge});
      }
    }catch(e){failed(e);}finally{setBusy(false);}
  }
  async function cancel(){setBusy(true);setError('');try{if(mode==='enable')await api('/auth/mfa/enroll/cancel',{method:'POST',body:{}});setSetup(null);setMode(null);}catch(e){failed(e);}finally{setBusy(false);}}
  return <section className="form-card account-security" id="account-security" aria-labelledby="security-heading"><div className="section-heading"><h2 id="security-heading">{t('Account security','اکاؤنٹ کی حفاظت')}</h2><ShieldCheck size={26} aria-hidden="true"/></div>
    <ErrorMessage error={seconds>0?t(`Too many attempts. Try again in ${Math.ceil(seconds/60)} minutes.`,`کئی ناکام کوششیں ہو چکی ہیں۔ ${Math.ceil(seconds/60)} منٹ بعد دوبارہ کوشش کریں۔`):status.error||error}/>{message&&<Notice>{message}</Notice>}
    {status.loading?<Loading/>:status.data&&<><p><strong>{t('Two-factor verification: ','دو مرحلوں کی تصدیق: ')}</strong>{status.data.enabled?t('On','فعال'):t('Off','بند')}</p><p>{t('Choose whether signing in also requires an authenticator code. Email codes for signup and password reset stay separate.','آپ انتخاب کر سکتے ہیں کہ سائن اِن کرتے وقت تصدیقی ایپ کا کوڈ بھی درکار ہو یا نہیں۔ رجسٹریشن اور پاس ورڈ کی تبدیلی کے ای میل کوڈ اس ترتیب سے الگ ہیں۔')}</p>
    {['owner','editor'].includes(user?.role)&&<p className="muted">{t('Two-factor verification is recommended for admin accounts.','انتظامی اکاؤنٹس کے لیے دو مرحلوں کی تصدیق فعال رکھنا بہتر ہے۔')}</p>}
    {recovery?<div className="security-recovery"><h3>{t('Save your recovery codes','بازیابی کے کوڈ محفوظ کریں')}</h3><p>{t('Shown once. Keep these private and offline; each code works only once.','یہ کوڈ صرف ایک بار دکھائے جاتے ہیں۔ انہیں نجی اور محفوظ جگہ پر رکھیں؛ ہر کوڈ صرف ایک بار استعمال ہو سکتا ہے۔')}</p><div className="recovery-codes" dir="ltr">{recovery.map(code=><code key={code}>{code}</code>)}</div><button type="button" className="button" onClick={()=>setRecovery(null)}>{t('I have saved my codes','میں نے کوڈ محفوظ کر لیے ہیں')}</button></div>:mode?<form className="stack-form security-form" onSubmit={submit}>
      {!setup&&<label>{t('Confirm your password','اپنا پاس ورڈ درج کریں')}<input name="password" type="password" required maxLength={128} autoComplete="current-password" autoFocus disabled={busy}/></label>}
      {setup&&<div className="authenticator-setup">{qr&&<img src={qr} alt={t('Authenticator setup QR code','تصدیقی ایپ کا کیو آر کوڈ')} width="220" height="220"/>}<p>{t('Scan this QR code in your authenticator app, or enter the key manually. Then enter its six-digit code below.','اپنی تصدیقی ایپ میں یہ کیو آر کوڈ اسکین کریں یا کلید خود درج کریں۔ پھر ایپ کا چھ ہندسوں کا کوڈ نیچے لکھیں۔')}</p><code className="secret-key" dir="ltr">{setup.secret}</code></div>}
      {(mode==='disable'||setup)&&<label>{t(mode==='disable'?'New authenticator or unused recovery code':'Six-digit authenticator code',mode==='disable'?'تصدیقی ایپ کا نیا کوڈ یا غیر استعمال شدہ بازیابی کوڈ':'تصدیقی ایپ کا چھ ہندسوں کا کوڈ')}<input name="code" required minLength={6} maxLength={setup?6:40} pattern={setup?'[0-9]{6}':undefined} inputMode={setup?'numeric':'text'} autoFocus={Boolean(setup)} autoComplete="one-time-code" dir="ltr" disabled={busy}/></label>}
      {mode==='disable'&&<p className="muted">{t('After signing in, wait for the authenticator code to change, or use an unused recovery code. Turning this off signs out your other sessions.','سائن اِن کے بعد ایپ کا کوڈ بدلنے کا انتظار کریں، یا غیر استعمال شدہ بازیابی کوڈ درج کریں۔ یہ سہولت بند کرنے سے دوسرے آلات پر آپ کے سیشن ختم ہو جائیں گے۔')}</p>}
      <div className="button-row"><button className="button" disabled={busy||seconds>0}>{busy?t('Please wait…','انتظار کریں…'):mode==='disable'?t('Confirm and turn off','تصدیق کر کے بند کریں'):setup?t('Verify and turn on','تصدیق کر کے فعال کریں'):t('Continue to setup','تصدیقی ایپ ترتیب دیں')}</button><button type="button" className="button secondary" disabled={busy} onClick={cancel}>{t('Cancel','منسوخ کریں')}</button></div>
    </form>:<button type="button" className="button secondary" disabled={busy||seconds>0} onClick={()=>{setMode(status.data.enabled?'disable':'enable');setError('');setMessage('');}}>{status.data.enabled?<ShieldOff size={18}/>:<ShieldCheck size={18}/>} {status.data.enabled?t('Turn off two-factor verification','دو مرحلوں کی تصدیق بند کریں'):t('Turn on two-factor verification','دو مرحلوں کی تصدیق فعال کریں')}</button>}
    </>}
  </section>;
}
