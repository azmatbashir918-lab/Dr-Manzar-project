import React,{useEffect,useState} from 'react';
import {useLocation} from 'react-router-dom';
import {ShieldCheck} from 'lucide-react';
import {api} from './api';
import {returnPath,journeyLink} from './auth-journey';
import {useText,useLang,LocalLink,ErrorMessage,Notice} from './ui';

export function EmailAction({mode}){
  const t=useText(),lang=useLang(),location=useLocation(),reset=mode==='reset';
  const next=returnPath(location.search,lang);
  const [email,setEmail]=useState(location.state?.email||''),[code,setCode]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false),[message,setMessage]=useState('');
  const [grant,setGrant]=useState(null),[now,setNow]=useState(Date.now()),[nextSend,setNextSend]=useState(location.state?.requested?Date.now()+60000:0);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{if(location.hash)window.history.replaceState(null,'',location.pathname+location.search);},[location.hash,location.pathname,location.search]);
  useEffect(()=>{if(grant&&now>=grant.expiresAt){setGrant(null);setError(t('Reset authorization expired. Request a new code.','پاس ورڈ تبدیل کرنے کی مہلت ختم ہو گئی ہے۔ نیا کوڈ حاصل کریں۔'));}},[grant,now]);
  const seconds=Math.max(0,Math.ceil((nextSend-now)/1000));
  async function requestCode(){
    setBusy(true);setError('');
    try{
      await api(reset?'/auth/forgot-password':'/auth/resend-verification',{method:'POST',body:{email}});
      setCode('');setGrant(null);setNextSend(Date.now()+60000);setNow(Date.now());
      setMessage(t('If this address is eligible, a new code will arrive by email.','درخواست موصول ہو گئی ہے۔ اگر اس ای میل پر کوڈ بھیجا جا سکتا ہے تو آپ کو نیا کوڈ موصول ہو جائے گا۔'));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function submit(event){
    event.preventDefault();const values=new FormData(event.currentTarget);setBusy(true);setError('');setMessage('');
    try{
      if(grant){
        if(values.get('password')!==values.get('confirm'))throw Error(t('Passwords do not match.','دونوں پاس ورڈ ایک جیسے نہیں ہیں۔'));
        await api('/auth/reset-password',{method:'POST',body:{resetToken:grant.resetToken,password:values.get('password')}});
        setGrant(null);setDone(true);
      }else{
        const result=await api(reset?'/auth/verify-reset-otp':'/auth/verify-email',{method:'POST',body:{email,code}});
        setCode('');if(reset)setGrant(result);else setDone(true);
      }
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="wrap page-section narrow"><div className="form-card"><ShieldCheck size={30}/>
    <h1>{t(reset?(grant?'Choose a new password':'Verify password reset code'):'Verify your email',reset?(grant?'نیا پاس ورڈ منتخب کریں':'پاس ورڈ بدلنے کے کوڈ کی تصدیق کریں'):'ای میل کی تصدیق')}</h1>
    <ErrorMessage error={error}/>{message&&<Notice>{message}</Notice>}
    {!done&&!reset&&<p className="muted">{t('Use the exact email address entered during signup. If you have not registered yet, create an account first.','وہی ای میل درج کریں جو اکاؤنٹ بناتے وقت استعمال کی تھی۔ اگر ابھی رجسٹر نہیں کیا تو پہلے اکاؤنٹ بنائیں۔')} <LocalLink className="text-link" to={journeyLink('sign-up',next)}>{t('Create an account','اکاؤنٹ بنائیں')}</LocalLink></p>}
    {done?<><Notice>{t(reset?'Password updated. Sign in again.':'Email verified. You can sign in now.',reset?'پاس ورڈ تبدیل ہو گیا۔ دوبارہ سائن اِن کریں۔':'ای میل کی تصدیق ہو گئی۔ اب سائن اِن کریں۔')}</Notice><LocalLink className="button" to={journeyLink('sign-in',next)}>{t('Sign in','سائن اِن')}</LocalLink></>:
      <><p>{grant?t('Your code was verified. Set a new password within five minutes.','کوڈ کی تصدیق ہو گئی۔ پانچ منٹ میں نیا پاس ورڈ درج کریں۔'):t('Enter the six-digit code from your email. It expires in 10 minutes.','ای میل میں موصول ہونے والا چھ ہندسوں کا کوڈ درج کریں۔ یہ کوڈ ۱۰ منٹ تک استعمال کیا جا سکتا ہے۔')}</p>
      <form className="stack-form" onSubmit={submit}>
        {grant?<React.Fragment key="password"><label>{t('New password','نیا پاس ورڈ')}<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label><label>{t('Confirm new password','نیا پاس ورڈ دوبارہ درج کریں')}<input type="password" name="confirm" required minLength={12} maxLength={128} autoComplete="new-password"/></label></React.Fragment>:
          <React.Fragment key="code"><label>{t('Email address','ای میل')}<input name="email" type="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} autoComplete="email" dir="ltr" disabled={busy}/></label>
          <label>{t('Six-digit email code','چھ ہندسوں کا ای میل کوڈ')}<input name="code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} required inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="one-time-code" dir="ltr" disabled={busy}/></label></React.Fragment>}
        <button className="button" disabled={busy}>{busy?t('Please wait…','انتظار کریں…'):grant?t('Update password','پاس ورڈ تبدیل کریں'):t('Verify code','کوڈ کی تصدیق کریں')}</button>
      </form>
      {!grant&&<button type="button" className="button secondary" disabled={busy||seconds>0||!email.trim()} onClick={requestCode}>{seconds>0?t(`Resend in ${seconds}s`,`${seconds} سیکنڈ بعد دوبارہ بھیجیں`):t('Send / resend code','کوڈ بھیجیں / دوبارہ بھیجیں')}</button>}
      {grant&&<button type="button" className="text-button" disabled={busy} onClick={()=>setGrant(null)}>{t('Request another code','دوسرا کوڈ حاصل کریں')}</button>}
      </>}
  </div></section>;
}
