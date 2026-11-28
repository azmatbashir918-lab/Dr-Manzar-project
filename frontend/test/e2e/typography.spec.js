import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {totp} from '../../../backend/src/totp.js';
const output='../output/readability';
async function login(context,role){
  const first=await context.request.post('/api/v1/auth/login',{data:{email:`${role}@qa.example`,password:'isolated-qa-password-123'}});expect([200,202]).toContain(first.status());
  if(first.status()===202){const {challenge}=await first.json(),setup=await(await context.request.post('/api/v1/auth/mfa/setup',{data:{challenge}})).json();expect((await context.request.post('/api/v1/auth/mfa/verify',{data:{challenge,code:totp(setup.secret)}})).status()).toBe(200);}
}
async function inspect(page,lang,path,width,records,capture=false){
  await page.setViewportSize({width,height:900});await page.goto(`/${lang}/${path}`);await expect(page.locator('.loading')).toHaveCount(0);await page.evaluate(()=>document.fonts.ready);
  const result=await page.evaluate(({lang})=>{
    const minimum=lang==='ur'?16:14,small=[],seen=new Set(),walker=document.createTreeWalker(document.querySelector('.site-shell'),NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode,el=node.parentElement,text=node.textContent.trim();
      if(!text||!el||seen.has(el)||el.closest('svg,[aria-hidden=true],.sr-only,.skip,script,style')||!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue;
      seen.add(el);const style=getComputedStyle(el),size=parseFloat(style.fontSize);
      if(size<minimum-.1)small.push({text:text.slice(0,100),tag:el.tagName,className:el.className,size});
    }
    const bodyTexts=[...document.querySelectorAll('main p:not(.eyebrow),main input:not([type=checkbox]):not([type=file]),main textarea')].filter(el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}));
    const darkFields=[...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select')].filter(el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})).flatMap(el=>{const background=getComputedStyle(el).backgroundColor,channels=background.match(/[\d.]+/g)?.map(Number)||[];return channels.length>=3&&(channels[3]===undefined||channels[3]>.5)&&(channels[0]+channels[1]+channels[2])/3<180?[{name:el.name,background}]:[];});
    return {minimum,small,darkFields,overflow:document.documentElement.scrollWidth>innerWidth+1,bodyMin:Math.min(...bodyTexts.map(el=>parseFloat(getComputedStyle(el).fontSize)))};
  },{lang});
  records.push({lang,path,width,...result});await mkdir(output,{recursive:true});
  if(capture){const name=`${lang}-${width}-${path.replace(/[^a-z0-9-]/gi,'-')||'home'}`;await page.screenshot({path:`${output}/${name}.png`,fullPage:true});await page.screenshot({path:`${output}/${name}-fold.png`});}
  expect.soft(result.overflow,`${lang}/${path} @${width}: overflow`).toBe(false);
  expect.soft(result.small,`${lang}/${path} @${width}: text below ${result.minimum}px`).toEqual([]);
  expect.soft(result.darkFields,`${lang}/${path} @${width}: dark form fields`).toEqual([]);
}
test('public pages have readable English/Urdu text on phones and desktop',async({page})=>{
  test.setTimeout(300000);const records=[];
  try{for(const lang of ['en','ur'])for(const width of [320,1440])for(const path of ['','books','books/qa-edition-2','articles','articles/qa-paid-article','blogs/qa-blog','videos/qa-video','about','contact','pages/privacy','sign-in','sign-up','forgot-password','verify-email','reset-password','library','account','admin','not-a-real-page'])await inspect(page,lang,path,width,records,['','books','contact','sign-up'].includes(path));}
  finally{await mkdir(output,{recursive:true});await writeFile(`${output}/public.json`,JSON.stringify(records,null,2));}
});
test('reader and admin text remains readable with larger labels and controls',async({page,context})=>{
  test.setTimeout(300000);const records=[];
  try{
    await login(context,'reader');for(const lang of ['en','ur'])for(const width of [320,1440])for(const tab of ['overview','books','library','articles','orders','profile','security'])await inspect(page,lang,'account?tab='+tab,width,records,['profile','books'].includes(tab));
    await context.clearCookies();await login(context,'typographyowner');for(const lang of ['en','ur'])for(const width of [320,1440])for(const section of ['books','articles','blogs','pages','videos','users','orders','enquiries'])await inspect(page,lang,'admin?section='+section,width,records,['books','articles'].includes(section));
  }finally{await mkdir(output,{recursive:true});await writeFile(`${output}/accounts.json`,JSON.stringify(records,null,2));}
});
test('larger header, menus and browser zoom remain usable at intermediate widths',async({page})=>{
  for(const lang of ['en','ur'])for(const width of [320,768,1024,1280]){
    await page.setViewportSize({width,height:900});await page.goto(`/${lang}/books`);await expect(page.locator('.loading')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${lang}/${width}`).toBe(true);
    if(width<=1100){await page.locator('.mobile-menu').click();await expect(page.locator('#main-navigation')).toBeVisible();await expect(page.locator('#main-navigation a').first()).toHaveCSS('font-size',lang==='ur'?'18px':'16px');await page.locator('.mobile-menu').click();}
    await page.locator('.account-trigger').click();await expect(page.locator('#account-shortcuts')).toBeVisible();const box=await page.locator('#account-shortcuts').boundingBox();expect(box.x,`${lang}/${width}: menu left edge`).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width+1);await page.keyboard.press('Escape');
  }
  // Increasing the browser's base text size exercises the rem scale without shrinking text to fit.
  await page.setViewportSize({width:768,height:900});await page.goto('/ur/contact');await page.addStyleTag({content:'html{font-size:32px}'});await expect(page.locator('input[name=email]')).toHaveCSS('font-size','36px');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
