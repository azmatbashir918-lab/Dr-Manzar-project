import React, { useEffect, useRef, useState } from 'react';
import { Plus, BookOpen, FileText, Video, Layers, Users, MessageSquare, ShoppingBag, Upload, Eye, Save, History, X, CheckCircle2, LayoutDashboard, Search, PencilLine } from 'lucide-react';
import { api, safeMedia } from './api';
import {localizedLabel,languageLabel} from './localization';
import { useApp } from './context';
import { useLang, useText, LocalLink, choose, useApiData, ErrorMessage, Notice, Loading, Empty } from './ui';
import { ContentBody } from './pages';
import { Link, useSearchParams } from 'react-router-dom';
import { blankContent as blank, contentPayload as payload, cleanContent as clean, normalizeSlug } from './content-form';

export function Admin() {
  const {user}=useApp();
  return user && ['owner','editor'].includes(user.role) ? <Workspace user={user}/> : null;
}
function Workspace({ user }) {
  const t = useText(), lang = useLang(), [searchParams, setSearchParams] = useSearchParams(), [refresh, setRefresh] = useState(0);
  const allowedTabs = ['books', 'articles', 'blogs', 'pages', 'videos', 'enquiries', ...(user.role === 'owner' ? ['users', 'orders'] : [])];
  const tab = allowedTabs.includes(searchParams.get('section')) ? searchParams.get('section') : 'books';
  const setTab = value => setSearchParams({ section: value,lang });
  const [selected, setSelected] = useState(null), [form, setForm] = useState(()=>({...blank(),paid:tab==='articles',...(tab==='articles'?{currency:'usd'}:{})})), [editLang, setEditLang] = useState(lang);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(''), [preview, setPreview] = useState(null), [revisions, setRevisions] = useState(null), [files, setFiles] = useState([]);
  const contentTab = ['books', 'articles', 'blogs', 'pages', 'videos'].includes(tab);
  const path = contentTab ? `/admin/content/${tab}?limit=100` : `/admin/${tab}?limit=100`;
  const list = useApiData(path, refresh);
  const dialog = useRef(null);
  useEffect(() => { setSelected(null); setForm({...blank(),paid:tab==='articles',...(tab==='articles'?{currency:'usd'}:{})}); setError(''); setMessage(''); setFiles([]); }, [tab]);
  useEffect(() => { if (preview && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [preview]);
  function pick(item) { if(tab==='pages'&&item.slug==='about'){window.location.assign(`/admin/author-profile?lang=${lang}`);return;}setSelected(item.id); setForm(payload(item)); setError(''); setMessage(''); setRevisions(null); setFiles([]); if (tab === 'books') api(`/admin/books/${item.id}/files`).then(r => setFiles(r.items)).catch(e => setError(e.message)); }
  const update = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const editTranslation = (key, value) => setForm(f => ({ ...f, translations: { ...f.translations, [editLang]: { ...f.translations[editLang], [key]: value } } }));
  async function run(task) { setBusy(true); setError(''); setMessage(''); try { await task(); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  function removeBookItem(file) {
    const title = form.translations[editLang]?.title || form.slug;
    const prompt = file
      ? t('Remove this PDF from the draft and live book? Removing the last edition stops new digital sales.', 'یہ پی ڈی ایف مسودے اور شائع شدہ کتاب سے ہٹا دیں؟ آخری نسخہ ہٹانے سے ڈیجیٹل فروخت بند ہو جائے گی۔')
      : t('Remove this book from the catalogue and admin list? Unsaved changes will be lost.', 'یہ کتاب فہرست اور انتظامی پینل سے ہٹا دیں؟ غیر محفوظ تبدیلیاں ضائع ہو جائیں گی۔');
    if (!window.confirm([title, file && languageLabel(file.language,lang), prompt,
      t('Existing buyers keep their downloads.', 'پہلے سے خریدنے والے قارئین کتاب ڈاؤن لوڈ کر سکیں گے۔')].filter(Boolean).join('\n'))) return;
    run(async () => {
      await api('/admin/books/' + selected + (file ? '/files/' + file.id : ''), {method:'DELETE'});
      if (file) {
        setFiles(items => items.filter(item => item.id !== file.id));
        setForm(current => {
          const ids = {...current.digitalFileIds};
          if (ids[file.language] !== file.id) return current;
          delete ids[file.language];
          return {...current,digitalFileIds:ids,digitalAvailable:current.digitalAvailable && Object.keys(ids).length > 0};
        });
        setMessage(t('PDF removed.', 'پی ڈی ایف ہٹا دی گئی۔'));
      } else {
        setSelected(null); setForm(blank()); setFiles([]); setRevisions(null);
        setMessage(t('Book removed.', 'کتاب ہٹا دی گئی۔'));
      }
      setRefresh(n => n + 1);
    });
  }
  async function save() {
    if (tab === 'books' && !Object.values(form.translations).some(v => v.title?.trim())) {
      throw new Error(t('Enter a book title in English or Urdu before saving.', 'مسودہ محفوظ کرنے سے پہلے کتاب کا عنوان اردو یا انگریزی میں درج کریں۔'));
    }
    const result = await api(selected ? `/admin/content/${selected}` : `/admin/content/${tab}`, { method: selected ? 'PUT' : 'POST', body: clean(form) });
    setSelected(result.item.id); setForm(payload(result.item)); setRefresh(n => n + 1); setMessage(t('Draft saved. Preview before publishing.', 'مسودہ محفوظ ہو گیا۔ شائع کرنے سے پہلے پیش منظر دیکھیں۔')); return result.item;
  }
  async function uploadFile(e, type) {
    const chosenFile = e.target.files?.[0]; e.target.value = ''; if (!chosenFile) return;
    await run(async () => {
      if (type === 'document' && chosenFile.size > 150 * 1024 * 1024) {
        throw new Error(t('Choose a PDF of 150 MiB or less.', '۱۵۰ MiB یا اس سے کم حجم کی پی ڈی ایف منتخب کریں۔'));
      }
      const body = new FormData(); body.append(type === 'cover' ? 'cover' : type === 'audio' ? 'audio' : 'document', chosenFile);
      const route = type === 'cover' ? '/admin/uploads/covers' : type === 'audio' ? `/admin/uploads/${tab==='articles'&&form.paid?'article-narration':'narration'}/${editLang}` : `/admin/books/${selected}/files/${editLang}`;
      const result = await api(route, { method: 'POST', body });
      if (type === 'cover') update('coverUrl', result.cover.url);
      if (type === 'audio') editTranslation('audioUrl', result.audio.url);
      if (type === 'document') { setFiles(prev => [result.file, ...prev]); setForm(f => ({ ...f, digitalFileIds: { ...f.digitalFileIds, [editLang]: result.file.id } })); }
      setMessage(t('Upload complete. Save the draft to attach it.', 'فائل اپ لوڈ ہو گئی۔ اسے منسلک کرنے کے لیے مسودہ محفوظ کریں۔'));
    });
  }
  async function publishAction(action) {
    if (!selected) return;
    if (action === 'publish') await save();
    const result = await api(`/admin/content/${selected}/${action}`, { method: 'POST', body: {} });
    setForm(payload(result.item)); setRefresh(n => n + 1); setMessage(action === 'publish' ? t('Published. The live website is updated.', 'شائع ہو گیا۔ ویب سائٹ پر مواد اپ ڈیٹ ہو گیا ہے۔') : t('Unpublished. A draft is retained.', 'مواد کی عوامی اشاعت روک دی گئی ہے۔ مسودہ محفوظ ہے۔'));
  }
  const nav = [ ['books', BookOpen, 'Books', 'کتابیں'], ['articles', FileText, 'Articles', 'مضامین'], ['blogs', FileText, 'Blogs', 'برقی صحافت'], ['pages', Layers, 'Pages', 'صفحات'], ['videos', Video, 'Videos', 'متحرک تصاویر'], ['enquiries', MessageSquare, 'Enquiries', 'پیغامات'], ...(user.role === 'owner' ? [['users', Users, 'Readers', 'قارئین'], ['orders', ShoppingBag, 'Orders', 'آرڈر']] : []) ];
  return <section className="admin-shell"><aside className="admin-sidebar"><div className="workspace-title"><LayoutDashboard size={20}/><span>{t('Author workspace', 'انتظامی پینل')}</span></div><p>{user.name}<small>{localizedLabel(user.role,lang)}</small></p><nav aria-label={t('Admin sections', 'انتظامی حصے')}><Link className="author-nav-link" to={`/admin/author-profile?lang=${lang}`}><Users size={18}/>{t('Author Profile','تعارفِ مصنف')}</Link>{nav.map(([key, Icon, en, ur]) => <button className={tab === key ? 'selected' : ''} key={key} disabled={busy} onClick={() => setTab(key)}><Icon size={18}/>{t(en, ur)}</button>)}</nav><div className="workspace-help"><ShieldNote t={t}/><Link className="text-link" to={`/admin/profile?lang=${lang}`}>{t("Administrator profile","منتظم کی تفصیلات")}</Link><Link className="text-link" to={`/admin/settings?lang=${lang}`}>{t("Settings","ترتیبات")}</Link><LocalLink className="text-link" to="account?tab=security">{t('Account security','اکاؤنٹ کی حفاظت')}</LocalLink></div></aside>
    <div className="admin-main"><div className="admin-top"><div><p className="eyebrow">{t('MANAGE YOUR LITERARY WORLD', 'اپنی ادبی دنیا کا انتظام کریں')}</p><h1>{t(...nav.find(n => n[0] === tab).slice(2))}</h1></div>{contentTab && <button className="button" disabled={busy} onClick={() => { setSelected(null); setForm({...blank(),paid:tab==='articles',...(tab==='articles'?{currency:'usd'}:{})}); setError(''); setMessage(''); setFiles([]); setRevisions(null); }}><Plus size={18}/>{t('New entry', 'نیا اندراج')}</button>}</div><ErrorMessage error={list.error || error}/>{message && <Notice>{message}</Notice>}
      {list.loading && <Loading/>}
      {tab === 'articles' && <Notice>{t('Add the title and article text in English, Urdu, or both, then save a draft. Upload narration for each included language before publishing.', 'عنوان اور مضمون انگریزی، اردو یا دونوں زبانوں میں درج کر کے مسودہ محفوظ کریں۔ شائع کرنے سے پہلے ہر شامل زبان کی آڈیو اپ لوڈ کریں۔')}{selected && form.status === 'published' && <> <LocalLink to={`articles/${form.slug}`}>{t('Read published article', 'شائع شدہ مضمون پڑھیں')}</LocalLink></>}</Notice>}
      {contentTab ? <div className="admin-content-grid"><ContentEntries key={tab} tab={tab} items={list.data?.items || []} loading={list.loading} selected={selected} busy={busy} pick={pick}/>
        <form className="editor" onSubmit={e => { e.preventDefault(); run(save); }}><div className="editor-heading"><h2>{selected ? t('Edit entry', 'اندراج میں ترمیم') : t('New draft', 'نیا مسودہ')}</h2><span className={`badge ${form.status}`}>{localizedLabel(form.status,lang)}</span></div><div className="two-fields"><label>{t('Page name / link', 'صفحے کا نام / لنک')}<input name="slug" value={form.slug} aria-describedby="slug-help" autoComplete="off" spellCheck={false} placeholder={t("Any name, or leave blank to use the title", "کوئی بھی نام لکھیں یا عنوان استعمال کرنے کے لیے خالی چھوڑ دیں")} onChange={e => update('slug', e.target.value)} dir="auto" maxLength={250}/><small id="slug-help">{t('Write a name in any style or language. We create the page link when you save; your title keeps its original formatting.', 'کسی بھی انداز یا زبان میں نام لکھیں۔ محفوظ کرتے وقت لنک خود بن جائے گا؛ عنوان اپنی اصل صورت میں رہے گا۔')}</small>{(form.slug.trim() || form.translations.en?.title?.trim() || form.translations.ur?.title?.trim()) && <small className="generated-link">{t("Page link: ", "صفحے کا لنک: ")}<bdi>{normalizeSlug(form.slug.trim() || form.translations.en?.title?.trim() || form.translations.ur?.title?.trim() || "")}</bdi></small>}</label><label>{t('Category', 'موضوع')}<input value={form.category || ''} onChange={e => update('category', e.target.value)} maxLength={80}/></label></div>
          {tab==='articles'&&<div className="upload-section"><label className="checkbox"><input type="checkbox" checked={Boolean(form.paid)} onChange={e=>setForm(f=>({...f,paid:e.target.checked,currency:f.currency||'usd'}))}/>{t('Paid article — one-time purchase','بامعاوضہ مضمون — صرف ایک بار خریدیں')}</label>{form.paid&&<><div className="two-fields"><label>{t('Article price in minor units (500 = 5.00)','مضمون کی قیمت، کرنسی کی سب سے چھوٹی اکائی میں (500 = 5.00)')}<input type="number" min="50" max="10000000" value={form.priceMinor||''} onChange={e=>update('priceMinor',Number(e.target.value))}/></label><label>{t('Currency','کرنسی')}<select value={form.currency||'usd'} onChange={e=>update('currency',e.target.value)}>{['usd','gbp','eur','cad','aed'].map(c=><option key={c} value={c}>{c.toUpperCase()}</option>)}</select></label></div><Notice>{t('Only the title, summary and public preview are visible before purchase. Full text and private narration unlock after payment. Upload private narration for each included language; public audio links cannot be used for paid articles.','خریداری سے پہلے صرف عنوان، خلاصہ اور پیشگی اقتباس دکھائی دے گا۔ مکمل مضمون اور آڈیو ادائیگی کے بعد دستیاب ہوں گے۔ ہر زبان کی آڈیو خریداروں کے لیے مخصوص اپ لوڈ کے ذریعے شامل کریں؛ عوامی آڈیو کا لنک استعمال نہ کریں۔')}</Notice></>}</div>}
          <div className="language-tabs" role="group" aria-label={t('Edit content language', 'مواد کی زبان')}><button type="button" className={editLang === 'en' ? 'selected' : ''} onClick={() => setEditLang('en')}>{t('English','انگریزی')}</button><button type="button" className={editLang === 'ur' ? 'selected' : ''} onClick={() => setEditLang('ur')}>اردو</button><small>{t('Add one or both languages.', 'ایک یا دونوں زبانیں شامل کریں۔')}</small></div>
          <div dir={editLang === 'ur' ? 'rtl' : 'ltr'} lang={editLang}><label>{t('Title', 'عنوان')}<input value={form.translations[editLang]?.title || ''} onChange={e => editTranslation('title', e.target.value)} maxLength={250}/></label><label>{t('Introduction / summary', 'تعارف / خلاصہ')}<textarea rows={3} value={form.translations[editLang]?.summary || ''} onChange={e => editTranslation('summary', e.target.value)} maxLength={2000}/></label>{tab==='articles'&&form.paid&&<label>{t('Public preview (visible before purchase)','خریداری سے پہلے دکھایا جانے والا اقتباس')}<textarea value={form.translations[editLang]?.preview||''} maxLength={8000} rows={3} onChange={e=>editTranslation('preview',e.target.value)}/></label>}<label>{t(tab==='articles'&&form.paid?'Full article text (protected)':'Reading text / excerpt', tab==='articles'&&form.paid?'مضمون کی مکمل تحریر (صرف خریداروں کے لیے)':'تحریر / اقتباس')}<textarea className="body-editor" rows={8} value={form.translations[editLang]?.body || ''} onChange={e => editTranslation('body', e.target.value)} maxLength={100000}/></label></div>
          <div className="upload-section"><h3>{tab === 'books' ? t('Narration (optional)', 'آڈیو ریکارڈنگ (اختیاری)') : t('Narration', 'آڈیو ریکارڈنگ')} · {languageLabel(editLang,lang)}</h3><label>{t('Audio URL', 'آڈیو کا لنک')}<input readOnly={tab==='articles'&&form.paid} value={form.translations[editLang]?.audioUrl || ''} onChange={e => editTranslation('audioUrl', e.target.value)} dir="ltr"/></label><label className={`upload-control ${busy ? 'disabled' : ''}`}><Upload size={17}/>{t('Upload MP3, WAV or M4A', 'MP3، WAV یا M4A اپ لوڈ کریں')}<input type="file" accept=".mp3,.wav,.m4a" disabled={busy} onChange={e => uploadFile(e, 'audio')}/></label><small>{t(form.paid&&tab==='articles'?'Private narration: staff preview and paid readers only. Maximum 50 MiB.':'50 MiB maximum. Recording is public after upload.', (form.paid&&tab==='articles')?'یہ آڈیو صرف منتظمین اور خریداروں کے لیے ہے۔ زیادہ سے زیادہ حجم: ۵۰ MiB۔':'زیادہ سے زیادہ حجم: ۵۰ MiB۔ اپ لوڈ کے بعد یہ آڈیو سب کے لیے دستیاب ہوگی۔')}</small></div>
          {tab !== 'books' && <><label>{t('Editorial image URL (optional)', 'تحریر کی تصویر کا لنک')}<input value={form.coverUrl || ''} onChange={e=>update('coverUrl',e.target.value)} dir="ltr"/></label><label className={`upload-control ${busy ? 'disabled' : ''}`}><Upload size={17}/>{t('Upload editorial image', 'تحریر کی تصویر اپ لوڈ کریں')}<input type="file" accept=".jpg,.jpeg,.png,.webp" disabled={busy} onChange={e=>uploadFile(e,'cover')}/></label></>}
          {tab === 'books' && <><label className="checkbox"><input type="checkbox" checked={Boolean(form.featured)} onChange={e => update('featured',e.target.checked)}/>{t('Feature this book in the reader account', 'قاری کے اکاؤنٹ میں اس کتاب کو نمایاں کریں')}</label><div className="upload-section"><h3>{t('Book cover', 'کتاب کا سرورق')}</h3><div className="cover-editor">{safeMedia(form.coverUrl) && <img src={safeMedia(form.coverUrl)} alt={t('Uploaded cover', 'اپ لوڈ شدہ سرورق')}/>}<div><label>{t('Cover URL', 'سرورق کا لنک')}<input value={form.coverUrl || ''} onChange={e => update('coverUrl', e.target.value)} dir="ltr"/></label><label className={`upload-control ${busy ? 'disabled' : ''}`}><Upload size={17}/>{t('Upload cover', 'سرورق اپ لوڈ کریں')}<input type="file" accept=".jpg,.jpeg,.png,.webp" disabled={busy} onChange={e => uploadFile(e, 'cover')}/></label><small>{t('JPEG, PNG or WebP · maximum 5 MiB', 'JPEG، PNG یا WebP ۔ زیادہ سے زیادہ ۵ MiB')}</small></div></div><label>{t('Publication year', 'سالِ اشاعت')}<input type="number" min="1800" max="2200" value={form.publicationYear || ''} onChange={e => update('publicationYear', e.target.value ? Number(e.target.value) : '')}/></label></div>
          <div className="upload-section"><h3>{t('Private PDF edition', 'محفوظ PDF نسخہ')} · {languageLabel(editLang,lang)}</h3>
            {!selected ? <>
              <p className="muted">{t('Enter the book title and save a draft to enable the PDF upload. You can set the price later.', 'کتاب کا عنوان درج کر کے مسودہ محفوظ کریں، پھر پی ڈی ایف اپ لوڈ کریں۔ قیمت بعد میں مقرر کر سکتے ہیں۔')}</p>
              <button type="submit" className="button secondary" disabled={busy}><Save size={17}/>{t('Save draft to enable PDF upload', 'پی ڈی ایف اپ لوڈ کرنے کے لیے مسودہ محفوظ کریں')}</button>
            </> : <label>
              {t('Upload private PDF', 'محفوظ پی ڈی ایف اپ لوڈ کریں')}
              <input type="file" accept=".pdf,application/pdf" disabled={busy}
                style={{display:'block',width:'100%',maxWidth:'100%',minWidth:0,cursor:busy?'wait':'pointer'}}
                onChange={e => uploadFile(e, 'document')}/>
            </label>}
            <small>{t('Staff-only upload · maximum 150 MiB · customer downloads require confirmed purchase', 'زیادہ سے زیادہ حجم: ۱۵۰ MiB۔ یہ فائل صرف تصدیق شدہ خریداری کے بعد ڈاؤن لوڈ کی جا سکے گی۔')}</small>{files.map(file => <div className="private-file" key={file.id}><span>{languageLabel(file.language,lang)} · {file.pageCount} {t('pages', 'صفحات')} · {(file.bytes / 1024).toFixed(0)} KB</span><button type="button" className="text-button" onClick={() => setForm(f => ({ ...f, digitalFileIds: { ...f.digitalFileIds, [file.language]: file.id } }))}>{form.digitalFileIds?.[file.language] === file.id ? t('Attached', 'منسلک') : t('Use edition', 'یہ نسخہ منتخب کریں')}</button><a href={`/api/v1/admin/books/${selected}/files/${file.id}/download`} target="_blank" rel="noreferrer">{t('Review PDF', 'PDF دیکھیں')}</a>{user.role==='owner' && <button type="button" className="button secondary" disabled={busy} onClick={() => removeBookItem(file)}>{t('Remove PDF','پی ڈی ایف ہٹائیں')}</button>}</div>)}</div>
          <label className="checkbox"><input type="checkbox" checked={form.digitalAvailable} onChange={e => setForm(f => ({ ...f, digitalAvailable: e.target.checked, ...(e.target.checked && !f.currency ? { currency: 'usd' } : {}) }))}/>{t('Enable digital purchase (test mode)', 'ڈیجیٹل خریداری فعال کریں (آزمائشی)')}</label>{form.digitalAvailable && <div className="two-fields"><label>{t('Price in minor units (1000 = 10.00)', 'قیمت، کرنسی کی سب سے چھوٹی اکائی میں (1000 = 10.00)')}<input type="number" min="50" max="10000000" value={form.priceMinor || ''} onChange={e => update('priceMinor', Number(e.target.value))}/></label><label>{t('Currency', 'کرنسی')}<select value={form.currency || 'usd'} onChange={e => update('currency', e.target.value)}><option value="usd">USD</option><option value="gbp">GBP</option><option value="eur">EUR</option><option value="cad">CAD</option><option value="aed">AED</option></select></label></div>}</>}
          {tab === 'videos' && <label>{t('Video HTTPS link', 'ویڈیو کا HTTPS لنک')}<input value={form.videoUrl || ''} onChange={e => update('videoUrl', e.target.value)} type="url"/></label>}
          <div className="editor-actions"><button className="button" disabled={busy}><Save size={17}/>{busy ? t('Working…', 'کام جاری ہے…') : t('Save draft', 'مسودہ محفوظ کریں')}</button><button type="button" className="button secondary" disabled={!selected || busy} onClick={() => run(async () => { const item = await save(); setPreview(await api(`/admin/content/${item.id}/preview`)); })}><Eye size={17}/>{t('Preview', 'پیش منظر')}</button><button type="button" className="button secondary" disabled={!selected || busy} onClick={() => run(async () => setRevisions((await api(`/admin/content/${selected}/revisions`)).items))}><History size={17}/>{t('Revisions', 'سابقہ نسخے')}</button></div>
          {selected && <div className="publish-actions"><button type="button" className="button publish" disabled={busy} onClick={() => run(() => publishAction('publish'))}><CheckCircle2 size={17}/>{t('Publish saved draft', 'محفوظ مسودہ شائع کریں')}</button><button type="button" className="text-button" disabled={busy} onClick={() => run(() => publishAction('unpublish'))}>{t('Unpublish live version', 'عوامی اشاعت روکیں')}</button>{tab==='books' && user.role==='owner' && <button type="button" className="button secondary" disabled={busy} onClick={() => removeBookItem()}>{t('Remove book','کتاب ہٹائیں')}</button>}</div>}
          {revisions && <div className="revision-list"><h3>{t('Previous versions', 'سابقہ نسخے')}</h3>{!revisions.length && <p className="muted">{t('No previous versions yet.', 'ابھی کوئی سابقہ نسخہ موجود نہیں۔')}</p>}{revisions.map(rev => <div key={rev.id}><span><strong>{choose(rev.snapshot, lang)?.title || rev.snapshot.slug}</strong><small>{new Date(rev.created_at).toLocaleString(lang==='ur'?'ur-PK':'en-GB')}</small></span><button type="button" className="button small secondary" disabled={busy} onClick={() => run(async () => { const result = await api(`/admin/content/${selected}/revisions/${rev.id}/restore`, { method: 'POST', body: {} }); setForm(payload(result.item)); setRefresh(n => n + 1); setRevisions(null); setMessage(t('Restored as a draft. Live content is unchanged.', 'مسودہ بحال ہو گیا۔ شائع شدہ مواد تبدیل نہیں ہوا۔')); })}>{t('Restore as draft', 'مسودہ بحال کریں')}</button></div>)}</div>}
        </form></div> : <Records tab={tab} items={list.data?.items || []} busy={busy} run={run} refresh={() => setRefresh(n => n + 1)}/>}
    </div>
    <dialog className="preview-dialog" ref={dialog} onCancel={() => setPreview(null)}><div className="preview-toolbar"><strong>{t('Draft preview', 'مسودے کا پیش منظر')}</strong><button className="icon-button" aria-label={t('Close preview', 'پیش منظر بند کریں')} onClick={() => { dialog.current.close(); setPreview(null); }}><X size={22}/></button></div>{preview && <><Notice>{preview.readiness.canPublish ? t('Ready to publish.', 'شائع کرنے کے لیے تیار۔') : t('Not ready to publish. Resolve the issues below.', 'اشاعت کے لیے تیار نہیں۔ نیچے دیے گئے مسائل حل کریں۔')}</Notice>{preview.readiness.issues.map((issue, i) => <ErrorMessage key={i} error={issue.message}/>)}<ContentBody item={preview.item} preview/></>}</dialog>
  </section>;
}
function ShieldNote({ t }) { return <><strong>{t('Protected workspace', 'محفوظ انتظامی پینل')}</strong><p>{t('Staff permissions and your account security settings are enforced by the server.', 'منتظم کی اجازت اور آپ کے اکاؤنٹ کی حفاظتی ترتیبات سرور پر نافذ ہیں۔')}</p></>; }
function Records({ tab, items, busy, run, refresh }) {
  const t = useText(),lang=useLang();
  if (!items.length) return <Empty heading="h2" title={t('No records yet', 'ابھی کوئی ریکارڈ نہیں')}>{t('New activity will appear here.', 'نئی سرگرمی یہاں نظر آئے گی۔')}</Empty>;
  return <div className="records">{items.map(item => <div className="record" key={item.id}><div><strong>{item.name || item.email || item.id.slice(0, 8)}</strong><p>{item.email || item.user_id}</p>{item.message && <p className="record-message">{item.message}</p>}<small>{tab === 'users' ? `${localizedLabel(item.role,lang)} · ${item.verified ? t('Verified', 'تصدیق شدہ') : t('Unverified', 'تصدیق نہیں ہوئی')}` : localizedLabel(item.kind || item.status,lang)}{tab === 'orders' && ` · ${(item.amount / 100).toFixed(2)} ${item.currency.toUpperCase()}`}</small></div>{tab === 'users' && item.role !== 'owner' && <button className="button small secondary" disabled={busy} onClick={() => { const reason = window.prompt(t('Reason for this account-status change (at least 5 characters):', 'اکاؤنٹ کی حالت بدلنے کی وجہ (کم از کم ۵ حروف):')); if (reason) run(async () => { await api(`/admin/users/${item.id}/status`, { method: 'PATCH', body: { suspended: !item.suspended, reason } }); refresh(); }); }}>{item.suspended ? t('Reactivate', 'دوبارہ فعال کریں') : t('Suspend', 'معطل کریں')}</button>}</div>)}</div>;
}

function ContentEntries({tab,items,loading,selected,busy,pick}) {
  const t=useText(),lang=useLang(),[query,setQuery]=useState('');
  const name={books:t('Your books','آپ کی کتابیں'),articles:t('Your articles','آپ کے مضامین'),blogs:t('Your blogs','آپ کی برقی صحافت'),pages:t('Your pages','آپ کے صفحات'),videos:t('Your videos','آپ کی متحرک تصاویر')}[tab];
  const search=query.trim().toLocaleLowerCase();
  const visible=items.filter(item=>[item.slug,...Object.values(item.translations||{}).map(v=>v.title)].some(value=>value?.toLocaleLowerCase().includes(search)));
  return <section className="entry-list" aria-label={name}>
    <div className="entry-panel-heading"><h2>{name}</h2><span className="entry-count" aria-label={t('Total entries','کل اندراجات')}>{items.length}</span></div>
    <p className="entry-panel-hint">{t('Choose an entry to view or edit its details.','تفصیلات دیکھنے یا تبدیل کرنے کے لیے کوئی اندراج منتخب کریں۔')}</p>
    {items.length>0&&<label className="entry-search"><Search size={17} aria-hidden="true"/><span className="sr-only">{t('Search saved entries','محفوظ اندراجات تلاش کریں')}</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Search by title or link','عنوان یا لنک سے تلاش کریں')}/></label>}
    {loading?<Loading/>:<div className="entry-items">{visible.map(item=><button type="button" key={item.id} className={selected===item.id?'entry selected':'entry'} aria-pressed={selected===item.id} disabled={busy} onClick={()=>pick(item)}>
      <strong dir="auto">{choose(item,lang)?.title||item.slug}</strong><small className="entry-slug" dir="auto">{item.slug}</small>
      <span className="entry-card-footer"><em className={`badge ${item.status}`}>{localizedLabel(item.status,lang)}</em><span className="entry-edit"><PencilLine size={15} aria-hidden="true"/>{selected===item.id?t('Editing','زیرِ ترمیم'):t('Edit details','تفصیلات بدلیں')}</span></span>
    </button>)}</div>}
    {!loading&&!visible.length&&<div className="entry-empty"><p>{items.length?t('No matching entries. Try another title.','کوئی اندراج نہیں ملا۔ دوسرا عنوان تلاش کریں۔'):t('No saved entries yet. Use New entry to create your first one.','ابھی کوئی اندراج محفوظ نہیں۔ پہلا اندراج بنانے کے لیے نیا اندراج منتخب کریں۔')}</p>{query&&<button type="button" className="text-button" onClick={()=>setQuery('')}>{t('Clear search','تلاش صاف کریں')}</button>}</div>}
  </section>;
}
