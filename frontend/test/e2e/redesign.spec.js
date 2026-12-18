import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {totp} from '../../../backend/src/totp.js';
const screenshots='../output/redesign/screenshots';
async function capture(page,name){await mkdir(screenshots,{recursive:true});await page.screenshot({path:`${screenshots}/${name}.png`,fullPage:true});}
async function ready(page){await expect(page.locator('main')).toBeVisible();await page.locator('main .loading').first().waitFor({state:'hidden'}).catch(()=>{});}
async function login(context,role='reader'){
  const first=await context.request.post('/api/v1/auth/login',{data:{email:`${role}@qa.example`,password:'isolated-qa-password-123'}});expect([200,202]).toContain(first.status());
  if(role.endsWith('owner'))expect(first.status()).toBe(202);
  if(first.status()===202){
    const {challenge}=await first.json();
    const setup=await context.request.post('/api/v1/auth/mfa/setup',{data:{challenge}});
    expect(setup.status()).toBe(200);
    const {secret}=await setup.json();
    const verified=await context.request.post('/api/v1/auth/mfa/verify',{data:{challenge,code:totp(secret)}});
    expect(verified.status()).toBe(200);
  }
}
test('all public routes have themed desktop screenshots and working navigation',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const paths=['','books','books/qa-edition-2','articles','articles/qa-article','blogs','blogs/qa-blog','videos','videos/qa-video','about','contact','pages/privacy','sign-in','sign-up','forgot-password','verify-email','reset-password','library','account','not-a-real-page'];
  for(const path of paths){await page.goto(`/en/${path}`);await ready(page);await expect(page.locator('body')).toHaveCSS('background-color','rgb(255, 244, 226)');await capture(page,'desktop-'+(path.replaceAll('/','-')||'home'));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path).toBe(true);}
  expect(errors).toEqual([]);
});
test('reference pages adapt to phone, tablet, laptop and Urdu RTL',async({page})=>{
  for(const width of [320,375,390,768,1024])for(const route of ['','books','articles','blogs','about','contact']){await page.setViewportSize({width,height:900});await page.goto(`/en/${route}`);await ready(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}/${route}`).toBe(true);await capture(page,`${width}-${route||'home'}`);}
  await page.setViewportSize({width:390,height:844});
  for(const route of ['','books','articles','blogs','about','contact','sign-in']){await page.goto(`/ur/${route}`);await ready(page);await expect(page.locator('html')).toHaveAttribute('dir','rtl');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`ur/${route}`).toBe(true);await capture(page,'urdu-'+(route||'home'));}
  await page.goto('/en/books');await page.getByRole('button',{name:'Toggle navigation'}).click();await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Blogs',exact:true}).click();await expect(page).toHaveURL(/\/en\/blogs/);
});
test('search, sorting, category filters and contact enquiries use real API routes',async({page})=>{
  await page.goto('/en/books');await page.getByRole('button',{name:'Travel',exact:true}).click();await expect(page.locator('.catalogue-book')).toHaveCount(1);await expect(page.locator('.catalogue-book')).toContainText('QA edition 2');
  await page.locator('.sort-control select').selectOption('oldest');await expect(page).toHaveURL(/sort=oldest/);
  await page.getByRole('button',{name:'Search the library',exact:true}).click();await expect(page.locator('dialog[open]')).toBeVisible();await page.locator('dialog select').selectOption('blogs');await page.locator('dialog input').fill('journal');await page.locator('dialog form').getByRole('button',{name:'Search',exact:true}).click();await expect(page).toHaveURL(/blogs\?q=journal/);await expect(page.locator('.editorial-card')).toContainText('QA journal note');
  await page.goto('/en/contact');await page.locator('[name=name]').fill('QA Reader');await page.locator('[name=email]').fill('reader@qa.example');await page.locator('[name=message]').fill('Disposable QA enquiry, not a real message.');await page.getByRole('button',{name:'Send your letter'}).click();await expect(page.getByRole('status')).toContainText('Your enquiry has been received');
});
test('reader account, protected downloads, orders and direct checkout remain functional',async({page,context})=>{
  await login(context);
  for(const tab of ['overview','books','library','orders','profile']){await page.goto(`/en/account?tab=${tab}`);await ready(page);await expect(page.locator('h1')).toContainText('QA Reader');await capture(page,`account-${tab}`);}
  await page.goto('/en/account?tab=library');const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF',exact:true}).click();expect((await download).suggestedFilename()).toBe('book-en.pdf');
  await page.goto('/en/orders/00000000-0000-4000-8000-000000000201');await expect(page.getByRole('status')).toContainText('Payment confirmed');await capture(page,'order-paid');
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Isolated QA checkout destination</h1>'}));
  await page.goto('/en/account?tab=books');await ready(page);const card=page.locator('.reader-book-card').filter({hasText:'QA edition 2'}).first();await card.getByRole('button',{name:'Test checkout',exact:true}).click();await expect(page).toHaveURL('https://checkout.stripe.com/isolated-qa-fixture');
});
test('admin MFA permissions, normalized slug saving and blog publish/preview work',async({page,context})=>{
  await login(context,'owner');await page.goto('/en/admin?section=blogs');await ready(page);await capture(page,'admin-blogs');
  await page.getByRole('button',{name:'English',exact:true}).click();await page.locator('[name=slug]').fill('My First QA Blog');await page.getByRole('textbox',{name:'Title',exact:true}).fill('Disposable QA blog');await page.getByRole('textbox',{name:'Reading text / excerpt'}).fill('Only for browser validation; never stored in the real database.');await page.getByRole('textbox',{name:'Audio URL',exact:true}).fill('https://example.com/qa.mp3');await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page.getByRole('status').first()).toContainText('Draft saved');expect(await page.locator('[name=slug]').inputValue()).toBe('my-first-qa-blog');
  await page.getByRole('button',{name:'Preview',exact:true}).click();await expect(page.locator('.preview-dialog[open]')).toBeVisible();await capture(page,'admin-preview');await page.getByRole('button',{name:'Close preview',exact:true}).click();
  await page.getByRole('button',{name:'Publish saved draft',exact:true}).click();await expect(page.getByRole('status').first()).toContainText('Published');await page.goto('/en/blogs/my-first-qa-blog');await expect(page.locator('h1')).toContainText('Disposable QA blog');
  for(const section of ['books','articles','pages','videos','users','orders','enquiries']){await page.goto(`/en/admin?section=${section}`);await ready(page);await capture(page,'admin-'+section);}
  await context.clearCookies();await login(context,'reader');await page.goto('/en/admin');await expect(page.locator('main')).toContainText('Administrator access required');
});
test('account, auth, library, order and staff pages remain usable on phones in both languages',async({page,context})=>{
  await login(context);await page.setViewportSize({width:375,height:844});
  for(const route of ['account','account?tab=books','account?tab=library','account?tab=orders','account?tab=profile','library','orders/00000000-0000-4000-8000-000000000201','sign-in','sign-up','forgot-password','verify-email','reset-password','pages/privacy']){
    await page.goto(`/en/${route}`);await ready(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route).toBe(true);await capture(page,'phone-'+route.replaceAll('/','-').replaceAll('?','-').replaceAll('=','-'));
  }
  await page.setViewportSize({width:390,height:844});
  for(const route of ['account','account?tab=books','account?tab=profile','library']){await page.goto(`/ur/${route}`);await ready(page);await expect(page.locator('html')).toHaveAttribute('dir','rtl');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route).toBe(true);await capture(page,'urdu-phone-'+route.replaceAll('?','-').replaceAll('=','-'));}
  await context.clearCookies();await login(context,'phoneowner');
  for(const route of ['admin?section=books','admin?section=blogs','admin?section=users']){await page.goto(`/en/${route}`);await ready(page);await expect(page.locator('.admin-main')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route).toBe(true);await capture(page,'phone-'+route.replaceAll('?','-').replaceAll('=','-'));}
});

test('private PDF draft action enables Urdu upload and persists the attached edition',async({page,context})=>{
  const {createRequire}=await import('node:module');
  const {PDFDocument}=createRequire(new URL('../../../backend/package.json',import.meta.url))('pdf-lib');
  await login(context,'pdfowner');
  await page.goto('/admin/dashboard?section=books&lang=en');
  const save=page.getByRole('button',{name:'Save draft to enable PDF upload'});
  await save.click();
  await expect(page.getByText('Enter a book title in English or Urdu before saving.')).toBeVisible();
  await page.locator('.language-tabs button').last().click();
  await page.getByRole('textbox',{name:'Title',exact:true}).fill('کتاب کا تجربہ');
  await page.locator('[name=slug]').fill('qa-urdu-pdf');
  await save.click();
  const chooser=page.waitForEvent('filechooser');
  const picker=page.getByLabel('Upload private PDF',{exact:true});
  await expect(picker).toBeVisible();
  await picker.click();
  const pdf=await PDFDocument.create();pdf.addPage();
  await (await chooser).setFiles({name:'edition.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
  await expect(page.locator('.private-file')).toContainText('Attached');
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/admin/content/'));
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  const response=await saved;
  expect(response.ok()).toBeTruthy();
  expect((await response.json()).item.digitalFileIds.ur).toBeTruthy();
  await page.reload();
  await page.locator('.entry').filter({hasText:'qa-urdu-pdf'}).first().click();
  await expect(page.locator('.private-file')).toContainText('Attached');
  await page.setViewportSize({width:375,height:812});
  await page.goto('/admin/dashboard?section=books&lang=ur');
  await page.locator('.entry').filter({hasText:'qa-urdu-pdf'}).first().click();
  const urduPicker=page.getByLabel('محفوظ پی ڈی ایف اپ لوڈ کریں',{exact:true});
  await expect(urduPicker).toBeVisible();
  const [dialog]=await Promise.all([page.waitForEvent('filechooser'),urduPicker.click()]);
  await dialog.setFiles([]);
  await expect(page.locator('.private-file')).toHaveCount(1);
  const removePDF=page.getByRole('button',{name:'پی ڈی ایف ہٹائیں'});
  page.once('dialog',d=>d.dismiss());
  await removePDF.click();
  await expect(removePDF).toBeVisible();
  page.once('dialog',d=>d.accept());
  await removePDF.click();
  await expect(page.locator('.private-file')).toHaveCount(0);
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'کتاب ہٹائیں'}).click();
  await expect(page.locator('.entry').filter({hasText:'qa-urdu-pdf'})).toHaveCount(0);
});
