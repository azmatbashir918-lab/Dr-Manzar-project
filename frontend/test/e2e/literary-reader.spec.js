import {test,expect} from '@playwright/test';

test('Urdu reader sizing, progress, preferences and focus',async({page})=>{
  await page.route('**/api/v1/content/articles/qa-article',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    data.item.translations.ur={title:'کتاب اور قاری',summary:'مطالعے کی عادت اور کتابوں سے دوستی',body:Array.from({length:22},(_,i)=>i+'۔ ایک اچھی کتاب اپنے قاری کو سوچنے اور سوال کرنے کی دعوت دیتی ہے۔').join('\n\n')};
    await route.fulfill({response,json:data});
  });
  await page.goto('/ur/articles/qa-article');
  const para=page.locator('#para-0');
  await expect(para).toHaveCSS('font-size','24px');
  const button=name=>page.getByRole('button',{name,exact:true});
  for(const width of [1440,768,320]){
    await page.setViewportSize({width,height:800});
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:'../output/majlis-'+width+'.png'});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await button('محفوظ کریں').click();
  await button('ترتیبات').click();
  await button('حروف بڑے کریں').click();
  await expect(para).toHaveCSS('font-size','26px');
  await page.getByLabel('پس منظر',{exact:true}).selectOption('night');
  await button('ترتیبات').click();
  await page.locator('#para-9').evaluate(p=>p.scrollIntoView({block:'center'}));
  await page.waitForFunction(()=>document.querySelector('.majlis progress').value>20);
  await button('یکسوئی').click();
  await expect(page.locator('.majlis')).toHaveAttribute('data-focus','true');
  await page.keyboard.press('Escape');
  await expect(page.locator('.majlis')).toHaveAttribute('data-focus','false');
  await page.reload();
  await expect(para).toHaveCSS('font-size','26px');
  await expect(button('محفوظ ہے')).toBeVisible();
  await expect(page.locator('.majlis')).toHaveAttribute('data-theme','night');
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(200);
});
test('locked article makes no protected requests and stores no private content',async({page})=>{
  const requests=[];
  page.on('request',r=>{if(/\/read$|\/narration\/|\/timings|\/transcript/.test(r.url()))requests.push(r.url())});
  await page.goto('/ur/articles/qa-paid-article');
  await expect(page.locator('.reading-body')).toBeVisible();
  expect(requests).toEqual([]);
  await expect(page.locator('audio,.majlis')).toHaveCount(0);
  expect(await page.content()).not.toContain('PAID_PRIVATE_BODY_QA');
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('PAID_PRIVATE_BODY_QA');
});

test('local audio fixture supports seeking, synchronized paragraphs and independent resume',async({page})=>{
  const wav=Buffer.alloc(44+8000*40,128);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);
  wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  await page.route('https://example.com/*.wav',r=>{
    const start=Number(r.request().headers().range?.match(/bytes=(\d+)/)?.[1]||0);
    return r.fulfill({status:206,contentType:'audio/wav',body:wav.subarray(start),
      headers:{'Accept-Ranges':'bytes','Content-Range':'bytes '+start+'-'+(wav.length-1)+'/'+wav.length}});
  });
  await page.route('**/api/v1/content/articles/qa-article',async route=>{
    const response=await route.fetch(),data=await response.json();
    const lines=Array.from({length:10},(_,i)=>i+'۔ یہ تحریر صرف مطالعے کی جانچ کے لیے ہے۔');
    Object.assign(data.item.translations.ur,{audioUrl:'https://example.com/human.wav',aiAudioUrl:'https://example.com/ai.wav',
      body:lines.join('\n\n'),narrationTimings:{human:lines.map((_,i)=>({paragraphId:'para-'+i,start:i*4,end:(i+1)*4}))}});
    await route.fulfill({response,json:data});
  });
  await page.setViewportSize({width:320,height:750});
  await page.goto('/ur/articles/qa-article');
  const listen=page.getByRole('button',{name:'آڈیو سنیں'});
  await listen.click();
  const audio=page.locator('audio');
  await page.getByRole('button',{name:'پندرہ سیکنڈ آگے'}).click();
  await expect(audio).toHaveJSProperty('currentTime',15);
  await expect(page.locator('#para-3')).toHaveClass('speaking');
  await expect(audio).toHaveJSProperty('paused',true);
  await page.getByLabel('آڈیو کی رفتار').selectOption('1.5');
  await expect(audio).toHaveJSProperty('playbackRate',1.5);
  await page.locator('#para-6').evaluate(el=>el.scrollIntoView());
  await expect(page.locator('.lr-bar')).toBeInViewport();
  await expect.poll(()=>page.evaluate(()=>document.querySelector('.site-header').getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
  await expect(page.locator('.lr-actions button').last()).toBeInViewport({ratio:1});
  await page.screenshot({path:'../output/majlis-audio.png'});
  const voice=page.getByLabel('آواز',{exact:true});
  await voice.selectOption('1');await listen.click();
  await expect(audio).toHaveJSProperty('currentTime',0);
  await expect(page.locator('.speaking')).toHaveCount(0);
  await voice.selectOption('0');await listen.click();
  await expect(audio).toHaveJSProperty('currentTime',15);
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('.wav');
});
test('guest prefetch and cached reader requests cannot reuse a paid response',async({page,context})=>{
  const base='/api/v1/articles/00000000-0000-4000-8000-000000000301';
  const login=await context.request.post('/api/v1/auth/login',{data:{email:'articlebuyer@qa.example',password:'isolated-qa-password-123'}});
  expect(login.status()).toBe(200);
  await page.goto('/ur/articles/qa-paid-article');
  await expect(page.locator('.majlis')).toContainText('PAID_PRIVATE_BODY_QA');
  for(const path of ['/read','/narration/ur']){
    const response=await context.request.get(base+path);
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toContain('no-store');
  }
  await context.clearCookies();
  await page.reload();
  await expect(page.locator('.lr-locked')).toBeVisible();
  for(const path of ['/read','/narration/ur']){
    const result=await page.evaluate(async url=>{
      const r=await fetch(url,{cache:'force-cache',headers:{Purpose:'prefetch'}});
      return r.status;
    },base+path);
    expect(result).toBe(401);
  }
  expect(await page.content()).not.toContain('PAID_PRIVATE_BODY_QA');
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('PAID_PRIVATE_BODY_QA');
});
