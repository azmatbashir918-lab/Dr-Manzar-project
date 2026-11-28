import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {totp} from '../../../backend/src/totp.js';
test('WCAG accessibility audit across public, reader and staff surfaces',async({page,context})=>{
  test.setTimeout(420000);const findings=[];
  async function scan(path){
    let result;
    for(let attempt=0;attempt<2;attempt++){
      await page.goto(path,{waitUntil:'networkidle'});
      await expect(page.locator('main')).toBeVisible();
      await page.locator('main .loading').first().waitFor({state:'hidden'}).catch(()=>{});
      try{result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']).analyze();break;}
      catch(error){if(attempt||!error.message.includes('Execution context was destroyed'))throw error;}
    }
    findings.push({path,violations:result.violations.map(v=>({id:v.id,impact:v.impact,description:v.description,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))});
    await mkdir('../output/qa',{recursive:true});await writeFile('../output/qa/accessibility.json',JSON.stringify(findings,null,2));
    console.log(`Accessibility scanned: ${path}`);
  }
  for(const path of ['/en','/en/books','/en/articles','/en/blogs','/en/about','/en/contact','/en/sign-in','/en/sign-up','/en/verify-email','/en/reset-password','/ur/books','/ur/sign-in'])await scan(path);
  for(const route of ['','articles','articles/qa-article','articles/qa-paid-article','blogs','videos','about','contact','sign-up','forgot-password','verify-email','reset-password','pages/privacy'])await scan('/ur/'+route);
  const signed=await context.request.post('/api/v1/auth/login',{data:{email:'reader@qa.example',password:'isolated-qa-password-123'}});expect(signed.status()).toBe(200);
  for(const tab of ['overview','books','library','orders','profile','security'])await scan('/en/account?tab='+tab);await scan('/en/library');await scan('/en/orders/00000000-0000-4000-8000-000000000201');
  for(const tab of ['overview','books','library','articles','orders','profile','security'])await scan('/ur/account?tab='+tab);await scan('/ur/library');await scan('/ur/orders/00000000-0000-4000-8000-000000000201');
  await context.clearCookies();const challenge=await (await context.request.post('/api/v1/auth/login',{data:{email:'auditowner@qa.example',password:'isolated-qa-password-123'}})).json();const setup=await(await context.request.post('/api/v1/auth/mfa/setup',{data:{challenge:challenge.challenge}})).json();expect((await context.request.post('/api/v1/auth/mfa/verify',{data:{challenge:challenge.challenge,code:totp(setup.secret)}})).status()).toBe(200);
  for(const section of ['books','blogs','users'])await scan('/en/admin?section='+section);
  for(const section of ['books','articles','blogs','pages','videos','users','orders','enquiries'])await scan('/ur/admin?section='+section);
  await mkdir('../output/qa',{recursive:true});await writeFile('../output/qa/accessibility.json',JSON.stringify(findings,null,2));
  expect(findings.flatMap(f=>f.violations.map(v=>({path:f.path,id:v.id,nodes:v.nodes.map(n=>n.target)})))).toEqual([]);
});
