import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const password='isolated-flow-password-123';
async function otp(email,purpose){const mailbox=JSON.parse(await readFile('../output/qa/mailbox.json','utf8'));expect(mailbox[email+':'+purpose]).toMatch(/^[0-9]{6}$/);return mailbox[email+':'+purpose];}
test('new reader completes signup, email verification, sign-in, profile, logout and password reset',async({page})=>{
  const email=`flow-${randomUUID()}@qa.example`;
  await page.goto('/en/sign-up?next=%2Fen%2Fbooks%2Fqa-edition-2');
  await page.locator('[name=name]').fill('Flow QA Reader');await page.locator('main [name=email]').first().fill(email);await page.locator('[name=password]').fill(password);await page.locator('[name=confirmPassword]').fill(password);await page.locator('[name=acceptTerms]').check();await page.getByRole('button',{name:'Create account',exact:true}).click();await expect(page).toHaveURL(/verify-email/);
  await page.locator('[name=code]').fill('000000');await page.getByRole('button',{name:'Verify code',exact:true}).click();await expect(page.getByRole('alert')).toBeVisible();
  await page.locator('[name=code]').fill(await otp(email,'verify'));await page.getByRole('button',{name:'Verify code',exact:true}).click();await expect(page.getByRole('status')).toContainText('Email verified');await page.locator('main').getByRole('link',{name:'Sign in',exact:true}).click();
  await page.locator('main [name=email]').first().fill(email);await page.locator('[name=password]').fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL('/en/books/qa-edition-2');
  await page.goto('/en/account?tab=profile');await page.getByRole('textbox',{name:'Name',exact:true}).fill('Updated Flow Reader');await page.getByRole('button',{name:'Save profile',exact:true}).click();await expect(page.locator('h1')).toContainText('Updated Flow Reader');
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL('/en');await expect(page.getByRole('button',{name:'Open account menu',exact:true})).toBeVisible();
  await page.goto('/en/forgot-password?next=%2Fen%2Fbooks%2Fqa-edition-2');await page.locator('main [name=email]').first().fill(email);await page.getByRole('button',{name:'Send reset code',exact:true}).click();await expect(page).toHaveURL(/reset-password/);
  await page.locator('[name=code]').fill(await otp(email,'reset'));await page.getByRole('button',{name:'Verify code',exact:true}).click();await page.locator('[name=password]').fill(password+'-new');await page.locator('[name=confirm]').fill(password+'-new');await page.getByRole('button',{name:'Update password',exact:true}).click();await expect(page.getByRole('status')).toContainText('Password updated');await page.locator('main').getByRole('link',{name:'Sign in',exact:true}).click();
  await page.locator('main [name=email]').first().fill(email);await page.locator('[name=password]').fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Invalid credentials');
  await page.locator('[name=password]').fill(password+'-new');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL('/en/books/qa-edition-2');
});
test('guest library/account/order journeys preserve destinations and never expose order data',async({page})=>{
  for(const route of ['library','account?tab=orders','orders/00000000-0000-4000-8000-000000000201']){
    await page.goto('/en/'+route);
    if(route.startsWith('account')){await expect(page).toHaveURL(/\/en\/sign-in\?next=/);expect(new URL(page.url()).searchParams.get('next')).toBe('/en/'+route);}
    else{const link=page.locator('main').getByRole('link',{name:'Sign in',exact:true});await expect(link).toBeVisible();const href=await link.getAttribute('href');expect(new URL(href,'http://local').searchParams.get('next')).toBe('/en/'+route);}
    await expect(page.locator('main')).not.toContainText('Payment confirmed');
  }
});
test('expired sessions return checkout to sign-in, API errors stay visible and search dialog supports Escape',async({page,context})=>{
  await context.request.post('/api/v1/auth/login',{data:{email:'reader@qa.example',password:'isolated-qa-password-123'}});
  await page.goto('/en/books/qa-edition-2');await expect(page.getByRole('button',{name:'Test checkout',exact:true})).toBeEnabled();await context.clearCookies();await page.getByRole('button',{name:'Test checkout',exact:true}).click();await expect(page).toHaveURL(/sign-in\?next=%2Fen%2Fbooks%2Fqa-edition-2/);
  await page.route('**/api/v1/content/books?**',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Catalogue temporarily unavailable'}})}));await page.goto('/en/books');await expect(page.getByRole('alert')).toContainText('Catalogue temporarily unavailable');await expect(page.locator('main')).not.toContainText('No published work found');await page.unroute('**/api/v1/content/books?**');
  await page.getByRole('button',{name:'Search the library',exact:true}).click();await expect(page.getByRole('dialog',{name:'Search the library'})).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('dialog[open]')).toHaveCount(0);
});
test('audio controls, reading text safety, reduced motion and missing content are clear',async({page})=>{
  await page.goto('/en/articles/qa-article');await page.getByRole('button',{name:'Listen to this page'}).click();await expect(page.locator('audio')).toBeVisible();await page.locator('.audio-controls select').selectOption('1.5');expect(await page.locator('audio').evaluate(el=>el.playbackRate)).toBe(1.5);
  expect(await page.locator('.calligraphy-atmosphere').count()).toBe(0);await expect(page.locator('.reading-body')).toBeVisible();
  await page.goto('/en/books/no-such-book');await expect(page.getByRole('alert')).toContainText('Content not found');await expect(page.locator('main a.back-link')).toBeVisible();
  await page.goto('/en');expect(await page.locator('.calligraphy-atmosphere span').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
});
