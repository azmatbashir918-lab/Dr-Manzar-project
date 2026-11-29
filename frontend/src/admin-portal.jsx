import {AuthorProfileEditor} from './author-editor';
import {BrandMark} from './brand';
import React,{useEffect,useState} from 'react';
import {Link,Navigate,Route,Routes,useLocation,useNavigate} from 'react-router-dom';
import {ShieldCheck,ExternalLink,LogOut} from 'lucide-react';
import {api} from './api';
import {useApp} from './context';
import {LanguageProvider,Loading,ErrorMessage,useText,useLang} from './ui';
import {AuthPage,EmailAction} from './auth';
import {Admin} from './admin';
import {SecuritySettings} from './security-settings';

export function preferredLanguage(){try{return localStorage.getItem('manzar-language')==='ur'?'ur':'en';}catch{return 'en';}}
export function AdminPortal(){
  const location=useLocation(),navigate=useNavigate(),lang=new URLSearchParams(location.search).get('lang')==='ur'?'ur':new URLSearchParams(location.search).get('lang')==='en'?'en':preferredLanguage();
  const t=(en,ur)=>lang==='ur'?ur:en;
  useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=lang==='ur'?'rtl':'ltr';document.title=t("Admin Control Center | Manzar's Library","انتظامی مرکز | منظر کا کتب خانہ");},[lang]);
  const switchLanguage=()=>{const params=new URLSearchParams(location.search);params.set('lang',lang==='en'?'ur':'en');navigate(location.pathname+'?'+params);};
  return <LanguageProvider value={lang}><div className="site-shell admin-portal"><a className="skip" href="#main">{t('Skip to content','مواد پر جائیں')}</a>
    <header className="portal-masthead"><Link to={`/admin/login?lang=${lang}`} className="portal-brand"><BrandMark size={36} strokeWidth={1}/><span>Manzar’s Library<small>{t('ADMIN CONTROL CENTER','انتظامی مرکز')}</small></span></Link><button className="language-switch" onClick={switchLanguage}>{lang==='en'?'اردو':'English'}</button></header>
    <main id="main"><Routes>
      <Route path="login" element={<AdminLogin/>}/>
      <Route path="forgot-password" element={<AuthPage key="admin-forgot" mode="forgot" adminPortal/>}/>
      <Route path="reset-password" element={<EmailAction key="admin-reset" mode="reset"/>}/>
      <Route path="dashboard" element={<AdminGuard><AdminFrame><Admin/></AdminFrame></AdminGuard>}/>
      <Route path="author-profile" element={<AdminGuard><AdminFrame><AuthorProfileEditor/></AdminFrame></AdminGuard>}/>
      <Route path="settings" element={<AdminGuard><AdminFrame><section className="portal-settings"><SecuritySettings/></section></AdminFrame></AdminGuard>}/>
      <Route path="profile" element={<AdminGuard><AdminFrame><AdminProfile/></AdminFrame></AdminGuard>}/>
      <Route path="*" element={<Navigate to={`/admin/dashboard?lang=${lang}`} replace/>}/>
    </Routes></main><footer className="portal-footer"><ShieldCheck size={16}/>{t('Private administration · One secure library account','محفوظ انتظام · کتب خانے کا ایک ہی اکاؤنٹ')}</footer>
  </div></LanguageProvider>;
}
function AdminLogin(){
  const {authLoading}=useApp();
  if(authLoading)return <Loading/>;
  return <><h1 className="portal-login-heading">Manzar’s Library <span>— <PortalTitle/></span></h1><AuthPage mode="login" adminPortal/></>;
}
function PortalTitle(){return useText()('Admin Control Center','انتظامی مرکز');}

function AdminGuard({children}){
  const {user,authLoading,acceptSession}=useApp(),location=useLocation(),lang=useLang(),t=useText();
  const [state,setState]=useState({path:'',status:'loading',error:''});
  useEffect(()=>{
    if(authLoading||!user)return;
    let disposed=false,controller;
    async function check(event){
      controller?.abort();controller=new AbortController();setState(previous=>previous.path===location.pathname&&previous.status==='ready'&&!event?.persisted?previous:{path:location.pathname,status:'loading',error:''});
      try{const data=await api('/admin/session',{signal:controller.signal});if(!disposed){acceptSession(data);setState({path:location.pathname,status:'ready',error:''});}}
      catch(e){if(!disposed&&e.name!=='AbortError')setState({path:location.pathname,status:e.status===401?'expired':e.status===403?'denied':'error',error:e.message});}
    }
    const visible=()=>{if(document.visibilityState==='visible')check();};
    check();window.addEventListener('focus',check);window.addEventListener('pageshow',check);document.addEventListener('visibilitychange',visible);
    const timer=setInterval(visible,60000);
    return()=>{disposed=true;controller?.abort();clearInterval(timer);window.removeEventListener('focus',check);window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',visible);};
  },[authLoading,user?.id,location.pathname]);
  if(authLoading)return <Loading/>;
  if(!user||state.status==='expired')return <Navigate to={`/admin/login?lang=${lang}`} replace/>;
  if(!user.verified||!['owner','editor'].includes(user.role)||state.status==='denied')return <section className="portal-access"><h1>{t('Administrator access required','منتظم کی اجازت درکار ہے')}</h1><p>{t('This account does not have access to the management portal.','اس اکاؤنٹ کو انتظامی پینل تک رسائی کی اجازت نہیں ہے۔')}</p><Link className="button" to={`/${lang}/account`}>{t('Go to reader account','اپنے اکاؤنٹ پر جائیں')}</Link><Link className="text-link" to={`/admin/login?lang=${lang}`}>{t('Use an administrator account','منتظم کے اکاؤنٹ سے سائن اِن کریں')}</Link></section>;
  if(state.path!==location.pathname||state.status==='loading')return <Loading/>;
  if(state.status==='error')return <section className="portal-access"><ErrorMessage error={state.error}/><p>{t('Refresh to retry the secure session check.','محفوظ سیشن دوبارہ جانچنے کے لیے صفحہ تازہ کریں۔')}</p></section>;
  return children;
}
function AdminFrame({children}){
  const {user,logout}=useApp(),t=useText(),lang=useLang(),navigate=useNavigate();
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  return <><div className="portal-toolbar"><span className="admin-mode"><ShieldCheck size={17}/>{t('Admin Mode','انتظامی حالت')}</span><nav aria-label={t('Administrator navigation','منتظم کے روابط')}>
    <Link to={`/admin/dashboard?lang=${lang}`}>{t('Dashboard','انتظامی صفحہ')}</Link><Link to={`/admin/author-profile?lang=${lang}`}>{t('Author Profile','\u0645\u0635\u0646\u0641 \u06a9\u0627 \u062a\u0639\u0627\u0631\u0641')}</Link><Link to={`/admin/profile?lang=${lang}`}>{t('Administrator profile','منتظم کی تفصیلات')}</Link><Link to={`/admin/settings?lang=${lang}`}>{t('Settings','ترتیبات')}</Link><Link to={`/${lang}`}><ExternalLink size={15}/>{t('View Website','ویب سائٹ دیکھیں')}</Link><button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await logout(`/admin/login?lang=${lang}`);}catch(e){setError(e.message);}finally{setBusy(false);}}}><LogOut size={15}/>{t('Logout','سائن آؤٹ')}</button>
  </nav><span className="portal-user"><bdi>{user.name}</bdi></span></div><ErrorMessage error={error}/>{children}</>;
}
function AdminProfile(){
  const {user}=useApp(),t=useText(),lang=useLang();
  return <section className="portal-settings"><div className="form-card"><h1>{t('Administrator profile','منتظم کی تفصیلات')}</h1><dl><dt>{t('Name','نام')}</dt><dd>{user.name}</dd><dt>{t('Verified email','تصدیق شدہ ای میل')}</dt><dd><bdi>{user.email}</bdi></dd><dt>{t('Permissions','اختیارات')}</dt><dd>{user.role==='owner'?t('Owner','مالک'):t('Editor','مدیر')}</dd></dl><Link to={`/${lang}/account?tab=profile`} className="button secondary">{t('Edit account profile','اکاؤنٹ کی تفصیلات تبدیل کریں')}</Link></div></section>;
}
