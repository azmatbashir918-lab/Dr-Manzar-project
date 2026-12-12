import {useAuthor} from './author-context';
import {BrandMark} from './brand';
import {LibraryLight} from './public-design';
import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, BookOpen, Menu, X, UserRound, Headphones, LogOut,  Search } from 'lucide-react';
import { useApp } from './context';
import { api, safeMedia } from './api';
import {localizedError,siteTerminology} from './localization';

const Language = createContext('en');
const PublicEnglishBrand = createContext(false);
export const LanguageProvider = Language.Provider;
export const useLang = () => useContext(Language);
export const useText = () => { const lang = useLang(); return (en, ur) => lang === 'ur' ? ur : en; };
export const choose = (item, lang) => item?.translations?.[lang] || item?.translations?.en || item?.translations?.ur;
export function TranslationNote({item}){const lang=useLang(),t=useText();return item&&!item.translations?.[lang]?<small className="translation-note">{t('English translation is not available yet.','اردو ترجمہ ابھی دستیاب نہیں۔')}</small>:null;}
export function LocalLink({ to = '', ...props }) { const lang = useLang(),location=useLocation(); const portal=location.pathname.startsWith('/admin/'); const auth=/^(sign-in|forgot-password|reset-password)(\?|$)/.test(to); const target=portal&&auth?`/admin/${to.replace(/^sign-in/,'login')}${to.includes('?')?'&':'?'}lang=${lang}`:`/${lang}/${to}`.replace(/\/$/, ''); return <Link to={target} {...props} />; }
export function AccountMenu(){
  const t=useText(),lang=useLang(),location=useLocation(),navigate=useNavigate(),{user,authLoading,logout}=useApp();
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const root=useRef(null),trigger=useRef(null),focusFirst=useRef(false);
  const staff=['owner','editor'].includes(user?.role),owner=user?.role==='owner';
  const returnTo=(location.pathname===`/${lang}`?`/${lang}/`:location.pathname)+location.search;
  const authSuffix=/\/(sign-in|sign-up|forgot-password|verify-email|reset-password)$/.test(location.pathname)?'':`?next=${encodeURIComponent(returnTo)}`;
  useEffect(()=>{setOpen(false);setError('');},[location.pathname,location.search,lang,user?.id]);
  useEffect(()=>{
    if(!open)return;
    if(focusFirst.current){root.current?.querySelector('nav a')?.focus();focusFirst.current=false;}
    const outside=event=>{if(!root.current?.contains(event.target))setOpen(false);};
    document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  const link=(to,en,ur)=><LocalLink to={to}>{t(en,ur)}</LocalLink>;
  return <div className="account-disclosure" ref={root} onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setOpen(false);}} onKeyDown={event=>{if(event.key==='Escape'&&open){event.preventDefault();setOpen(false);trigger.current?.focus();}}}>
    <button type="button" ref={trigger} className="account-link account-trigger" aria-label={t('Open account menu','اکاؤنٹ مینو کھولیں')} aria-expanded={open} aria-controls="account-shortcuts" disabled={authLoading} onClick={()=>{setError('');setOpen(value=>!value);}} onKeyDown={event=>{if(event.key==='ArrowDown'){event.preventDefault();focusFirst.current=true;setOpen(true);if(open)root.current?.querySelector('nav a')?.focus();}}}><UserRound size={18}/><span>{user?t('Account','اکاؤنٹ'):t('Sign in','سائن اِن')}</span></button>
    <nav id="account-shortcuts" className="account-dropdown" hidden={!open} aria-label={t('Account shortcuts','اکاؤنٹ کے روابط')}>
      <div className="account-dropdown-heading"><strong>{user?.name||t('Your reader space','قارئین کی دنیا')}</strong><small>{user?(owner?t('Owner','مالک'):staff?t('Editor','مدیر'):t('Reader','قاری')):t('Read, listen and build your collection.','پڑھیں، سنیں اور اپنا مجموعہ بنائیں۔')}</small></div>
      {user?<>
        {link('account','Account overview','اکاؤنٹ کا خلاصہ')}{link('account?tab=profile','Profile & settings','تفصیلات اور ترتیبات')}{link('account?tab=security','Account security','اکاؤنٹ کی حفاظت')}{link('account?tab=library','My Library','میری لائبریری')}{link('account?tab=articles','My Articles','میرے مضامین')}{link('account?tab=orders','My orders','میرے آرڈر')}

        <ErrorMessage error={error}/><button type="button" className="account-signout" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await logout(`/${lang}`);setOpen(false);}catch(e){setError(t('Could not sign out. Please try again.','سائن آؤٹ نہیں ہو سکا۔ دوبارہ کوشش کریں۔'));}finally{setBusy(false);}}}><LogOut size={16}/>{busy?t('Signing out…','سائن آؤٹ ہو رہا ہے…'):t('Sign out','سائن آؤٹ')}</button>
      </>:<>{link('sign-in'+authSuffix,'Sign in','سائن اِن')}{link('sign-up'+authSuffix,'Create an account','اکاؤنٹ بنائیں')}{link('forgot-password'+authSuffix,'Forgot password?','پاس ورڈ بھول گئے؟')}</>}
    </nav>
  </div>;
}
export function Layout({lang,children}) {
  const author=useAuthor(lang),publicName=author.name;
  const location=useLocation(),navigate=useNavigate(),{user,online,logout}=useApp();
  const [menu,setMenu]=useState(false),[error,setError]=useState(''),[search,setSearch]=useState(''),[searchKind,setSearchKind]=useState('books');
  const searchDialog=useRef(null);
  const t=(en,ur)=>lang==='ur'?ur:en;
  const area=location.pathname.split('/')[2]||'home';
  useEffect(()=>{
    document.documentElement.lang=lang;document.documentElement.dir=lang==='ur'?'rtl':'ltr';
    localStorage.setItem('manzar-language',lang);setMenu(false);searchDialog.current?.close?.();window.scrollTo(0,0);
    const names={home:'Literary Library',books:'Books',articles:'Articles',blogs:'Blogs',videos:'Travelogues',about:'About the Author',contact:'Contact',account:'Reader Account',library:'My Library',admin:'Author Workspace',...siteTerminology.en};
    const urNames={home:'ادبی کتب خانہ',books:'کتابیں',articles:'مضامین',blogs:'برقی صحافت',videos:'متحرک تصاویر',about:'تعارفِ مصنف',contact:'رابطہ',account:'میرا اکاؤنٹ',library:'میری لائبریری',admin:'انتظامی پینل','sign-in':'سائن اِن','sign-up':'رجسٹریشن','forgot-password':'پاس ورڈ تبدیل کریں','verify-email':'ای میل کی تصدیق','reset-password':'پاس ورڈ تبدیل کریں',orders:'آرڈر',pages:'ادبی صفحات',...siteTerminology.ur};
    document.title=`${lang==='ur'?(urNames[area]||urNames.home):(names[area]||names.home)} | ${publicName}`;
    const reduced=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduced||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target);}},{threshold:.06});
    document.querySelectorAll('.literary-section,.author-introduction,.media-interlude,.newsletter,.catalogue-section').forEach(el=>{el.classList.add('scroll-reveal');observer.observe(el);});
    return()=>observer.disconnect();
  },[lang,location.pathname,area]);
  useEffect(()=>{
    document.title=document.title.split(' | ')[0]+' | '+publicName;
    const summary=author.item?.translations?.[lang]?.summary?.trim();
    document.querySelector('meta[name="description"]')?.setAttribute('content',summary?.slice(0,200)||(lang==='ur'?`${publicName} کی کتابیں اور ادبی تحریریں۔`:`Explore the books, articles and literary world of ${publicName}.`));
  },[publicName,lang,author.item?.translations?.[lang]?.summary]);
  useEffect(()=>{
    if(typeof window.matchMedia!=='function'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let frame=0;const move=()=>{if(!frame)frame=requestAnimationFrame(()=>{document.documentElement.style.setProperty('--scene-shift',`${Math.min(26,window.scrollY*.035)}px`);frame=0;});};
    window.addEventListener('scroll',move,{passive:true});return()=>{window.removeEventListener('scroll',move);cancelAnimationFrame(frame);};
  },[]);
  const switchLanguage=()=>{const target=lang==='en'?'ur':'en',params=new URLSearchParams(location.search),next=params.get('next');if(next?.startsWith(`/${lang}/`))params.set('next',next.replace(`/${lang}/`,`/${target}/`));navigate(location.pathname.replace(/^\/(en|ur)/,`/${target}`)+(params.size?'?'+params.toString():'')+location.hash);};
  const links=[['','Home','صفحہ اول'],['books','Books','کتابیں'],['articles','Articles','مضامین'],['blogs','Blogs','برقی صحافت'],...([['videos','Travelogues','متحرک تصاویر']]),['about','About','تعارفِ مصنف'],['contact','Contact','رابطہ']];
  return <Language.Provider value={lang}><PublicEnglishBrand.Provider value={lang==='en'}><div className={`site-shell area-${area} ${lang==='en'?'english-library':''} ${['books','articles','blogs','videos','pages'].includes(area)&&location.pathname.split('/').filter(Boolean).length>2?'public-detail':''}`}><a className="skip" href="#main">{t('Skip to content','مواد پر جائیں')}</a>
    <header className="site-header wrap"><LocalLink className="wordmark" aria-label={t('Home','صفحہ اول')}><BrandMark className="wordmark-feather" size={36} strokeWidth={1}/><span><strong>{publicName}</strong><small>{t('— LITERARY LIBRARY —','— ادبی کتب خانہ —')}</small></span></LocalLink>
      <button className="icon-button mobile-menu" aria-label={t('Toggle navigation','مینو کھولیں')} aria-expanded={menu} aria-controls="main-navigation" onClick={()=>setMenu(!menu)}>{menu?<X size={23}/>:<Menu size={23}/>}</button>
      <nav id="main-navigation" className={menu?'main-nav open':'main-nav'} aria-label={t('Main navigation','مرکزی مینو')}>{links.map(([path,en,ur])=><LocalLink key={path} to={path} className={(path?area===path:area==='home')?'active':''} aria-current={(path?area===path:area==='home')?'page':undefined}>{t(en,ur)}</LocalLink>)}</nav>
      <div className="header-actions"><button className="icon-button header-search" aria-label={t('Search the library','کتب خانہ تلاش کریں')} onClick={()=>searchDialog.current?.showModal?.()}><Search size={19}/></button><button className="language-switch" onClick={switchLanguage}>{lang==='en'?'اردو':'English'}</button><AccountMenu/>{['owner','editor'].includes(user?.role)&&<Link to={`/admin/dashboard?lang=${lang}`} className="small-link">{t('Back to Admin','انتظامی پینل میں واپس جائیں')}</Link>}</div>
    </header>
    {lang==='en'&&<LibraryLight/>}
    <main id="main" key={location.pathname} className="page-transition">{children}</main>
    <footer className="site-footer"><div className="wrap footer-inner"><div><BrandMark size={28} strokeWidth={1}/><LocalLink className="footer-brand">{publicName}</LocalLink><p>{t('A life observed. A world in words.','زندگی کا مشاہدہ، لفظوں کی دنیا۔')}</p><small>© {new Date().getFullYear()} {t('All rights reserved.','جملہ حقوق محفوظ ہیں۔')}</small></div><div className="footer-links"><LocalLink to="books">{t('The bookshelf','کتب خانہ')}</LocalLink><LocalLink to="about">{t('About the author','تعارفِ مصنف')}</LocalLink><LocalLink to="videos">{t('Travelogues & media','متحرک تصاویر')}</LocalLink><LocalLink to="contact">{t('Contact','رابطہ')}</LocalLink>{user&&<><LocalLink to="library">{t('My library','میری لائبریری')}</LocalLink><button className="text-button" onClick={async()=>{try{await logout(`/${lang}`);}catch(e){setError(e.message);}}}><LogOut size={15}/>{t('Sign out','سائن آؤٹ')}</button></>}</div><FooterContact/></div><div className="footer-bottom wrap"><span>{t('URDU & ENGLISH','اردو اور انگریزی')} · {t('A literary collection','ایک ادبی مجموعہ')}</span><span className="connection-indicator"><i className={online?'status-dot':'status-dot offline'}/>{online===null?t('Connecting…','رابطہ جاری ہے'):online?t('Library online','کتب خانہ دستیاب ہے'):t('Connection unavailable','رابطہ دستیاب نہیں')}</span></div><ErrorMessage error={error}/></footer>
    <dialog ref={searchDialog} className="search-dialog" aria-labelledby="search-dialog-title"><div className="search-dialog-top"><h2 id="search-dialog-title">{t('Search the library','کتب خانہ تلاش کریں')}</h2><button className="icon-button" aria-label={t('Close search','تلاش بند کریں')} onClick={()=>searchDialog.current?.close?.()}><X/></button></div><form onSubmit={e=>{e.preventDefault();searchDialog.current?.close?.();navigate(`/${lang}/${searchKind}?q=${encodeURIComponent(search.trim())}`);}}><label>{t('Collection','مجموعہ')}<select value={searchKind} onChange={e=>setSearchKind(e.target.value)}>{[['books','Books'],['articles','Articles'],['blogs','Blogs'],['videos','Travelogues']].map(([value,label])=><option key={value} value={value}>{t(label,{books:'کتابیں',articles:'مضامین',blogs:'برقی صحافت',videos:'متحرک تصاویر'}[value])}</option>)}</select></label><label>{t('Title or topic','عنوان یا موضوع')}<input required maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/></label><button className="button"><Search size={17}/>{t('Search','تلاش کریں')}</button></form></dialog>
  </div></PublicEnglishBrand.Provider></Language.Provider>;
}
function FooterContact(){
  const t=useText(),email=import.meta.env.VITE_PUBLIC_CONTACT_EMAIL,phone=import.meta.env.VITE_PUBLIC_CONTACT_PHONE;
  const socials=[['Facebook','فیس بک',import.meta.env.VITE_PUBLIC_FACEBOOK_URL],['Instagram','انسٹاگرام',import.meta.env.VITE_PUBLIC_INSTAGRAM_URL],['YouTube','یوٹیوب',import.meta.env.VITE_PUBLIC_YOUTUBE_URL]].filter(([, ,url])=>safeMedia(url));
  return <div className="footer-contact"><h2>{t('Letters to the library','کتب خانے کے نام خطوط')}</h2><p>{t('For enquiries, readings and literary conversations.','سوالات، ادبی نشستوں اور گفتگو کے لیے رابطہ کریں۔')}</p>{email&&<a href={`mailto:${email}`}>{email}</a>}{phone&&<a href={`tel:${phone.replace(/[^+0-9]/g,'')}`} dir="ltr">{phone}</a>}<LocalLink to="contact" className="text-link">{t('Write to us','ہمیں لکھیں')}</LocalLink>{socials.length>0&&<div className="footer-socials">{socials.map(([en,ur,url])=><a href={url} key={en} target="_blank" rel="noopener noreferrer">{t(en,ur)}</a>)}</div>}</div>;
}
export function ErrorMessage({ error }) { const lang=useLang(); return error ? <div className="notice error" role="alert">{localizedError(error,lang)}</div> : null; }
export function Notice({ children }) { return <div className="notice" role="status">{children}</div>; }
export function Empty({ title, children, heading:Heading='h3' }) { return <div className="empty"><BookOpen size={30} strokeWidth={1.2}/><Heading>{title}</Heading><p>{children}</p></div>; }
export function Loading() { const t = useText(); return <div className="loading" role="status"><span className="spinner"/>{t('Loading…', 'لوڈ ہو رہا ہے…')}</div>; }
export function Arrow({ size = 18 }) { return <ArrowUpRight size={size} className="arrow"/>; }
export function useApiData(path, refresh = 0) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  useEffect(() => { const controller = new AbortController(); setError(''); setData(null); if(!path){setLoading(false);return()=>controller.abort();} setLoading(true);
    api(path, { signal: controller.signal }).then(setData).catch(e => { if (e.name !== 'AbortError') setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, refresh]); return { data, error, loading };
}
export function Cover({ item, index = 0, placeholder = false }) {
  const publicName=useAuthor(useLang()).name;
  const lang = useLang(), t = useText(), publicBrand=useContext(PublicEnglishBrand), v = choose(item, lang), url = safeMedia(item?.coverUrl);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  return <div className={`book-cover cover-${index % 5}`}>
    {url && !broken ? <img src={url} alt={v?.title || ''} loading="lazy" decoding="async" onError={() => setBroken(true)}/> : <><div className="cover-rule"/><span className="cover-author">{publicName}</span><div className="cover-emblem">م</div><div className="cover-bottom"><strong>{v?.title || t(`Book ${index + 1}`, `کتاب ${index + 1}`)}</strong><small>{placeholder ? t('COVER PLACEHOLDER', 'سرورق کا نمونہ') : t('LITERARY WORKS', 'ادبی تخلیقات')}</small></div></>}
  </div>;
}
export function AudioPlayer({ url, language }) {
  const t = useText(), src = safeMedia(url); const [open, setOpen] = useState(false), [error, setError] = useState('');
  useEffect(() => { setOpen(false); setError(''); }, [src, language]);
  if (!src) return <span className="audio-unavailable"><Headphones size={17}/>{t('Narration not available yet', 'آڈیو ریکارڈنگ ابھی دستیاب نہیں۔')}</span>;
  return <div className="audio-block"><button className="button secondary" onClick={() => setOpen(!open)} aria-expanded={open}><Headphones size={18}/>{t('Listen to this page', 'آڈیو سنیں')}</button>{open && <div className="audio-controls"><audio key={src + language} src={src} controls preload="metadata" onError={() => setError(t('Recording could not be loaded.', 'آڈیو ریکارڈنگ لوڈ نہیں ہو سکی۔'))}/><label>{t('Speed', 'رفتار')}<select defaultValue="1" onChange={e => { const audio = e.currentTarget.closest('.audio-controls').querySelector('audio'); audio.playbackRate = Number(e.target.value); }}><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label></div>}<ErrorMessage error={error}/></div>;
}
