import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { KeyRound, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { api } from './api';
import { returnPath, journeyLink } from './auth-journey';
import { useApp } from './context';
import { useLang, useText, LocalLink, ErrorMessage, Notice, Arrow } from './ui';

export function AuthPage({ mode, adminPortal = false }) {
  const t = useText(), lang = useLang(), navigate = useNavigate(), location = useLocation(), { acceptSession } = useApp();
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [challenge, setChallenge] = useState(null), [setup, setSetup] = useState(null), [qr, setQr] = useState(''), [recovery, setRecovery] = useState(null);
  const [lockedUntil,setLockedUntil]=useState(0),[now,setNow]=useState(Date.now());
  const lockSeconds=Math.max(0,Math.ceil((lockedUntil-now)/1000));
  useEffect(()=>{
    if(!lockedUntil)return;
    const tick=()=>{const time=Date.now();setNow(time);if(time>=lockedUntil){setLockedUntil(0);setError('');}};
    tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);
  },[lockedUntil]);
  const next = returnPath(location.search, lang);
  const destination = adminPortal ? `/admin/dashboard?lang=${lang}` : next || `/${lang}/account`;
  useEffect(() => { if (setup?.otpauthUri) QRCode.toDataURL(setup.otpauthUri, { margin: 2, width: 220 }).then(setQr).catch(() => setQr('')); }, [setup]);
  async function submit(e) {
    e.preventDefault(); if(lockSeconds>0)return; const values = Object.fromEntries(new FormData(e.currentTarget)); setError(''); setMessage(''); setBusy(true);
    try {
      if (challenge) {
        const result = await api('/auth/mfa/verify', { method: 'POST', body: { challenge: challenge.challenge, code: values.code.trim() } });
        acceptSession(result); setSetup(null); setQr('');
        if (result.recoveryCodes) setRecovery(result.recoveryCodes); else navigate(destination);
      } else if (mode === 'login') {
        const result = await api(adminPortal ? '/auth/admin/login' : '/auth/login', { method: 'POST', body: { email: values.email, password: values.password } });
        if (result.mfaRequired) {
          setChallenge(result);
          if (result.setupRequired) setSetup(await api('/auth/mfa/setup', { method: 'POST', body: { challenge: result.challenge } }));
        } else { acceptSession(result); navigate(destination); }
      } else if (mode === 'register') {
        if (values.password !== values.confirmPassword) throw new Error(t('Passwords do not match.', 'دونوں پاس ورڈ ایک جیسے نہیں ہیں۔'));
        await api('/auth/register', { method: 'POST', body: { name: values.name, email: values.email, password: values.password,
          language: lang, acceptTerms: values.acceptTerms === 'on', marketingConsent: values.marketing === 'on' } });
        navigate(journeyLink(`/${lang}/verify-email`,next),{state:{email:values.email,requested:true}});
      } else { await api('/auth/forgot-password', { method: 'POST', body: { email: values.email } }); navigate(adminPortal ? `/admin/reset-password?lang=${lang}` : journeyLink(`/${lang}/reset-password`,next),{state:{email:values.email,requested:true}}); }
    } catch (e) {
      setError(e.message);
      if(e.code==='MFA_LOCKED'&&Number.isFinite(e.lockedUntil)){
        setLockedUntil(e.lockedUntil);setNow(Date.now());setChallenge(null);setSetup(null);setQr('');
      }
    } finally { setBusy(false); }
  }
  async function resend(e) {
    e.preventDefault(); const email = new FormData(e.currentTarget).get('email'); setBusy(true); setError('');
    try { await api('/auth/resend-verification', { method: 'POST', body: { email } }); navigate(journeyLink(`/${lang}/verify-email`,next),{state:{email,requested:true}}); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section className={`auth-section wrap ${adminPortal ? "admin-auth" : ""}`}>{!adminPortal && <div className="auth-aside"><p className="eyebrow">{t('THE READER’S CIRCLE', 'قارئین کا حلقہ')}</p><h1>{t(<>A place for<br/>your next chapter.</>, <>آپ کے مطالعے کا<br/>ایک نیا باب۔</>)}</h1><p>{t('Keep your reading preferences and book orders together in your own reader space.', 'اپنی پسند اور کتابوں کے آرڈر ایک ذاتی اکاؤنٹ میں محفوظ رکھیں۔')}</p><div className="auth-ornament">م</div><LocalLink to="books" className="text-link">{t('Explore the bookshelf', 'کتابیں دیکھیں')}<Arrow/></LocalLink></div>}
    <div className="auth-card">{adminPortal && <p className="eyebrow">{t("AUTHORIZED ADMINISTRATORS ONLY", "صرف مجاز منتظمین کے لیے")}</p>}{recovery ? <><ShieldCheck size={32}/><h2>{t('Save your recovery codes', 'بازیابی کے کوڈ محفوظ کریں')}</h2><Notice>{t('Shown once. Keep these offline and private; each works once if your authenticator is unavailable.', 'یہ کوڈ صرف ایک بار دکھائے جاتے ہیں۔ انہیں محفوظ رکھیں؛ ہر کوڈ ایک بار استعمال ہو سکتا ہے۔')}</Notice><div className="recovery-codes" dir="ltr">{recovery.map(code => <code key={code}>{code}</code>)}</div><button className="button" onClick={() => { setRecovery(null); navigate(destination); }}>{t('I have saved my codes', 'میں نے کوڈ محفوظ کر لیے ہیں')}</button></> : <>
      <div className="auth-icon">{challenge ? <ShieldCheck size={25}/> : <KeyRound size={25}/>}</div><h2>{challenge ? t(challenge.setupRequired ? 'Set up your authenticator' : 'Two-factor verification', challenge.setupRequired ? 'تصدیقی ایپ ترتیب دیں' : 'دو مرحلوں کی تصدیق') : t(mode === 'register' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : adminPortal ? 'Administrator sign in' : 'Welcome back', mode === 'register' ? 'اپنا اکاؤنٹ بنائیں' : mode === 'forgot' ? 'پاس ورڈ تبدیل کریں' : adminPortal ? 'منتظم کا سائن اِن' : 'خوش آمدید')}</h2><p className="muted">{challenge ? t('Complete the second verification step for your account.', 'اپنے اکاؤنٹ کی دو مرحلوں کی تصدیق مکمل کریں۔') : t(adminPortal ? 'Manage publications and your library securely.' : 'Your literary world, a little closer.', adminPortal ? 'کتب خانے اور مطبوعات کا محفوظ انتظام کریں۔' : 'آپ کی ادبی دنیا، کچھ اور قریب۔')}</p>
      {next?.startsWith(`/${lang}/books/`) && !challenge && <Notice>{t('Sign in or create a reader account to continue. You will return to your selected book and choose checkout there.', 'جاری رکھنے کے لیے سائن اِن کریں یا اپنا اکاؤنٹ بنائیں۔ اس کے بعد آپ منتخب کتاب کے صفحے پر واپس آ کر خریداری مکمل کر سکتے ہیں۔')}</Notice>}
      {adminPortal && error.includes("Administrator access required") && <Link to={`/${lang}/sign-in`} className="text-link">{t("Go to reader login", "قارئین کے سائن اِن پر جائیں")}</Link>}<ErrorMessage error={lockSeconds>0?t(`Two-factor verification is locked. Try again in ${Math.floor(lockSeconds/60)}m ${lockSeconds%60}s. Sign in again after the countdown.`,`دو مرحلوں کی تصدیق بند ہے۔ ${Math.floor(lockSeconds/60)} منٹ ${lockSeconds%60} سیکنڈ بعد دوبارہ سائن اِن کریں۔`):error}/>{message && <Notice>{message}</Notice>}
      {challenge&&<Notice>{t('Use the current code from your authenticator app, not an email verification code. During setup, scan the QR code first and enable automatic time on your phone.','اپنی تصدیقی ایپ کا موجودہ کوڈ استعمال کریں، ای میل والا کوڈ نہیں۔ ترتیب دیتے وقت پہلے کیو آر کوڈ اسکین کریں اور فون کا وقت خودکار رکھیں۔')}</Notice>}
      {setup && <div className="authenticator-setup">{qr && <img src={qr} alt={t('Authenticator setup QR code', 'تصدیقی ایپ کا کیو آر کوڈ')} width="220" height="220"/>}<p>{t('Scan in your authenticator app, or enter this key manually:', 'تصدیقی ایپ میں اسکین کریں یا یہ کلید درج کریں:')}</p><code className="secret-key" dir="ltr">{setup.secret}</code></div>}
      <form onSubmit={submit} className="stack-form">{challenge ? <label>{t('Authenticator or recovery code', 'تصدیقی یا بازیابی کا کوڈ')}<input name="code" autoComplete="one-time-code" autoFocus required maxLength={40} dir="ltr"/></label> : <>
        {mode === 'register' && <label>{t('Your name', 'آپ کا نام')}<input name="name" required autoComplete="name" maxLength={120}/></label>}
        <label>{t('Email address', 'ای میل')}<input name="email" type="email" required autoComplete="email" maxLength={254}/></label>
        {mode !== 'forgot' && <label>{t('Password', 'پاس ورڈ')}<input name="password" type="password" required minLength={mode === 'register' ? 12 : 1} maxLength={128} autoComplete={mode === 'register' ? 'new-password' : 'current-password'}/>{mode === 'register' && <small>{t('Use at least 12 characters.', 'کم از کم ۱۲ حروف استعمال کریں۔')}</small>}</label>}
        {mode === 'register' && <><label>{t('Confirm password', 'پاس ورڈ دوبارہ درج کریں')}<input name="confirmPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label><label className="checkbox"><input name="acceptTerms" type="checkbox" required/>{t('I agree to the local testing terms and privacy notice below.', 'میں نیچے دی گئی مقامی جانچ کی شرائط اور رازداری کی اطلاع سے اتفاق کرتا ہوں۔')}</label><details className="terms-note"><summary>{t('Testing terms & privacy notice', 'جانچ کی شرائط اور رازداری')}</summary><p>{t('Development preview. Your name, email, preferences and consent are stored in the configured database. Verification and password recovery use the configured email service. Do not submit sensitive personal information. Final legal policies require approval before launch.', 'یہ ترقیاتی پیش منظر ہے۔ آپ کا نام، ای میل، پسند اور رضامندی مقررہ ڈیٹابیس میں محفوظ ہوتی ہے۔ تصدیق اور پاس ورڈ بازیابی کے لیے مقررہ ای میل سروس استعمال ہوتی ہے۔ حساس ذاتی معلومات درج نہ کریں۔ اجرا سے پہلے حتمی قانونی پالیسیوں کی منظوری ضروری ہے۔')}</p></details><label className="checkbox"><input name="marketing" type="checkbox"/>{t('Send me literary updates by email (optional).', 'مجھے ای میل پر ادبی خبریں بھیجیں (اختیاری)۔')}</label></>}
      </>}<button className="button full" disabled={busy || lockSeconds > 0}>{busy ? t('Please wait…', 'انتظار کریں…') : challenge ? t('Verify & continue', 'تصدیق کریں') : t(mode === 'register' ? 'Create account' : mode === 'forgot' ? 'Send reset code' : adminPortal ? 'Secure Sign In' : 'Sign in', mode === 'register' ? 'اکاؤنٹ بنائیں' : mode === 'forgot' ? 'پاس ورڈ بدلنے کا کوڈ بھیجیں' : adminPortal ? 'محفوظ سائن اِن' : 'سائن اِن')}<Arrow/></button></form>
      {challenge ? <button className="text-button auth-bottom" onClick={() => { setChallenge(null); setSetup(null); setQr(''); setError(''); }}>{t('Start sign-in again', 'دوبارہ سائن اِن کریں')}</button> : <div className="auth-bottom">{mode === 'login' ? <><LocalLink to={journeyLink('forgot-password',next)}>{t('Forgot password?', 'پاس ورڈ بھول گئے؟')}</LocalLink>{!adminPortal && <p>{t('New here? ', 'کیا آپ کا اکاؤنٹ نہیں ہے؟ ')}<LocalLink to={journeyLink('sign-up',next)}>{t('Create an account', 'اکاؤنٹ بنائیں')}</LocalLink></p>}</> : <LocalLink to={journeyLink('sign-in',next)}>{t('Already registered? Sign in', 'پہلے سے اکاؤنٹ موجود ہے؟ سائن اِن کریں')}</LocalLink>}</div>}
      {!challenge && !adminPortal && <details className="resend"><summary>{t('Need another verification email?', 'نئی تصدیقی ای میل چاہیے؟')}</summary><form onSubmit={resend} className="stack-form"><label>{t('Email address', 'ای میل')}<input name="email" type="email" required/></label><button className="button secondary" disabled={busy}>{t('Resend verification', 'تصدیقی پیغام دوبارہ بھیجیں')}</button></form></details>}
    </>}</div></section>;
}
export { EmailAction } from './email-action';
