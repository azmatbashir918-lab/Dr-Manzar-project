import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {MemoryRouter} from 'react-router-dom';

let vite,dom,createRoot,Account,Home,Layout,AppContext,root,container,calls,owned=false,failedLibrary=false,bookCount=1;
const user={id:'reader-1',name:'Reader',email:'reader@example.com',role:'reader',language:'en',profile:{},verified:true};
const book={id:'6e54adbb-0ecb-40f0-aa86-26d9aa82ee28',slug:'selected',kind:'books',featured:true,digitalAvailable:true,priceMinor:500,currency:'usd',digitalLanguages:['en','ur'],translations:{en:{title:'Featured novel',summary:'Society and stories',audioUrl:'https://example.com/en.mp3'},ur:{title:'نمایاں ناول',summary:'ادبی تخلیق'}}};
before(async()=>{
  dom=new JSDOM('<div id="test-root"></div>',{url:'http://localhost:5173'});
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.FormData=dom.window.FormData;globalThis.localStorage=dom.window.localStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=true;dom.window.scrollTo=()=>{};
  ({createRoot}=await import('react-dom/client'));vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  ({Account,Home}=await vite.ssrLoadModule('/src/pages.jsx'));({Layout}=await vite.ssrLoadModule('/src/ui.jsx'));({AppContext}=await vite.ssrLoadModule('/src/context.jsx'));
  container=document.getElementById('test-root');
  globalThis.fetch=async(url,options={})=>{
    calls.push({url,method:options.method||'GET',body:options.body?JSON.parse(options.body):null});
    let data={};
    if(url.includes('/content/books'))data={items:Array.from({length:url.includes('offset=12')?0:bookCount},(_,i)=>({...book,id:book.id+i}))};
    if(url.includes('/library?')){
      if(failedLibrary)return {ok:false,status:503,json:async()=>({error:{message:'Library temporarily unavailable'}})};
      data={items:owned?[{id:'edition-1',bookId:book.id+'0',orderId:'order-1',title:'Featured novel',language:'en',pageCount:50,bytes:1000}]:[]};
    }
    if(url.includes('/payments/status'))data={ready:true,mode:'test'};
    // Invalid redirect deliberately keeps the test on this page after a real button click.
    if(url.endsWith('/payments/checkout'))data={checkoutUrl:'https://untrusted.example/checkout'};
    if(url.includes('/orders?'))data={items:[{id:'order-1',status:'pending',created_at:Date.now(),currency:'usd',amount:500}]};
    if(url.endsWith('/users/me'))data={user:{...user,name:'Updated Reader'}};
    return {ok:true,status:200,json:async()=>data};
  };
});
after(async()=>{if(root)await act(()=>root.unmount());await vite?.close();dom?.window.close();});
async function mount(tab='overview',lang='en'){
  if(root)await act(()=>root.unmount());calls=[];root=createRoot(container);
  await act(async()=>root.render(React.createElement(AppContext.Provider,{value:{user,authLoading:false,online:true,setUser(){},logout(){}}},React.createElement(MemoryRouter,{initialEntries:[`/${lang}/account?tab=${tab}`]},React.createElement(Layout,{lang},React.createElement(Account))))));
}
async function click(text){const button=[...container.querySelectorAll('button,a')].find(b=>b.textContent===text);assert.ok(button,text);await act(async()=>button.click());}
test('account dashboard uses published featured books, audio, excerpts and direct checkout',async()=>{
  await mount();assert.match(container.textContent,/Featured books/);assert.match(container.textContent,/Featured novel/);
  assert.ok(calls.some(c=>c.url.includes('featured=true')));assert.ok(container.querySelector('a[href="/en/books/selected#excerpt"]'));
  await click('Listen to this page');assert.equal(container.querySelector('audio').src,'https://example.com/en.mp3');
  await click('Test checkout');const checkout=calls.find(c=>c.url.endsWith('/payments/checkout'));
  assert.equal(checkout.method,'POST');assert.equal(checkout.body.bookId,book.id+'0');assert.match(checkout.body.attemptId,/^[a-f0-9-]{36}$/);
  assert.match(container.textContent,/Unexpected checkout address/);
  await click('Test checkout');assert.equal(calls.filter(c=>c.url.endsWith('/payments/checkout'))[1].body.attemptId,checkout.body.attemptId);
});
test('owned books open private library rather than offering duplicate purchase',async()=>{
  owned=true;try{await mount();assert.match(container.textContent,/Owned — open My Library/);assert.doesNotMatch(container.textContent,/Test checkout/);assert.match(container.textContent,/Download PDF/);assert.equal(calls.some(c=>c.url.endsWith('/payments/checkout')),false);}finally{owned=false;}
});
test('library failure blocks buying until account ownership can be checked',async()=>{
  failedLibrary=true;try{await mount();assert.match(container.textContent,/Library temporarily unavailable/);assert.doesNotMatch(container.textContent,/Test checkout/);}finally{failedLibrary=false;}
});
test('book search sends encoded query and pagination reaches the next page',async()=>{
  bookCount=12;try{await mount('books');const input=container.querySelector('#reader-search');await act(()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'Society & stories');input.dispatchEvent(new window.Event('input',{bubbles:true}));});
  await act(async()=>input.closest('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  assert.ok(calls.some(c=>c.url.includes('q=Society%20%26%20stories')));await click('Next');assert.ok(calls.some(c=>c.url.includes('offset=12')));assert.match(container.textContent,/No books found/);
  }finally{bookCount=1;}
});
test('orders show confirmation status and links to order details, profile still saves through API',async()=>{
  await mount('orders');assert.match(container.textContent,/Awaiting payment confirmation/);assert.ok(container.querySelector('a[href="/en/orders/order-1"]'));
  await mount('profile');const form=container.querySelector('form.form-card');await act(async()=>form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  assert.equal(calls.find(c=>c.url.endsWith('/users/me')).method,'PATCH');assert.match(container.textContent,/Profile saved/);
});
test('Urdu account has translated bookshop, ownership and order navigation',async()=>{
  await mount('books','ur');assert.equal(document.documentElement.dir,'rtl');assert.match(container.textContent,/منظر کی کتابیں/);assert.match(container.textContent,/نمایاں ناول/);assert.ok(container.querySelector('a[href="/ur/account?tab=orders"]'));assert.ok(container.querySelector('a[href="/ur/books/selected#excerpt"]'));
});


test('homepage featured books use the admin-selected published feed',async()=>{
  if(root)await act(()=>root.unmount());calls=[];root=createRoot(container);
  await act(async()=>root.render(React.createElement(AppContext.Provider,{value:{user:null,online:true,logout(){}}},React.createElement(MemoryRouter,null,React.createElement(Layout,{lang:'en'},React.createElement(Home))))));
  assert.match(container.textContent,/Featured books/);assert.match(container.textContent,/Explore the Library/);
  assert.ok(calls.some(c=>c.url.includes('featured=true')));assert.ok(container.querySelector('a[href="/en/books/selected"]'));
});
