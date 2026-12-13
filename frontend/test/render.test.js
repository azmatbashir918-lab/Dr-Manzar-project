import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

let server, ui, pages, auth, admin, library, AppContext;
before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  ui = await server.ssrLoadModule('/src/ui.jsx');
  pages = await server.ssrLoadModule('/src/pages.jsx');
  auth = await server.ssrLoadModule('/src/auth.jsx');
  admin = await server.ssrLoadModule('/src/admin.jsx');
  library = await server.ssrLoadModule('/src/library.jsx');
  ({ AppContext } = await server.ssrLoadModule('/src/context.jsx'));
});
after(async () => { await server?.close(); });
function render(Component, { lang = 'en', props = {}, user = null, path = `/${lang}` } = {}) {
  return renderToString(React.createElement(AppContext.Provider, { value: {
    user, authLoading: false, online: true, setUser() {}, acceptSession() {}, logout() {},
  } }, React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(ui.Layout, { lang }, React.createElement(Component, props)))));
}
test('English homepage preserves reference sections and links to real routes', () => {
  const html = render(pages.Home);
  for (const label of ['Library Of', 'Dr/Surgeon Manzar Ul Haque', 'Explore the Library', 'Featured books', 'Latest articles', 'From the journal', 'Newsletter subscriptions are coming soon.']) assert.ok(html.includes(label), label);
  assert.ok(html.includes('href="/en/books"'));
  assert.ok(html.includes('Meet the author'));
  assert.equal(html.includes('Title to be added'),false); // No fictional books in the live catalogue.
});
test('Urdu homepage has translated sections and locale-preserving navigation', () => {
  const html = render(pages.Home, { lang: 'ur' });
  assert.ok(html.includes('جراح منظر الحق'));
  assert.ok(html.includes('نمایاں کتابیں'));
  assert.ok(html.includes('href="/ur/books"'));
  assert.ok(html.includes('href="/ur/sign-in?next='));
});
test('registration renders real form fields and unchecked optional marketing consent', () => {
  const html = render(auth.AuthPage, { props: { mode: 'register' }, path: '/en/sign-up' });
  for (const name of ['name', 'email', 'password', 'confirmPassword', 'acceptTerms', 'marketing']) assert.ok(html.includes(`name="${name}"`));
  assert.ok(html.includes('minLength="12"') || html.includes('minlength="12"'));
  assert.equal(html.includes('checked=""'), false);
  assert.ok(html.includes('local testing terms'));
});
test('sign-in and recovery offer working routes without fake credentials', () => {
  const html = render(auth.AuthPage, { props: { mode: 'login' }, path: '/en/sign-in' });
  assert.ok(html.includes('href="/en/forgot-password"'));
  assert.ok(html.includes('href="/en/sign-up"'));
  assert.ok(html.includes('current-password'));
  const reset = render(auth.EmailAction, { props: { mode: 'reset' }, path: '/en/reset-password' });
  assert.ok(reset.includes('name="code"'));assert.ok(reset.includes('one-time-code'));
  assert.equal(reset.includes('name="confirm"'),false);
  const verify=render(auth.EmailAction,{props:{mode:'verify'},path:'/en/verify-email'});
  assert.ok(verify.includes('Six-digit email code'));assert.ok(verify.includes('Send / resend code'));
  assert.equal(verify.includes('Verification token'),false);
});
test('admin workspace is absent for guests and readers; public navigation exposes no management links', () => {
  assert.equal(render(admin.Admin).includes('New draft'),false);
  const html = render(admin.Admin, { user: { id: 'reader', name: 'Reader', role: 'reader' } });
  assert.equal(html.includes('New draft'), false);
  assert.equal(html.includes('Manage books'), false);
  assert.equal(html.includes('Back to Admin'), false);
});

test('dedicated admin sign in reuses authentication without public registration',()=>{
  const html=render(auth.AuthPage,{props:{mode:'login',adminPortal:true},path:'/admin/login'});
  assert.ok(html.includes('Secure Sign In'));assert.ok(html.includes('/admin/forgot-password?lang=en'));
  assert.equal(html.includes('href="/en/sign-up"'),false);assert.equal(html.includes('name="confirmPassword"'),false);
});
test('owner workspace exposes real draft, cover, narration and private-PDF controls', () => {
  const html = render(admin.Admin, { user: { id: 'staff', name: 'Staff', role: 'owner' } });
  for (const label of ['New draft', 'Save draft', 'Preview', 'Revisions', 'Upload cover', 'Save draft to enable PDF upload', 'Upload MP3, WAV or M4A']) assert.ok(html.includes(label), label);
  assert.ok(html.includes('Readers')); assert.ok(html.includes('Orders'));
});

test('article workspace has a direct route, bilingual authoring and publication guidance', () => {
  const html = render(admin.Admin, { user: { id: 'staff', name: 'Staff', role: 'owner' }, path: '/en/admin?section=articles' });
  for (const label of ['Add the title and article text', 'Save draft', 'Upload MP3, WAV or M4A', 'English', 'اردو']) assert.ok(html.includes(label), label);
  assert.equal(html.includes('Upload private PDF'), false);
  assert.equal(html.includes('Upload cover'), false);
});
test('content respects selected language and never injects article markup', () => {
  const item = { id: 'item', kind: 'articles', translations: { en: { title: 'English title', body: '<script>alert(1)</script>' }, ur: { title: 'اردو عنوان', body: 'تحریر' } } };
  const en = render(pages.ContentBody, { props: { item } });
  assert.ok(en.includes('&lt;script&gt;')); assert.equal(en.includes('<script>'), false);
  const ur = render(pages.ContentBody, { lang: 'ur', props: { item } });
  assert.ok(ur.includes('اردو عنوان')); assert.ok(ur.includes('dir="rtl"'));
});
test('unavailable translations and narration are stated instead of invented', () => {
  const item = { kind: 'articles', translations: { en: { title: 'Original only', body: 'Text' } } };
  const html = render(pages.ContentBody, { lang: 'ur', props: { item } });
  assert.ok(html.includes('اس زبان میں ترجمہ ابھی دستیاب نہیں'));
  assert.ok(html.includes('آڈیو ریکارڈنگ ابھی دستیاب نہیں۔'));
});
test('library guest page requests sign-in and account navigation exposes library to users', () => {
  const html = render(library.LibraryPage, { path: '/en/library' });
  assert.ok(html.includes('Sign in to access your purchased PDF editions.'));
  assert.ok(html.includes('href="/en/sign-in?next=%2Fen%2Flibrary"'));
  const member = render(pages.Home, { user: { id: 'reader', name: 'Reader', role: 'reader' } });
  assert.ok(member.includes('href="/en/library"'));
});
test('library editions show bilingual language, PDF details and order links without private paths', () => {
  const items = [{ id: 'entitlement', orderId: 'order-1', title: '<Private book title>', language: 'ur', bytes: 1024 * 1024, pageCount: 120 }];
  const en = render(library.LibraryItems, { props: { items, busyId: '', onDownload() {} } });
  assert.ok(en.includes('Download PDF')); assert.ok(en.includes('120')); assert.ok(en.includes('href="/en/orders/order-1"'));
  assert.ok(en.includes('&lt;Private book title&gt;')); assert.equal(en.includes('private-books/'), false);
  const ur = render(library.LibraryItems, { lang: 'ur', props: { items, busyId: 'entitlement', onDownload() {} } });
  assert.ok(ur.includes('تیار ہو رہا ہے')); assert.ok(ur.includes('disabled=""'));
});

test('paid article preview shows a purchase journey and never claims narration is missing',()=>{
  const item={id:'00000000-0000-4000-8000-000000000301',kind:'articles',slug:'paid-article',paid:true,locked:true,priceMinor:500,currency:'usd',translations:{en:{title:'Paid article',summary:'Summary',body:'Public preview'}}};
  const html=render(pages.ContentBody,{props:{item}});
  assert.ok(html.includes('Sign in to buy'));assert.ok(html.includes('Narration unlocks after purchase.'));assert.ok(html.includes('Public preview'));assert.equal(html.includes('<audio'),false);
});

test('article administration includes pricing and private narration controls',()=>{
  const html=render(admin.Admin,{user:{id:'owner',name:'Owner',role:'owner'},path:'/en/admin?section=articles'});
  for(const label of ['Paid article', 'Article price in minor units', 'Public preview (visible before purchase)', 'Private narration: staff preview'])assert.ok(html.includes(label),label);
});

