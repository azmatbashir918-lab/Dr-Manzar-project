import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir} from 'node:fs/promises';
import {totp} from '../../../backend/src/totp.js';
const password='isolated-qa-password-123',output='../output/admin-portal';
async function primary(page,email){await page.getByLabel('Email address',{exact:true}).first().fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Secure Sign In',exact:true}).click();}
async function apiLogin(context,role='reader'){
  let response=await context.request.post('/api/v1/auth/login',{data:{email:`${role}@qa.example`,password}}),data=await response.json();
  if(response.status()===202){const {challenge}=data,setup=await(await context.request.post('/api/v1/auth/mfa/setup',{data:{challenge}})).json();response=await context.request.post('/api/v1/auth/mfa/verify',{data:{challenge,code:totp(setup.secret)}});data=await response.json();}
  expect(response.status()).toBe(200);return data;
}
test('guest admin login is distinct, accessible, has recovery and no registration',async({page})=>{
  await page.goto('/admin/login?lang=en');await expect(page.locator('h1')).toContainText('Admin Control Center');await expect(page.locator('.site-header')).toHaveCount(0);await expect(page.getByRole('button',{name:'Secure Sign In'})).toBeVisible();await expect(page.getByRole('link',{name:'Create an account'})).toHaveCount(0);
  const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(audit.violations).toEqual([]);
  await expect(page.locator('.admin-portal')).toHaveCSS('background-image',/library-hero/);await expect(page.locator('.portal-login-heading')).toHaveCSS('color','rgb(245, 217, 158)');
  await mkdir(output,{recursive:true});await page.screenshot({path:`${output}/admin-login.png`,fullPage:true});
  await page.getByRole('link',{name:'Forgot password?'}).click();await expect(page).toHaveURL('/admin/forgot-password?lang=en');
  await page.getByLabel('Email address',{exact:true}).fill('missing@qa.example');await page.getByRole('button',{name:'Send reset code'}).click();await expect(page).toHaveURL('/admin/reset-password?lang=en');await expect(page.getByLabel('Six-digit email code')).toBeVisible();
  await page.goto('/en');await expect(page.locator('a[href*="/admin"]')).toHaveCount(0);
});
test('guest dashboard and legacy admin bookmarks redirect to dedicated sign in',async({page,context})=>{
  await page.goto('/admin/dashboard');await expect(page).toHaveURL(/\/admin\/login\?lang=en$/);await page.reload();await expect(page.getByRole('button',{name:'Secure Sign In'})).toBeVisible();
  await page.goto('/en/admin?section=books');await expect(page).toHaveURL('/admin/login?lang=en');
  for(const endpoint of ['/admin/session','/admin/content/books','/admin/users','/admin/orders']){const response=await context.request.get('/api/v1'+endpoint);expect(response.status()).toBe(401);expect(response.headers()['cache-control']).toContain('no-store');}
});
test('reader cannot authenticate through admin login or access management',async({page,context})=>{
  await page.goto('/admin/login?lang=en');await primary(page,'reader@qa.example');await expect(page.getByRole('alert')).toContainText('Administrator access required');expect((await context.request.get('/api/v1/auth/me')).status()).toBe(401);
  await page.getByRole('link',{name:'Go to reader login'}).click();await expect(page).toHaveURL('/en/sign-in');
  await apiLogin(context);await page.goto('/admin/dashboard');await expect(page.locator('h1')).toHaveText('Administrator access required');await expect(page.locator('.admin-main')).toHaveCount(0);expect((await context.request.get('/api/v1/admin/content/books')).status()).toBe(403);
  await page.goto('/en/account');await expect(page.getByRole('link',{name:'Back to Admin'})).toHaveCount(0);await page.getByRole('button',{name:'Open account menu'}).click();await expect(page.locator('#account-shortcuts')).not.toContainText('Manage books');
});
test('administrator login MFA, refresh, public switching and logout share one secure session',async({page,context})=>{
  await page.goto('/admin/login?lang=en');await primary(page,'portalowner@qa.example');await expect(page.locator('.secret-key')).toBeVisible();const secret=await page.locator('.secret-key').textContent();await page.getByLabel('Authenticator or recovery code').fill(totp(secret));await page.getByRole('button',{name:'Verify & continue'}).click();await expect(page.locator('.recovery-codes code')).toHaveCount(10);await page.getByRole('button',{name:'I have saved my codes'}).click();
  await expect(page).toHaveURL('/admin/dashboard?lang=en');await expect(page.locator('.admin-mode')).toHaveText('Admin Mode');await expect(page.locator('.admin-main')).toBeVisible();await expect(page.locator('.site-header')).toHaveCount(0);
  await page.reload();await expect(page.locator('.admin-main')).toBeVisible();
  await page.getByRole('button',{name:'Articles',exact:true}).click();await expect(page).toHaveURL(/section=articles/);await expect(page.locator('form.editor')).toBeVisible();
  await page.locator('[name=slug]').fill('unsaved-admin-draft');const checked=page.waitForResponse('**/api/v1/admin/session');await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await checked;await expect(page.locator('[name=slug]')).toHaveValue('unsaved-admin-draft');
  await page.getByRole('link',{name:'Administrator profile',exact:true}).first().click();await expect(page.locator('h1')).toHaveText('Administrator profile');await expect(page.locator('main')).toContainText('portalowner@qa.example');
  await page.getByRole('link',{name:'Settings',exact:true}).first().click();await expect(page.locator('#account-security')).toBeVisible();
  await page.getByRole('link',{name:'View Website',exact:true}).click();await expect(page).toHaveURL('/en');await expect(page.locator('.site-header')).toBeVisible();await page.getByRole('link',{name:'Back to Admin',exact:true}).click();await expect(page).toHaveURL('/admin/dashboard?lang=en');await expect(page.locator('.admin-main')).toBeVisible();
  await page.screenshot({path:`${output}/admin-dashboard.png`,fullPage:true});
  await page.getByRole('button',{name:'Logout',exact:true}).click();await expect(page).toHaveURL('/admin/login?lang=en');expect((await context.request.get('/api/v1/admin/session')).status()).toBe(401);
  await page.goBack();await expect(page.locator('.admin-main')).toHaveCount(0);await page.goto('/admin/dashboard');await expect(page).toHaveURL('/admin/login?lang=en');
});
test('reader login aliases and logout keep private reader content protected',async({page,context})=>{
  await page.goto('/login');await expect(page).toHaveURL('/en/login');await expect(page.getByRole('link',{name:'Create an account',exact:true})).toBeVisible();await page.getByLabel('Email address',{exact:true}).first().fill('reader@qa.example');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL('/en/account');
  await page.goto('/account?tab=orders');await expect(page).toHaveURL('/en/account?tab=orders');await page.reload();await expect(page.locator('.reader-heading')).toBeVisible();await page.getByRole('button',{name:'Open account menu'}).click();await Promise.all([page.waitForResponse(r=>r.url().endsWith('/auth/logout')&&r.request().method()==='POST'),page.locator('#account-shortcuts').getByRole('button',{name:'Sign out',exact:true}).click()]);expect((await context.request.get('/api/v1/orders')).status()).toBe(401);await page.goto('/account');await expect(page).toHaveURL(/\/en\/sign-in\?next=/);
});
test('expired server session clears the administrator workspace on the next API check',async({page,context})=>{
  const session=await apiLogin(context,'portaleditor');await page.goto('/admin/dashboard?lang=en');await expect(page.locator('.admin-main')).toBeVisible();expect((await context.request.get('/api/v1/admin/users')).status()).toBe(403);
  expect((await context.request.post('/api/v1/auth/logout',{headers:{'X-CSRF-Token':session.csrfToken}})).status()).toBe(204);
  await page.getByRole('button',{name:'Articles',exact:true}).click();await expect(page).toHaveURL('/admin/login?lang=en');await expect(page.locator('form.editor')).toHaveCount(0);
});
test('Urdu admin portal keeps language and remains readable on phones',async({page,context})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/admin/login?lang=ur');await expect(page.locator('html')).toHaveAttribute('dir','rtl');await expect(page.getByRole('button',{name:'محفوظ سائن اِن',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`${output}/admin-login-urdu.png`,fullPage:true});
  await apiLogin(context,'portalurdu');await page.goto('/admin/dashboard?lang=ur');await expect(page.locator('.admin-main')).toBeVisible();await page.getByRole('button',{name:'مضامین',exact:true}).click();await expect(page).toHaveURL(/lang=ur/);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.getByRole('link',{name:'ویب سائٹ دیکھیں',exact:true}).click();await expect(page).toHaveURL('/ur');await expect(page.locator('.language-switch')).toHaveText('English');
});

