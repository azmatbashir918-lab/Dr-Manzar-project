import React, {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {BookOpen, ShoppingBag, Library, UserRound, LayoutDashboard, RefreshCw, ShieldCheck} from 'lucide-react';
import {languageLabel} from './localization';
import {MyArticles} from './my-articles';
import {LibraryPanel} from './library';
import {Purchase} from './purchase';
import {useText,useLang,useApiData,LocalLink,choose,TranslationNote,Cover,AudioPlayer,ErrorMessage,Loading,Empty,Notice} from './ui';

const tabs=[['overview','Overview','خلاصہ',LayoutDashboard],['books','Manzar Book Library','منظر کی کتابیں',BookOpen],['library','My Library','میری لائبریری',Library],['articles','My Articles','میرے مضامین',BookOpen],['orders','My orders','میرے آرڈر',ShoppingBag],['profile','Profile & settings','تفصیلات اور ترتیبات',UserRound],['security','Security','حفاظت',ShieldCheck]];
const statuses={pending:['Awaiting payment confirmation','ادائیگی کی تصدیق باقی ہے'],paid:['Paid','ادا شدہ'],failed:['Payment incomplete','ادائیگی نامکمل'],refunded:['Refunded','رقم واپس ہو گئی'],partially_refunded:['Partially refunded','جزوی رقم واپس ہو گئی']};
export function OrderStatus({status}){const t=useText();return <span className={`order-status status-${status}`}>{t(...(statuses[status]||['Unknown status','نامعلوم حالت']))}</span>;}

export function ReaderAccount({user,profile,security}){
  const t=useText(),lang=useLang(),[params,setParams]=useSearchParams(),[refresh,setRefresh]=useState(0);
  const selected=params.get('tab'),tab=tabs.some(([key])=>key===selected)?selected:'overview';
  const owned=useApiData('/library?limit=100',refresh);
  const setTab=key=>{const next=new URLSearchParams(params);next.set('tab',key);setParams(next);};
  return <section className="wrap page-section reader-dashboard">
    <div className="reader-heading"><div><p className="eyebrow">{t('YOUR READER SPACE','قارئین کی دنیا')}</p><h1>{t('Welcome, ','خوش آمدید، ')}<bdi>{user.name}</bdi></h1><p>{t('Discover your next book, manage purchases, and keep your personal library together.','اپنی اگلی کتاب تلاش کریں، خریداری دیکھیں اور ذاتی لائبریری تک رسائی حاصل کریں۔')}</p></div><button className="button secondary small" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16}/>{t('Refresh account','تفصیلات دوبارہ لوڈ کریں')}</button></div>
    <nav className="reader-nav" aria-label={t('Reader account navigation','اکاؤنٹ کے مختلف حصے')}>{tabs.map(([key,en,ur,Icon])=><LocalLink key={key} to={`account?tab=${key}`} className={tab===key?'active':''} aria-current={tab===key?'page':undefined}><Icon size={18}/>{t(en,ur)}</LocalLink>)}</nav>
    {tab==='overview'&&<><div className="reader-welcome"><h2>{t('Your next chapter starts here','آپ کا اگلا باب یہاں سے شروع ہوتا ہے')}</h2><p>{t('Browse books and listen to samples before you buy. Confirmed purchases unlock private PDF downloads in My Library.','خریدنے سے پہلے کتابیں دیکھیں اور صوتی نمونے سنیں۔ تصدیق شدہ خریداری کے بعد میری لائبریری سے نجی PDF ڈاؤن لوڈ کریں۔')}</p><div className="button-row"><button className="button" onClick={()=>setTab('books')}>{t('Browse & buy books','کتابیں دیکھیں اور خریدیں')}</button><button className="button secondary" onClick={()=>setTab('library')}>{t('Open My Library','میری لائبریری کھولیں')}</button><button className="text-button" onClick={()=>setTab('orders')}>{t('Track my orders','میرے آرڈر دیکھیں')}</button></div></div><FeaturedBooks owned={owned} refresh={refresh}/><LibraryPanel key={refresh}/></>}
    {tab==='books'&&<AccountBookshop owned={owned} refresh={refresh}/>}
    {tab==='library'&&<><LibraryPanel key={refresh}/><LocalLink to="account?tab=books" className="button secondary">{t('Find your next book','اگلی کتاب تلاش کریں')}</LocalLink></>}
    {tab==='security'&&security}
    {tab==='articles'&&<MyArticles key={refresh}/>}
    {tab==='orders'&&<AccountOrders key={refresh}/>}
    {tab==='profile'&&<div className="reader-settings">{profile}<aside className="form-card"><h2>{t('Account access','اکاؤنٹ تک رسائی')}</h2><p>{user.email}</p><p>{t('Your email is verified. Use password recovery to securely change your password.','آپ کی ای میل کی تصدیق ہو چکی ہے۔ پاس ورڈ محفوظ طریقے سے تبدیل کرنے کے لیے نیچے دیا گیا بٹن استعمال کریں۔')}</p><LocalLink to={`forgot-password?next=${encodeURIComponent(`/${lang}/account?tab=profile`)}`} className="button secondary">{t('Reset password','پاس ورڈ تبدیل کریں')}</LocalLink><LocalLink to="contact" className="text-link">{t('Contact support','مدد کے لیے رابطہ کریں')}</LocalLink><LocalLink to="account?tab=security" className="text-link">{t('Manage two-factor verification','دو مرحلوں کی تصدیق کی ترتیب بدلیں')}</LocalLink></aside></div>}
  </section>;
}

export function AccountBookCards({items,owned}){
  const t=useText(),lang=useLang();
  const ids=new Set((owned.data?.items||[]).map(item=>item.bookId));
  return <div className="reader-book-grid">{items.map((item,index)=>{const text=choose(item,lang),actualLang=item.translations?.[lang]?lang:item.translations?.en?'en':'ur';return <article className="reader-book-card" key={item.id}>
    <LocalLink to={`books/${item.slug}`}><Cover item={item} index={index}/><h3 lang={actualLang} dir={actualLang==='ur'?'rtl':'ltr'}>{text?.title}</h3></LocalLink>
    {item.featured&&<span className="book-label">{t('Featured','نمایاں')}</span>}
    <TranslationNote item={item}/><p lang={actualLang} dir={actualLang==='ur'?'rtl':'ltr'}>{text?.summary}</p><small>{t('PDF editions: ','PDF نسخے: ')}{item.digitalLanguages?.map(l=>languageLabel(l,lang)).join(' / ')||t('Not available yet','ابھی دستیاب نہیں')}</small>
    <AudioPlayer url={text?.audioUrl} language={actualLang}/>
    <LocalLink to={`books/${item.slug}#excerpt`} className="text-link">{t('Read excerpt & details','اقتباس اور تفصیلات پڑھیں')}</LocalLink>
    {ids.has(item.id)?<LocalLink to="account?tab=library" className="button secondary">{t('Owned — open My Library','خریدی گئی کتاب — میری لائبریری کھولیں')}</LocalLink>:owned.error?<><ErrorMessage error={owned.error}/><p>{t('Refresh account to check your library before buying.','خریداری سے پہلے یہ جانچنے کے لیے تفصیلات دوبارہ لوڈ کریں کہ کتاب آپ کی لائبریری میں پہلے سے موجود تو نہیں۔')}</p></>:owned.loading?<Loading/>:<Purchase item={item}/>}
  </article>;})}</div>;
}

function FeaturedBooks({owned,refresh}){
  const t=useText(),books=useApiData('/content/books?featured=true&limit=6',refresh);
  return <section className="reader-section"><div className="section-heading"><h2>{t('Featured books','نمایاں کتابیں')}</h2><LocalLink to="account?tab=books" className="text-link">{t('All books','تمام کتابیں')}</LocalLink></div><ErrorMessage error={books.error}/>{books.loading?<Loading/>:books.data?.items?.length?<AccountBookCards items={books.data.items} owned={owned}/>:!books.error&&<Empty title={t('Featured books are coming soon','نمایاں کتابیں جلد آ رہی ہیں')}>{t('Explore the Manzar Book Library for all published books.','تمام شائع شدہ کتابوں کے لیے منظر کی کتابیں دیکھیں۔')}</Empty>}</section>;
}

function AccountBookshop({owned,refresh}){
  const t=useText(),[query,setQuery]=useState(''),[search,setSearch]=useState(''),[offset,setOffset]=useState(0);
  const books=useApiData(`/content/books?limit=12&offset=${offset}&q=${encodeURIComponent(search)}`,refresh);
  return <><FeaturedBooks owned={owned} refresh={refresh}/><section className="reader-section"><div className="page-heading"><div><h2>{t('Manzar Book Library','منظر کی کتابیں')}</h2><p>{t('Browse published books and buy securely from your account.','شائع شدہ کتابیں دیکھیں اور اپنے اکاؤنٹ سے محفوظ خریداری کریں۔')}</p></div><form className="search-form" onSubmit={e=>{e.preventDefault();setOffset(0);setSearch(query);}}><label className="sr-only" htmlFor="reader-search">{t('Search books','کتابیں تلاش کریں')}</label><input id="reader-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Search title or topic','عنوان یا موضوع تلاش کریں')}/><button>{t('Search','تلاش کریں')}</button></form></div><ErrorMessage error={books.error}/>{books.loading?<Loading/>:books.data?.items?.length?<AccountBookCards items={books.data.items} owned={owned}/>:!books.error&&<Empty title={t('No books found','کوئی کتاب نہیں ملی')}>{t('Try a different search. Published books will appear here as they are added.','دوسرا عنوان تلاش کریں۔ نئی شائع شدہ کتابیں یہاں نظر آئیں گی۔')}</Empty>}<PageControls offset={offset} size={12} count={books.data?.items?.length||0} loading={books.loading} change={setOffset}/><Notice>{t('Stripe test mode: no live payments. A book appears in My Library only after payment confirmation.','اسٹرائپ آزمائشی حالت میں ہے۔ حقیقی ادائیگی نہیں ہو گی۔ ادائیگی کی تصدیق کے بعد کتاب میری لائبریری میں نظر آئے گی۔')}</Notice></section></>;
}

export function PageControls({offset,size,count,loading,change}){
  const t=useText();return <div className="reader-pagination"><button className="button secondary small" disabled={loading||offset===0} onClick={()=>change(Math.max(0,offset-size))}>{t('Previous','پچھلا')}</button><span>{t('Page ','صفحہ ')}{Math.floor(offset/size)+1}</span><button className="button secondary small" disabled={loading||count<size} onClick={()=>change(offset+size)}>{t('Next','اگلا')}</button></div>;
}

function AccountOrders(){
  const t=useText(),lang=useLang(),[offset,setOffset]=useState(0),[refresh,setRefresh]=useState(0),orders=useApiData(`/orders?limit=20&offset=${offset}`,refresh);
  return <section className="reader-section"><div className="section-heading"><h2>{t('My orders','میرے آرڈر')}</h2><button className="text-button" disabled={orders.loading} onClick={()=>setRefresh(n=>n+1)}>{t('Refresh orders','آرڈرز دوبارہ لوڈ کریں')}</button></div><ErrorMessage error={orders.error}/>{orders.loading?<Loading/>:orders.data?.items?.length?<div className="reader-orders">{orders.data.items.map(order=><LocalLink className="reader-order" key={order.id} to={`orders/${order.id}`}><div><strong>{t('Order ','آرڈر ')}{order.id.slice(0,8)}</strong><small>{new Date(order.created_at).toLocaleDateString(lang==='ur'?'ur-PK':'en-GB')}</small><OrderStatus status={order.status}/></div><strong>{new Intl.NumberFormat(lang==='ur'?'ur-PK':'en-GB',{style:'currency',currency:order.currency}).format(order.amount/100)}</strong><span className="text-link">{t('View order','آرڈر دیکھیں')}</span></LocalLink>)}</div>:!orders.error&&<Empty title={t('No orders yet','ابھی کوئی آرڈر نہیں')}><LocalLink to="account?tab=books" className="text-link">{t('Explore books','کتابیں دیکھیں')}</LocalLink></Empty>}<PageControls offset={offset} size={20} count={orders.data?.items?.length||0} loading={orders.loading} change={setOffset}/><p className="muted">{t('Pending means confirmation is still awaited. Incomplete or fully refunded payments do not unlock downloads.','زیرِ انتظار آرڈر کی تصدیق باقی ہے۔ نامکمل یا مکمل واپس کی گئی ادائیگی سے ڈاؤن لوڈ دستیاب نہیں ہوتے۔')}</p><LocalLink to="contact" className="text-link">{t('Need help with an order?','آرڈر کے بارے میں مدد چاہیے؟')}</LocalLink></section>;
}
