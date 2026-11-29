import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';

test('ornate styling applies to English while Urdu layout and typography stay unchanged',async({page})=>{
  await mkdir('../output/english-ornate',{recursive:true});
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:1000});
    await page.goto('/en');await expect(page.locator('.loading')).toHaveCount(0);await page.evaluate(()=>document.fonts.ready);
    await expect(page.locator('.site-shell')).toHaveCSS('background-image',width>=1100?/parchment-garden/:/library-hero/);
    await expect(page.locator('.library-hero')).toHaveCSS('background-image',/reference-library/);
    await page.screenshot({path:`../output/english-ornate/en-${width}-home.png`,fullPage:true});
    for(const path of ['/ur','/ur/books','/ur/sign-in']){
      await page.goto(path);await expect(page.locator('.loading')).toHaveCount(0);await page.evaluate(()=>document.fonts.ready);
      const comparison=await page.evaluate(()=>{
        const sheets=[...document.styleSheets].filter(sheet=>sheet.ownerNode?.getAttribute('data-vite-dev-id')?.includes('english-ornate.css'));
        const selectors=['.site-shell','.site-header','.main-nav','.wordmark','.library-hero','.hero-content h1','.library-statistics','.literary-section','.section-heading h2','.scene-heading','.catalogue-section','.auth-section','.auth-card','.site-footer'];
        const snapshot=()=>selectors.flatMap(selector=>[...document.querySelectorAll(selector)].map(el=>{const css=getComputedStyle(el),rect=el.getBoundingClientRect();return {selector,font:css.fontFamily,size:css.fontSize,background:css.backgroundImage,color:css.color,border:css.border,padding:css.padding,position:css.position,width:rect.width,height:rect.height};}));
        const before=snapshot();for(const sheet of sheets)sheet.disabled=true;const without=snapshot();for(const sheet of sheets)sheet.disabled=false;return {count:sheets.length,before,without};
      });
      expect(comparison.count).toBeGreaterThan(0);expect(comparison.before).toEqual(comparison.without);
      await expect(page.locator('.site-shell')).not.toHaveCSS('background-image',/library-hero/);
    }
  }
});
