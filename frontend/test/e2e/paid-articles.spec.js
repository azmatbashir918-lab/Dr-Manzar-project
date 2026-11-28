import {test,expect} from '@playwright/test';
import {totp} from '../../../backend/src/totp.js';
const id='00000000-0000-4000-8000-000000000301';
async function login(context,role){
  const result=await context.request.post('/api/v1/auth/login',{data:{email:`${role}@qa.example`,password:'isolated-qa-password-123'}});expect([200,202]).toContain(result.status());
  if(result.status()===202){const {challenge}=await result.json(),setup=await(await context.request.post('/api/v1/auth/mfa/setup',{data:{challenge}})).json();expect((await context.request.post('/api/v1/auth/mfa/verify',{data:{challenge,code:totp(setup.secret)}})).status()).toBe(200);}
}
test('paid article preview, guest sign-in and separate article Checkout do not leak the full text',async({page,context})=>{
  await page.goto('/en/articles/qa-paid-article');await expect(page.locator('.reading-body')).toContainText('Public article preview.');await expect(page.locator('main')).not.toContainText('PAID_PRIVATE_BODY_QA');await expect(page.locator('audio')).toHaveCount(0);
  await page.getByRole('button',{name:'Sign in to buy',exact:true}).click();await expect(page).toHaveURL(/sign-in\?next=%2Fen%2Farticles%2Fqa-paid-article/);
  await login(context,'reader');await page.goto('/en/articles/qa-paid-article');await expect(page.getByRole('button',{name:'Buy article - test checkout',exact:true})).toBeEnabled();
  await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Isolated test Checkout</h1>'}));
  const request=page.waitForRequest(r=>r.url().endsWith('/payments/checkout')&&r.method()==='POST');await page.getByRole('button',{name:'Buy article - test checkout',exact:true}).click();expect((await request).postDataJSON().articleId).toBe(id);await expect(page).toHaveURL('https://checkout.stripe.com/isolated-qa-fixture');
});
test('paid reader opens My Articles and streams protected narration in English and Urdu',async({page,context})=>{
  await login(context,'articlebuyer');await page.goto('/en/account?tab=articles');await expect(page.locator('main')).toContainText('QA paid article');await page.locator('main').getByRole('link',{name:'Read & listen',exact:true}).click();await expect(page.locator('.reading-body')).toContainText('PAID_PRIVATE_BODY_QA en');await page.getByRole('button',{name:'Listen to this page',exact:true}).click();
  await expect(page.locator('audio')).toHaveAttribute('src',`/api/v1/articles/${id}/narration/en`);const audio=await context.request.get(`/api/v1/articles/${id}/narration/en`,{headers:{Range:'bytes=0-15'}});expect(audio.status()).toBe(206);
  await page.goto(`/ur/articles/purchased/${id}`);await expect(page.locator('.reading-body')).toContainText('PAID_PRIVATE_BODY_QA ur');await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await page.screenshot({path:'../output/redesign/screenshots/paid-article-urdu.png',fullPage:true});
});
test('admin can configure paid article pricing, public preview and private narration uploads',async({page,context})=>{
  await login(context,'articleowner');await page.goto('/en/admin?section=articles');await expect(page.getByRole('checkbox',{name:'Paid article — one-time purchase'})).toBeChecked();await expect(page.getByRole('spinbutton',{name:'Article price in minor units (500 = 5.00)'})).toBeVisible();await expect(page.getByRole('textbox',{name:'Public preview (visible before purchase)'})).toBeVisible();await expect(page.getByRole('textbox',{name:'Audio URL',exact:true})).toHaveAttribute('readonly','');
  await expect(page.locator('main')).toContainText('Private narration: staff preview and paid readers only.');await page.screenshot({path:'../output/redesign/screenshots/admin-paid-article.png',fullPage:true});
  const wav=Buffer.alloc(44+32000);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40);
  const uploaded=page.waitForResponse(r=>r.url().includes('/admin/uploads/article-narration/en'));
  await page.locator('input[type=file][accept=".mp3,.wav,.m4a"]').setInputFiles({name:'narration.wav',mimeType:'audio/wav',buffer:wav});const response=await uploaded;expect(response.status()).toBe(201);const file=await response.json();expect((await context.request.get(file.audio.url)).status()).toBe(404);
  await page.locator('[name=slug]').fill('qa-new-paid-admin');await page.getByRole('textbox',{name:'Title',exact:true}).fill('QA admin paid article');await page.getByRole('textbox',{name:'Full article text (protected)',exact:true}).fill('ADMIN_PRIVATE_FULL_TEXT');await page.getByRole('textbox',{name:'Public preview (visible before purchase)',exact:true}).fill('Admin public preview');await page.getByRole('spinbutton',{name:'Article price in minor units (500 = 5.00)'}).fill('500');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page.getByRole('status').first()).toContainText('Draft saved');await page.getByRole('button',{name:'Publish saved draft',exact:true}).click();await expect(page.getByRole('status').first()).toContainText('Published');
  const publicArticle=await(await context.request.get('/api/v1/content/articles/qa-new-paid-admin')).json();expect(publicArticle.item.locked).toBe(true);expect(JSON.stringify(publicArticle)).not.toContain('ADMIN_PRIVATE_FULL_TEXT');
});
