import {test,expect} from '@playwright/test';

test('English scenery loads at full opacity without scene overlays, with separate readable panels',async({page})=>{
  for(const path of ['','books','articles','blogs','videos','about','contact','books/qa-edition-1','articles/qa-paid-article','blogs/qa-blog','videos/qa-video','pages/privacy','sign-in','sign-up','forgot-password','verify-email','reset-password','missing']){
    await page.goto(`/en/${path}`);await expect(page.locator('.loading')).toHaveCount(0);
    const scenes=await page.locator('.english-library,.library-hero,.scene-heading,.about-scene').evaluateAll(nodes=>nodes.map(el=>{const s=getComputedStyle(el);return {image:s.backgroundImage,size:s.backgroundSize,opacity:s.opacity,filter:s.filter,overlay:getComputedStyle(el,'::before').backgroundImage};}));
    for(const scene of scenes){expect(scene.opacity).toBe('1');expect(scene.filter).toBe('none');expect(scene.size).toBe('cover');expect(scene.image).toContain('url(');expect(scene.image).not.toContain('gradient');expect(scene.overlay).not.toContain('gradient');const url=scene.image.match(/url\("?([^"\)]+)/)[1];expect((await page.request.get(url)).ok()).toBe(true);}
    // The approved homepage integrates its copy into the clear library scenery.
    if(path===''){
      await expect(page.locator('.hero-copy')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
      await expect(page.locator('.hero-copy')).toHaveCSS('opacity','1');
      await expect(page.locator('.hero-copy h1')).toBeVisible();
    }
    for(const panel of await page.locator('.scene-heading-copy,.reading-header,.auth-card').all())await expect(panel).toHaveCSS('background-color','rgb(247, 232, 201)');
  }
});

test('public redesign stylesheet has no effect on Urdu or administrator pages',async({page})=>{
  for(const path of ['/ur','/ur/books','/ur/sign-in','/admin/login?lang=en']){
    await page.goto(path);await expect(page.locator('.loading')).toHaveCount(0);await page.evaluate(()=>document.fonts.ready);
    const comparison=await page.evaluate(()=>{const sheet=[...document.styleSheets].find(s=>s.ownerNode?.getAttribute('data-vite-dev-id')?.endsWith('/english-public.css'));const snapshot=()=>[...document.querySelectorAll('.site-shell,.site-header,main,.auth-card,.site-footer')].map(el=>{const s=getComputedStyle(el);return [s.backgroundImage,s.color,s.fontFamily,s.padding,s.opacity,s.filter,el.getBoundingClientRect().width]});const before=snapshot();sheet.disabled=true;const after=snapshot();sheet.disabled=false;return {before,after}});
    expect(comparison.before).toEqual(comparison.after);await expect(page.locator('.english-library')).toHaveCount(0);
  }
});
