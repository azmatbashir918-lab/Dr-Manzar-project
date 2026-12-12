import {test,expect} from '@playwright/test';
test('terminology, unchanged routes and language switching at desktop tablet and mobile widths',async({page},testInfo)=>{
  await page.route('**/api/v1/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const payload=path.endsWith('/health')?{status:'ok'}:path.endsWith('/pages/about')?{item:{id:'about-fixture',translations:{en:{title:'Biography',summary:'Local terminology fixture'},ur:{title:'سوانح',summary:'مقامی جانچ'}}}}:{items:[]};
    await route.fulfill({status:path.endsWith('/auth/me')?401:200,json:path.endsWith('/auth/me')?{error:{message:'Sign in required'}}:payload});
  });
  const labels={ur:{blogs:'برقی صحافت',videos:'متحرک تصاویر',about:'تعارفِ مصنف'},en:{blogs:'Blogs',videos:'Travelogues',about:'About'}};
  for(const width of [1600,1280,1024,768,390,320])for(const lang of ['en','ur']){
    await page.setViewportSize({width,height:900});await page.goto(`/${lang}`);await page.waitForLoadState('networkidle');
    await expect(page.locator('html')).toHaveAttribute('dir',lang==='ur'?'rtl':'ltr');
    const menu=page.getByRole('button',{name:lang==='ur'?'مینو کھولیں':'Toggle navigation',exact:true});if(await menu.isVisible())await menu.click();
    const nav=page.locator('#main-navigation');await expect(nav).toBeVisible();
    for(const [route,label]of Object.entries(labels[lang])){
      const link=nav.locator(`a[href="/${lang}/${route}"]`);await expect(link).toHaveText(label);await expect(link).toBeVisible();
      const box=await link.boundingBox();expect(box.x).toBeGreaterThanOrEqual(-1);expect(box.x+box.width).toBeLessThanOrEqual(width+1);
      expect(await link.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    }
    const boxes=await nav.locator('a').evaluateAll(elements=>elements.map(el=>{const b=el.getBoundingClientRect();return{x:b.x,y:b.y,right:b.right,bottom:b.bottom};}));
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)expect(Math.min(boxes[i].right,boxes[j].right)-Math.max(boxes[i].x,boxes[j].x)>1&&Math.min(boxes[i].bottom,boxes[j].bottom)-Math.max(boxes[i].y,boxes[j].y)>1).toBe(false);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    if([1600,768,390].includes(width))await page.screenshot({path:testInfo.outputPath(`${lang}-${width}.png`)});
    if(!(await menu.isVisible())){
      const overlap=await page.locator('.site-header').evaluate(header=>{const parts=[header.querySelector('.wordmark'),header.querySelector('.main-nav'),header.querySelector('.header-actions')].map(el=>el.getBoundingClientRect());return parts.some((a,i)=>parts.some((b,j)=>i<j&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));});
      expect(overlap).toBe(false);
    }
  }
  for(const lang of ['en','ur'])for(const route of ['blogs','videos','about']){
    await page.goto(`/${lang}/${route}`);await page.waitForLoadState('networkidle');
    const term=route==='about'&&lang==='en'?'About the Author':labels[lang][route];
    await expect(page.locator('h1').first()).toContainText(term);await expect(page).toHaveTitle(new RegExp(term));
    if(route!=='blogs')await expect(page.locator(`.footer-links a[href="/${lang}/${route}"]`)).toContainText(new RegExp(term,'i'));
    await page.reload();await expect(page.locator('h1').first()).toContainText(term);
  }
  await page.goto('/ur/blogs?q=test');await page.locator('.language-switch').click();await expect(page).toHaveURL('/en/blogs?q=test');await page.locator('.language-switch').click();await expect(page).toHaveURL('/ur/blogs?q=test');
});
