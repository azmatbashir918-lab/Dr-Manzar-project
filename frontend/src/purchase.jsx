import React, {useEffect,useState,useRef} from 'react';
import {useNavigate} from 'react-router-dom';
import {ShoppingBag} from 'lucide-react';
import {api} from './api';
import {languageLabel} from './localization';
import {useApp} from './context';
import {useText,useLang,useApiData,ErrorMessage} from './ui';

export function Purchase({ item, preview }) {
  const t = useText(), lang = useLang(), { user, authLoading } = useApp(), navigate = useNavigate();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const attempt=useRef(null),stripeStatus=useApiData('/payments/status');
  useEffect(()=>{attempt.current=null;},[item.id]);
  const article=item.kind==='articles',section=article?'articles':'books';
  async function checkout() {
    if (!user) return navigate(`/${lang}/sign-in?next=${encodeURIComponent(`/${lang}/${section}/${item.slug}`)}`);
    setBusy(true); setError('');
    try { attempt.current ||= crypto.randomUUID(); const result = await api('/payments/checkout', { method: 'POST', body: { [article?'articleId':'bookId']: item.id, attemptId:attempt.current } }); const url = new URL(result.checkoutUrl); if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') throw new Error('Unexpected checkout address'); window.location.assign(url.href); }
    catch (e) { if(e.status===401) navigate(`/${lang}/sign-in?next=${encodeURIComponent(`/${lang}/${section}/${item.slug}`)}`); else setError(e.message); setBusy(false); }
  }
  return <div className="purchase"><ErrorMessage error={error}/>{(article?item.paid:item.digitalAvailable) ? <><p className="price">{new Intl.NumberFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', { style: 'currency', currency: item.currency || 'usd' }).format((item.priceMinor || 0) / 100)}</p>{item.digitalLanguages?.length > 0 && <p className="muted">{t('PDF editions included: ', 'شامل PDF نسخے: ')}{item.digitalLanguages.map(l => languageLabel(l,lang)).join(' / ')}</p>}<button className="button" disabled={busy || preview || authLoading || (Boolean(user) && (stripeStatus.loading || !stripeStatus.data?.ready))} onClick={checkout}><ShoppingBag size={17}/>{busy ? t('Opening checkout…', 'ادائیگی کا صفحہ کھل رہا ہے…') : !user ? t('Sign in to buy', 'خریدنے کے لیے سائن اِن کریں') : t(article?'Buy article - test checkout':'Test checkout', article?'مضمون خریدیں — آزمائشی ادائیگی':'آزمائشی ادائیگی')}</button><small>{stripeStatus.data?.ready ? t(article?'One-time test purchase. Confirmed articles appear in My Articles.':'Test payments only. Confirmed purchases appear in My Library.', article?'ایک بار آزمائشی خریداری۔ تصدیق شدہ مضمون میرے مضامین میں نظر آئے گا۔':'صرف آزمائشی ادائیگی۔ تصدیق شدہ خریداری میری لائبریری میں نظر آئے گی۔') : t('Test checkout is being configured. Please try again shortly.', 'آزمائشی ادائیگی کی سہولت ابھی تیار نہیں ہے۔ کچھ دیر بعد دوبارہ کوشش کریں۔')}</small></> : <p className="muted">{t('Purchase availability will be announced here.', 'خریداری کی دستیابی کا اعلان یہاں ہوگا۔')}</p>}</div>;
}
