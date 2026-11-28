import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {totp} from '../../../backend/src/totp.js';
const output='../output/urdu-audit';
async function login(context,role='reader'){
  const result=await context.request.post('/api/v1/auth/login',{data:{email:`${role}@qa.example`,password:'isolated-qa-password-123'}});expect([200,202]).toContain(result.status());
  if(result.status()===202){const {challenge}=await result.json(),setup=await(await context.request.post('/api/v1/auth/mfa/setup',{data:{challenge}})).json();expect((await context.request.post('/api/v1/auth/mfa/verify',{data:{challenge,code:totp(setup.secret)}})).status()).toBe(200);}
}
async function audit(page,route,width,records){
  await page.setViewportSize({width,height:900});await page.goto('/ur/'+route);await expect(page.locator('main')).toBeVisible();await expect(page.locator('.loading')).toHaveCount(0);await page.evaluate(()=>document.fonts.ready);
  await expect(page.locator('html')).toHaveAttribute('lang','ur');await expect(page.locator('html')).toHaveAttribute('dir','rtl');await expect(page).toHaveTitle(page.url().includes('/admin/')?/انتظامی مرکز/:/ڈاکٹر منظر الحق/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}/${route}: horizontal overflow`).toBe(true);
  const text=await page.locator('body').innerText();
  for(const english of ['LITERARY LIBRARY','URDU & ENGLISH','LITERARY WORK','PREVIEW','Newest first','All Books','My orders','Draft preview','Sign in to buy'])expect(text,`${route}: untranslated ${english}`).not.toContain(english);
  const headings=await page.locator('main h1').allTextContents();expect(headings.length,route).toBeGreaterThan(0);
  const latinLines=text.split('\n').filter(line=>/[A-Za-z]/.test(line));
  const filename=`${width}-${route.replace(/[^a-z0-9-]/gi,'-')||'home'}.png`;
  await page.screenshot({path:`${output}/${filename}`,fullPage:true});records.push({route,width,headings,latinLines,screenshot:filename});
}
test('Urdu public pages: translated chrome, RTL and phone/desktop layout',async({page})=>{
  test.setTimeout(420000);await mkdir(output,{recursive:true});const records=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const width of [1440,320])for(const route of ['','books','books/qa-edition-2','articles','articles/qa-article','articles/qa-paid-article','blogs','blogs/qa-blog','videos','videos/qa-video','about','contact','pages/privacy','sign-in','sign-up','forgot-password','verify-email','reset-password','library','account','admin','not-a-real-page'])await audit(page,route,width,records);
  await writeFile(`${output}/public.json`,JSON.stringify(records,null,2));expect(errors).toEqual([]);
});
test('Urdu reader pages, paid articles, orders and downloads',async({page,context})=>{
  test.setTimeout(300000);await mkdir(output,{recursive:true});await login(context);const records=[];
  for(const width of [1440,320])for(const route of ['account','account?tab=books','account?tab=library','account?tab=articles','account?tab=orders','account?tab=profile','library','orders/00000000-0000-4000-8000-000000000201'])await audit(page,route,width,records);
  await page.goto('/ur/account?tab=library');await expect(page.getByText('انگریزی', {exact:false}).first()).toBeVisible();const download=page.waitForEvent('download');await page.getByRole('button',{name:'PDF ڈاؤن لوڈ کریں',exact:true}).click();expect((await download).suggestedFilename()).toBe('book-en.pdf');
  await context.clearCookies();await login(context,'articlebuyer');await audit(page,'articles/purchased/00000000-0000-4000-8000-000000000301',320,records);await audit(page,'orders/00000000-0000-4000-8000-000000000302',320,records);await expect(page.getByRole('status')).toContainText('میرے مضامین');await writeFile(`${output}/reader.json`,JSON.stringify(records,null,2));
});
test('Urdu admin sections and Urdu draft creation/preview/publishing',async({page,context})=>{
  test.setTimeout(300000);await mkdir(output,{recursive:true});await login(context,'urduowner');const records=[];
  for(const width of [1440,320])for(const section of ['books','articles','blogs','pages','videos','users','orders','enquiries'])await audit(page,`admin?section=${section}`,width,records);
  await page.goto('/ur/admin?section=blogs');await page.locator('[name=slug]').fill('urdu-browser-check');await page.getByRole('textbox',{name:'عنوان',exact:true}).fill('اردو جانچ کا مسودہ');await page.getByRole('textbox',{name:'تحریر / اقتباس',exact:true}).fill('یہ صرف علیحدہ جانچ کے لیے اردو میں لکھی گئی تحریر ہے۔');await page.getByRole('textbox',{name:'آڈیو کا لنک',exact:true}).fill('https://example.com/qa-urdu.mp3');await page.getByRole('button',{name:'مسودہ محفوظ کریں',exact:true}).click();await expect(page.getByRole('status').first()).toContainText('مسودہ محفوظ ہو گیا');
  await page.getByRole('button',{name:'پیش منظر',exact:true}).click();await expect(page.locator('.preview-dialog[open]')).toContainText('اردو جانچ کا مسودہ');await expect(page.locator('.preview-dialog[open]')).not.toContainText('PREVIEW');await page.getByRole('button',{name:'پیش منظر بند کریں',exact:true}).click();await page.getByRole('button',{name:'محفوظ مسودہ شائع کریں',exact:true}).click();await expect(page.getByRole('status').first()).toContainText('شائع ہو گیا');await page.goto('/ur/blogs/urdu-browser-check');await expect(page.locator('h1')).toHaveText('اردو جانچ کا مسودہ');await expect(page.locator('.reading-body')).toHaveAttribute('dir','rtl');await writeFile(`${output}/admin.json`,JSON.stringify(records,null,2));
});
test('Urdu search/category flow, language switch, localized errors and original-language fallback',async({page})=>{
  await page.goto('/ur/');await page.getByRole('link',{name:'اپنا اکاؤنٹ بنائیں',exact:true}).click();await expect(page).toHaveURL('/ur/sign-up');await expect(page.locator('.auth-card h2')).toHaveText('اپنا اکاؤنٹ بنائیں');
  await page.goto('/ur/books');await page.getByRole('button',{name:'سفرنامے',exact:true}).click();await expect(page).toHaveURL(/category=Travel/);await expect(page.locator('.catalogue-book')).toHaveCount(1);await expect(page.locator('.catalogue-book')).toContainText('جانچ کا نسخہ 2');
  await page.getByRole('button',{name:'English',exact:true}).click();await expect(page).toHaveURL(/\/en\/books\?category=Travel/);await expect(page.locator('html')).toHaveAttribute('dir','ltr');
  await page.goto('/ur/sign-in');await page.locator('form.stack-form').first().locator('[name=email]').fill('missing@qa.example');await page.locator('[name=password]').fill('invalid-password');await page.locator('form.stack-form').first().getByRole('button',{name:'سائن اِن',exact:true}).click();await expect(page.getByRole('alert')).toHaveText('ای میل یا پاس ورڈ درست نہیں۔');
  await page.route('**/api/v1/content/blogs/qa-blog',async route=>{const response=await route.fetch(),data=await response.json();delete data.item.translations.ur;await route.fulfill({json:data});});
  await page.goto('/ur/blogs/qa-blog');await expect(page.getByRole('status')).toContainText('ترجمہ ابھی دستیاب نہیں');await expect(page.locator('h1')).toHaveAttribute('lang','en');await expect(page.locator('.reading-body')).toHaveAttribute('dir','ltr');
});
