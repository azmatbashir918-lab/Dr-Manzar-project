import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {totp} from '../../../backend/src/totp.js';
async function login(context,role='reader'){
  const result=await context.request.post('/api/v1/auth/login',{data:{email:`${role}@qa.example`,password:'isolated-qa-password-123'}});expect([200,202]).toContain(result.status());
  if(result.status()===202){const {challenge}=await result.json(),setup=await(await context.request.post('/api/v1/auth/mfa/setup',{data:{challenge}})).json();expect((await context.request.post('/api/v1/auth/mfa/verify',{data:{challenge,code:totp(setup.secret)}})).status()).toBe(200);}
}
test('visitor icon offers signup/sign-in with return path and keyboard/outside dismissal',async({page})=>{
  await page.goto('/en/books/qa-edition-2');const trigger=page.getByRole('button',{name:'Open account menu',exact:true}),nav=page.getByRole('navigation',{name:'Account shortcuts'});
  await expect(trigger).toBeEnabled();await trigger.focus();await page.keyboard.press('ArrowDown');await expect(nav).toBeVisible();await expect(nav.getByRole('link',{name:'Sign in',exact:true})).toBeFocused();await expect(nav.getByRole('link',{name:'Sign in',exact:true})).toHaveAttribute('href','/en/sign-in?next=%2Fen%2Fbooks%2Fqa-edition-2');await expect(nav.getByRole('link',{name:'Create an account'})).toBeVisible();
  await page.keyboard.press('Escape');await expect(nav).toBeHidden();await expect(trigger).toBeFocused();await trigger.click();await page.locator('main h1').click();await expect(nav).toBeHidden();
  await trigger.click();await nav.getByRole('link',{name:'Create an account'}).click();await expect(page).toHaveURL(/sign-up\?next=/);await expect(trigger).toHaveAttribute('aria-expanded','false');
});
test('reader shortcuts navigate and failed sign-out can be retried safely',async({page,context})=>{
  await login(context);await page.goto('/en/account');const trigger=page.getByRole('button',{name:'Open account menu'}),nav=page.getByRole('navigation',{name:'Account shortcuts'});await trigger.click();
  for(const label of ['Profile & settings','My Library','My Articles','My orders'])await expect(nav.getByRole('link',{name:label,exact:true})).toBeVisible();await expect(nav.getByRole('link',{name:'Admin dashboard'})).toHaveCount(0);
  await nav.getByRole('link',{name:'Profile & settings',exact:true}).click();await expect(page).toHaveURL('/en/account?tab=profile');await expect(trigger).toHaveAttribute('aria-expanded','false');
  await trigger.click();await page.route('**/api/v1/auth/logout',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":{"message":"Unavailable"}}'}));await nav.getByRole('button',{name:'Sign out',exact:true}).click();await expect(nav.getByRole('alert')).toContainText('Could not sign out');await expect(nav).toBeVisible();
  await page.unroute('**/api/v1/auth/logout');await nav.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL('/en');await expect(nav).toBeHidden();expect((await context.request.get('/api/v1/auth/me')).status()).toBe(401);
});
test('staff public navigation only offers a return to the dedicated workspace',async({page,context})=>{
  for(const role of ['menuowner','menueditor']){
    await context.clearCookies();await login(context,role);await page.goto('/en');await page.getByRole('button',{name:'Open account menu'}).click();const nav=page.getByRole('navigation',{name:'Account shortcuts'});
    await expect(nav.getByRole('link',{name:/Manage/})).toHaveCount(0);await expect(nav.getByRole('link',{name:'Admin dashboard'})).toHaveCount(0);
    await page.getByRole('link',{name:'Back to Admin',exact:true}).click();await expect(page).toHaveURL('/admin/dashboard?lang=en');await expect(page.locator('.admin-main')).toBeVisible();
  }
});

test('Urdu account menu fits a small phone and opens purchased articles',async({page,context})=>{
  await login(context);await page.setViewportSize({width:320,height:844});await page.goto('/ur/books');const trigger=page.getByRole('button',{name:'اکاؤنٹ مینو کھولیں'});await trigger.click();const nav=page.getByRole('navigation',{name:'اکاؤنٹ کے روابط'});await expect(nav).toBeVisible();const box=await nav.boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(320);
  await mkdir('../output/redesign/screenshots',{recursive:true});await page.screenshot({path:'../output/redesign/screenshots/account-menu-urdu-phone.png',fullPage:true});await nav.getByRole('link',{name:'میرے مضامین',exact:true}).click();await expect(page).toHaveURL('/ur/account?tab=articles');await expect(trigger).toHaveAttribute('aria-expanded','false');
});
