import {test,expect} from '@playwright/test';
const id='00000000-0000-4000-8000-000000000301';
async function login(context,role){expect((await context.request.post('/api/v1/auth/login',{data:{email:`${role}@qa.example`,password:'isolated-qa-password-123'}})).status()).toBe(200);}

test('paid membership opens bilingual article text and narration without claiming a purchase',async({page,context})=>{
  await login(context,'memberreader');
  const status=await(await context.request.get('/api/v1/memberships/me')).json();expect(status.active).toBe(true);expect(status.checkoutEnabled).toBe(false);
  expect((await(await context.request.get(`/api/v1/articles/${id}/access`)).json())).toEqual({owned:false,canRead:true,accessSource:'membership'});
  for(const lang of ['en','ur']){
    await page.goto(`/${lang}/articles/qa-paid-article`);await expect(page.locator('.reading-body')).toContainText('PAID_PRIVATE_BODY_QA '+lang);await expect(page.getByRole('status')).toContainText(lang==='en'?'Included with your membership.':'آپ کی رکنیت میں شامل ہے۔');await expect(page.locator('.purchase')).toHaveCount(0);
    await page.getByRole('button',{name:lang==='en'?'Listen to this page':'آڈیو سنیں',exact:true}).click();await expect(page.locator('audio')).toHaveAttribute('src',`/api/v1/articles/${id}/narration/${lang}`);
    expect((await context.request.get(`/api/v1/articles/${id}/narration/${lang}`,{headers:{Range:'bytes=0-15'}})).status()).toBe(206);
  }
  expect((await(await context.request.get('/api/v1/articles/purchases')).json()).items).toEqual([]);
  expect((await(await context.request.get('/api/v1/library')).json()).items).toEqual([]);
});

test('expired membership keeps the article locked and preserves individual checkout',async({page,context})=>{
  await login(context,'expiredmember');expect((await(await context.request.get('/api/v1/memberships/me')).json()).active).toBe(false);
  await page.goto('/en/articles/qa-paid-article');await expect(page.locator('.reading-body')).toContainText('Public article preview.');await expect(page.locator('main')).not.toContainText('PAID_PRIVATE_BODY_QA');await expect(page.getByRole('button',{name:'Buy article - test checkout',exact:true})).toBeEnabled();
  expect((await context.request.get(`/api/v1/articles/${id}/read`)).status()).toBe(403);expect((await context.request.get(`/api/v1/articles/${id}/narration/en`)).status()).toBe(403);
});
