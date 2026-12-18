import React, { useEffect, useState } from 'react';
import { Navigate, useParams, useLocation } from 'react-router-dom';
import { Play } from 'lucide-react';
import { api, safeMedia } from './api';
import {localizedLabel} from './localization';
import { useApp } from './context';
import {LiteraryReader,LockedArticle} from './literary-reader';
import { Purchase } from './purchase';
import { ReadingMeta, Ornament } from './editorial';
import { ReaderAccount, OrderStatus } from './reader-account';
import {SecuritySettings} from './security-settings';
import { useLang, useText, LocalLink, choose, Cover, AudioPlayer, useApiData, ErrorMessage, Notice, Empty, Loading, Arrow } from './ui';

export {Home,Catalogue,About,Contact} from './editorial';

export function ContentBody({ item, preview = false }) {
  const lang = useLang(), t = useText(), v = choose(item, lang);
  if (!v) return <Empty title={t('Content unavailable', 'مواد دستیاب نہیں')}/>;
  const actualLang = item.translations?.[lang] ? lang : item.translations?.en ? 'en' : 'ur';
  if(!preview && lang==='ur' && actualLang==='ur' && item.kind==='articles'){
    if(item.locked)return <LockedArticle item={item} v={v}/>;
    if(item.paid&&!['membership','purchase'].includes(item.accessSource))return <Notice>مضمون دستیاب نہیں۔</Notice>;
    return <LiteraryReader key={item.id} item={item} v={v} account={Boolean(item.purchased)}/>;
  }
  const videoUrl = safeMedia(item.videoUrl);
  return <>{item.accessSource==='membership'&&<Notice>{t('Included with your membership.','آپ کی رکنیت میں شامل ہے۔')}</Notice>}{actualLang !== lang && <Notice>{t('This translation is not available yet. Showing the original version.', 'اس زبان میں ترجمہ ابھی دستیاب نہیں۔ اصل تحریر دکھائی جا رہی ہے۔')}</Notice>}<div className={item.kind === 'books' ? 'book-detail' : 'reading-header'}>{item.kind === 'books' && <Cover item={item}/>}<div><p className="eyebrow">{localizedLabel(item.category,lang) || t('LITERARY WORK', 'ادبی تخلیق')}{preview && t(' · PREVIEW',' · پیش منظر')}</p><ReadingMeta item={item}/><h1 lang={actualLang} dir={actualLang === 'ur' ? 'rtl' : 'ltr'}>{v.title}</h1><Ornament/><p className="lead" lang={actualLang} dir={actualLang === 'ur' ? 'rtl' : 'ltr'}>{v.summary}</p>{item.locked?<p className="muted">{t('Narration unlocks after purchase.','خریداری کے بعد آڈیو سنی جا سکے گی۔')}</p>:<AudioPlayer url={preview&&item.kind==='articles'&&item.paid&&v.audioUrl?`/api/v1/articles/${item.id}/narration/${actualLang}?preview=1`:v.audioUrl} language={actualLang}/>}{(item.kind === 'books'||(item.kind==='articles'&&item.locked)) && <Purchase item={item} preview={preview}/>}</div></div>{item.kind==='articles'&&item.locked&&<Notice>{t('Paid article. Purchase once to unlock the full text and narration in My Articles.','یہ بامعاوضہ مضمون ہے۔ ایک بار خریداری کے بعد مکمل تحریر پڑھیں اور آڈیو سنیں۔')}</Notice>}<div id="excerpt" className="reading-body" lang={actualLang} dir={actualLang === 'ur' ? 'rtl' : 'ltr'}>{v.body ? v.body.split(/\n\n+/).map((p, i) => <p key={i}>{p}</p>) : <p className="muted">{t(item.locked?'The full article unlocks after purchase.':'Full reading text has not been added yet.', item.locked?'خریداری کے بعد مکمل مضمون دستیاب ہوگا۔':'مکمل تحریر ابھی شامل نہیں کی گئی۔')}</p>}</div>{item.kind === 'videos' && (videoUrl ? <a className="button secondary" href={videoUrl} target="_blank" rel="noreferrer"><Play size={18}/>{t('Watch the video', 'ویڈیو دیکھیں')}</a> : <Notice>{t('Video link has not been added.', 'ویڈیو کا لنک شامل نہیں کیا گیا۔')}</Notice>)}</>;
}
export function ContentPage({kind}){
  const {user}=useApp();
  return <ContentRequest key={user?.id||'guest'} kind={kind}/>;
}
function ContentRequest({kind}){
  const {slug}=useParams(),t=useText(),{user}=useApp();
  const content=useApiData(`/content/${kind}/${encodeURIComponent(slug)}`),item=content.data?.item;
  const access=useApiData(item?.locked&&user?`/articles/${item.id}/access`:null);
  const canRead=access.data?.canRead??access.data?.owned;
  const full=useApiData(canRead?`/articles/${item.id}/read`:null);
  const checking=Boolean(item?.locked&&user&&(access.loading||(canRead&&full.loading)));
  return <article className={`wrap page-section content-document content-${kind}`}><LocalLink to={kind==='pages'?'':kind} className="back-link">← {t('Back','واپس')}</LocalLink><ErrorMessage error={content.error||access.error||full.error}/>{content.loading||checking?<Loading/>:item&&(!canRead||full.data?.item)&&<ContentBody item={full.data?.item||item}/>}</article>;
}
export function PurchasedArticlePage(){
  const {user}=useApp();
  return <PurchasedRequest key={user?.id||'guest'}/>;
}
function PurchasedRequest(){
  const {id}=useParams(),t=useText(),lang=useLang(),{user,authLoading}=useApp();
  const content=useApiData(user?`/articles/${id}/read`:null);
  if(authLoading)return <Loading/>;
  if(!user)return <section className="wrap page-section narrow"><h1>{t('Your purchased article','آپ کا خریدا ہوا مضمون')}</h1><LocalLink className="button" to={`sign-in?next=${encodeURIComponent(`/${lang}/articles/purchased/${id}`)}`}>{t('Sign in','سائن اِن')}</LocalLink></section>;
  return <article className="wrap page-section content-document"><LocalLink to="account?tab=articles" className="back-link">{t('My Articles','میرے مضامین')}</LocalLink><ErrorMessage error={content.error}/>{content.loading?<Loading/>:content.data?.item&&<ContentBody item={content.data.item}/>}</article>;
}
export function Account() {
  const t = useText(), lang = useLang(), location = useLocation(), { user, setUser, authLoading } = useApp();
  if (authLoading) return <Loading/>;
  if (!user) return <Navigate to={`/${lang}/sign-in?next=${encodeURIComponent(location.pathname+location.search)}`} replace/>;
  return <AccountContent key={user.id} user={user} setUser={setUser}/>;
}
function AccountContent({ user, setUser }) {
  const t = useText(), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  return <ReaderAccount user={user} security={<SecuritySettings/>} profile={<form className="form-card" onSubmit={async e => { e.preventDefault(); const values = new FormData(e.currentTarget); setBusy(true); setError(''); try { const result = await api('/users/me', { method: 'PATCH', body: { name: values.get('name'), language: values.get('language'), marketingConsent: values.get('marketing') === 'on', profile: { country: values.get('country'), city: values.get('city'), phone: values.get('phone'), interests: values.get('interests').split(',').map(s => s.trim()).filter(Boolean) } } }); setUser(result.user); setMessage(t('Profile saved.', 'تفصیلات محفوظ ہو گئیں۔')); } catch (e) { setError(e.message); } finally { setBusy(false); } }}><h2>{t('My profile', 'میری تفصیلات')}</h2><ErrorMessage error={error}/>{message && <Notice>{message}</Notice>}<label>{t('Name', 'نام')}<input name="name" defaultValue={user.name} required maxLength={120}/></label><label>{t('Email (verified)', 'ای میل (تصدیق شدہ)')}<input value={user.email} disabled/></label><label>{t('Preferred language', 'پسندیدہ زبان')}<select name="language" defaultValue={user.language}><option value="en">{t('English','انگریزی')}</option><option value="ur">اردو</option></select></label><div className="two-fields"><label>{t('Country (optional)', 'ملک (اختیاری)')}<input name="country" defaultValue={user.profile?.country} maxLength={80}/></label><label>{t('City (optional)', 'شہر (اختیاری)')}<input name="city" defaultValue={user.profile?.city} maxLength={100}/></label></div><label>{t('Phone (optional)', 'فون (اختیاری)')}<input name="phone" defaultValue={user.profile?.phone} maxLength={30}/></label><label>{t('Interests (comma separated)', 'دلچسپیاں (کوما سے الگ کریں)')}<input name="interests" defaultValue={user.profile?.interests?.join(', ')}/></label><label className="checkbox"><input type="checkbox" name="marketing" defaultChecked={user.marketingConsent}/>{t('I would like literary updates by email.', 'میں ای میل پر ادبی خبریں حاصل کرنا چاہتا ہوں۔')}</label><button className="button" disabled={busy}>{t('Save profile', 'محفوظ کریں')}</button></form>}/>;
}
export function OrderPage() {
  const { id } = useParams(), t = useText(), lang = useLang(), {user,authLoading}=useApp(), [refresh, setRefresh] = useState(0);
  const { data, error, loading } = useApiData(user?'/orders/' + id:null, refresh);
  useEffect(() => {
    if (data?.order?.status !== 'pending') return;
    const timer = setTimeout(() => setRefresh(n => n + 1), 5000);
    return () => clearTimeout(timer);
  }, [data]);
  const paid = ['paid', 'partially_refunded'].includes(data?.order?.status);
  if(authLoading)return <Loading/>;
  if(!user)return <section className="wrap page-section narrow"><h1>{t('Order details','آرڈر کی تفصیلات')}</h1><p>{t('Sign in to view your order securely.','اپنا آرڈر دیکھنے کے لیے سائن اِن کریں۔')}</p><LocalLink className="button" to={`sign-in?next=${encodeURIComponent(`/${lang}/orders/${id}`)}`}>{t('Sign in','سائن اِن')}</LocalLink></section>;
  return <section className="wrap page-section narrow"><LocalLink to="account?tab=orders" className="back-link">{t('My orders','میرے آرڈر')}</LocalLink><h1>{t('Order details','آرڈر کی تفصیلات')}</h1><ErrorMessage error={error}/>{loading ? <Loading/> : data?.order && <div className="form-card"><OrderStatus status={data.order.status}/><h2>{(data.order.amount / 100).toFixed(2)} {data.order.currency.toUpperCase()}</h2><p className="break">{data.order.id}</p><Notice>{paid ? t(data.order.article_id?'Payment confirmed. Your article is available in My Articles.':'Payment confirmed. Your purchased editions are available in My Library.',data.order.article_id?'ادائیگی کی تصدیق ہو گئی۔ آپ کا مضمون میرے مضامین میں دستیاب ہے۔':'ادائیگی کی تصدیق ہو گئی۔ خریدی ہوئی کتابیں میری لائبریری میں دستیاب ہیں۔') : t('Downloads require confirmed payment. Pending orders refresh automatically.','ڈاؤن لوڈ کے لیے ادائیگی کی تصدیق ضروری ہے۔ زیر انتظار آرڈر خودکار تازہ ہوتے ہیں۔')}</Notice><div className="button-row">{paid && <LocalLink to={data.order.article_id?`articles/purchased/${data.order.article_id}`:"account?tab=library"} className="button">{t(data.order.article_id?'Read & listen':'Open My Library',data.order.article_id?'پڑھیں اور سنیں':'میری لائبریری کھولیں')}<Arrow/></LocalLink>}<button className="button secondary" onClick={() => setRefresh(n => n + 1)}>{t('Refresh status','ادائیگی کی حالت دوبارہ دیکھیں')}</button><LocalLink to="account?tab=books" className="text-link">{t('Browse more books','مزید کتابیں دیکھیں')}</LocalLink><LocalLink to="contact" className="text-link">{t('Contact support','مدد کے لیے رابطہ کریں')}</LocalLink></div></div>}</section>;
}
export function NotFound() { const t = useText(); return <section className="wrap page-section narrow"><h1>{t('Page not found', 'صفحہ نہیں ملا')}</h1><LocalLink className="button">{t('Return home', 'صفحۂ اول')}</LocalLink></section>; }
