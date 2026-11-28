import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
const output='../output/sunlit/screenshots';
test('sunlit homepage follows the reference order and displays real API totals',async({page})=>{
  await page.goto('/en');await expect(page.locator('.loading')).toHaveCount(0);await expect(page.locator('body')).toHaveCSS('background-color','rgb(255, 244, 226)');
  const order=await page.locator('main>section').evaluateAll(nodes=>nodes.map(node=>node.id||node.className));
  expect(order[0]).toContain('library-hero');expect(order[1]).toContain('library-statistics');expect(order[2]).toBe('featured-books');expect(order[3]).toContain('author-introduction');
  const totals=[];for(const kind of ['books','articles','videos']){const response=await page.request.get(`/api/v1/content/${kind}?limit=1`);expect(response.status()).toBe(200);totals.push(String((await response.json()).total));}
  await expect(page.locator('.stat-value')).toHaveText(totals);await expect(page.locator('.community-stat')).toContainText('Join the reader community');await expect(page.locator('.library-statistics')).not.toContainText('200+');
  await expect(page.locator('.featured-carousel .catalogue-book')).toHaveCount(3);await expect(page.locator('.site-header')).toHaveCSS('position','sticky');await expect(page.locator('.hero-content h1')).toHaveText('Dr/Surgeon Manzar Ul Haque');
  await mkdir(output,{recursive:true});await page.screenshot({path:`${output}/home-desktop.png`,fullPage:true});await page.screenshot({path:`${output}/home-desktop-fold.png`});
});
test('bookshelf arrows, indicators, keyboard and real book links work in both directions',async({page})=>{
  // Extend only this isolated API response to exercise more than one desktop shelf page.
  await page.route('**/api/v1/content/books?featured=true&limit=12',async route=>{const response=await route.fetch(),data=await response.json();data.items=Array.from({length:8},(_,index)=>({...data.items[index%data.items.length],id:`carousel-fixture-${index}`}));await route.fulfill({json:data});});
  for(const lang of ['en','ur']){
    await page.goto(`/${lang}/`);await expect(page.locator('.featured-carousel .catalogue-book')).toHaveCount(8);const track=page.locator('.featured-carousel'),next=page.locator('.carousel-next'),previous=page.locator('.carousel-previous');
    await expect(previous).toBeDisabled();await expect(next).toBeEnabled();await next.click();await expect(previous).toBeEnabled();expect(await track.evaluate(el=>Math.abs(el.scrollLeft))).toBeGreaterThan(10);await expect(page.locator('.carousel-indicators button').last()).toHaveAttribute('aria-current','true');await previous.click();await expect(previous).toBeDisabled();
    await track.focus();await page.keyboard.press(lang==='ur'?'ArrowLeft':'ArrowRight');await expect(previous).toBeEnabled();await page.locator('.carousel-indicators button').first().click();await expect(previous).toBeDisabled();
    await track.locator('.book-cover-link').first().click();await expect(page).toHaveURL(new RegExp(`/${lang}/books/qa-edition-`));
  }
});
test('major warm compositions remain readable in English/Urdu across screen sizes',async({page})=>{
  test.setTimeout(240000);await mkdir(output,{recursive:true});const errors=[];page.on('pageerror',error=>errors.push(error.message));
  for(const lang of ['en','ur'])for(const width of [320,768,1440])for(const route of ['','books','articles','blogs','about','contact']){
    await page.setViewportSize({width,height:900});await page.goto(`/${lang}/${route}`);await expect(page.locator('.loading')).toHaveCount(0);await page.evaluate(()=>document.fonts.ready);await expect(page.locator('html')).toHaveAttribute('dir',lang==='ur'?'rtl':'ltr');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${lang}/${route}/${width}`).toBe(true);await page.screenshot({path:`${output}/${lang}-${width}-${route||'home'}.png`,fullPage:true});
  }
  expect(errors).toEqual([]);
});
test('language choice survives refresh and returning to the root address',async({page})=>{
  await page.goto('/en/books');await page.getByRole('button',{name:'اردو',exact:true}).click();await expect(page).toHaveURL(/\/ur\/books$/);await page.reload();await expect(page.locator('html')).toHaveAttribute('lang','ur');await page.goto('/');await expect(page).toHaveURL(/\/ur$/);
  await page.goto('/en');await expect(page.locator('html')).toHaveAttribute('lang','en');await page.goto('/');await expect(page).toHaveURL(/\/en$/);
});


