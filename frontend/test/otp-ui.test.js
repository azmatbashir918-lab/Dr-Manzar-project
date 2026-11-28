import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {MemoryRouter,Routes,Route} from 'react-router-dom';

let vite,dom,createRoot,AuthPage,EmailAction,ContentBody,Layout,AppContext,root,container,calls=[],grantOffset=300000,loginLock=false,sessions=[];
before(async()=>{
  dom=new JSDOM('<div id="test-root"></div>',{url:'http://localhost:5173'});
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.FormData=dom.window.FormData;
  globalThis.localStorage=dom.window.localStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=true;dom.window.scrollTo=()=>{};
  ({createRoot}=await import('react-dom/client'));
  vite=await createServer({server:{middlewareMode:true},appType:'custom'});
  ({AuthPage,EmailAction}=await vite.ssrLoadModule('/src/auth.jsx'));({ContentBody}=await vite.ssrLoadModule('/src/pages.jsx'));({Layout}=await vite.ssrLoadModule('/src/ui.jsx'));({AppContext}=await vite.ssrLoadModule('/src/context.jsx'));
  container=document.getElementById('test-root');
  globalThis.fetch=async(url,options={})=>{
    const body=JSON.parse(options.body||'{}');calls.push({url,body});
    if(loginLock&&url.endsWith('/login'))return{ok:false,status:429,json:async()=>({error:{message:'Two-factor verification is temporarily locked.',code:'MFA_LOCKED',lockedUntil:Date.now()+600000}})};
    if(body.code==='000000')return{ok:false,status:400,json:async()=>({error:{message:'Invalid or expired code'}})};
    const data=url.endsWith('/login')?{user:{id:'reader-1',name:'Reader',role:'reader'},csrfToken:'test-csrf'}:url.endsWith('/verify-reset-otp')?{resetToken:'a'.repeat(64),expiresAt:Date.now()+grantOffset}:{message:'Accepted'};
    return{ok:true,status:200,json:async()=>data};
  };
});
after(async()=>{if(root)await act(()=>root.unmount());await vite?.close();dom?.window.close();});
async function mount(path,lang='en'){
  if(root)await act(()=>root.unmount());calls=[];sessions=[];root=createRoot(container);
  await act(async()=>root.render(React.createElement(AppContext.Provider,{value:{user:null,authLoading:false,online:true,logout(){},acceptSession(data){sessions.push(data)}}},
    React.createElement(MemoryRouter,{initialEntries:[path]},React.createElement(Layout,{lang},React.createElement(Routes,null,
      React.createElement(Route,{path:'/:lang/customer-book',element:React.createElement(ContentBody,{item:{id:'book-1',slug:'selected',kind:'books',digitalAvailable:true,priceMinor:500,currency:'usd',translations:{en:{title:'Selected book',summary:'A book'}}}})}),
      React.createElement(Route,{path:'/:lang/books/:slug',element:React.createElement('div',{'data-testid':'selected-book'},'Selected book - choose checkout')}),
      React.createElement(Route,{path:'/:lang/account',element:React.createElement('div',{'data-testid':'account'},'Reader account')}),
      React.createElement(Route,{path:'/:lang/sign-up',element:React.createElement(AuthPage,{mode:'register'})}),
      React.createElement(Route,{path:'/:lang/sign-in',element:React.createElement(AuthPage,{mode:'login'})}),
      React.createElement(Route,{path:'/:lang/forgot-password',element:React.createElement(AuthPage,{mode:'forgot'})}),
      React.createElement(Route,{path:'/:lang/verify-email',element:React.createElement(EmailAction,{mode:'verify'})}),
      React.createElement(Route,{path:'/:lang/reset-password',element:React.createElement(EmailAction,{mode:'reset'})})
    ))))));
}
async function input(name,value){
  const element=container.querySelector(`[name="${name}"]`);assert.ok(element,`field ${name}`);
  await act(async()=>{
    const proto=element.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(element,value);
    element.dispatchEvent(new window.Event('input',{bubbles:true}));element.dispatchEvent(new window.Event('change',{bubbles:true}));
  });
}
async function submit(){await act(async()=>container.querySelector('form.stack-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));}

test('signup moves to OTP entry without carrying passwords, verifies code and prevents immediate resend',async()=>{
  await mount('/en/sign-up');await input('name','Reader');await input('email','reader@example.com');await input('password','a-test-password-123');await input('confirmPassword','a-test-password-123');
  const terms=container.querySelector('[name="acceptTerms"]');await act(()=>terms.click());await submit();
  assert.ok(calls[0].url.endsWith('/register'));assert.equal(calls[0].body.acceptTerms,true);
  assert.equal(container.querySelector('[name="password"]'),null);assert.match(container.textContent,/six-digit code/);
  const resend=[...container.querySelectorAll('button')].find(b=>b.textContent.includes('Resend in'));assert.ok(resend.disabled);
  await input('code','012345');await submit();
  assert.deepEqual(calls.at(-1).body,{email:'reader@example.com',code:'012345'});
  assert.match(container.textContent,/Email verified/);
});

test('password reset requires code first, checks confirmation, and sends only the verified reset grant',async()=>{
  await mount('/en/forgot-password');await input('email','reader@example.com');await submit();
  assert.equal(container.querySelector('[name="password"]'),null);
  await input('code','654321');await submit();assert.ok(calls.at(-1).url.endsWith('/verify-reset-otp'));
  assert.ok(container.querySelector('[name="password"]'));assert.equal(container.querySelector('[name="code"]'),null);
  const before=calls.length;await input('password','new-long-password-123');await input('confirm','different-password-123');await submit();
  assert.equal(calls.length,before);assert.match(container.textContent,/Passwords do not match/);
  await input('confirm','new-long-password-123');await submit();
  assert.deepEqual(calls.at(-1).body,{resetToken:'a'.repeat(64),password:'new-long-password-123'});assert.match(container.textContent,/Password updated/);
});

test('Urdu OTP screen renders RTL and preserves a six-digit numeric input',async()=>{
  await mount('/ur/verify-email','ur');assert.equal(document.documentElement.dir,'rtl');
  assert.match(container.textContent,/چھ ہندسوں/);await input('email','reader@example.com');await input('code','001234');await submit();
  assert.deepEqual(calls.at(-1).body,{email:'reader@example.com',code:'001234'});
});

test('invalid code stays on verification screen and expired reset authorization clears the password step',async()=>{
  await mount('/en/reset-password');await input('email','reader@example.com');await input('code','000000');await submit();
  assert.match(container.textContent,/Invalid or expired code/);assert.equal(container.querySelector('[name="password"]'),null);
  grantOffset=-1000;await input('code','123456');await submit();
  assert.match(container.textContent,/Reset authorization expired/);assert.equal(container.querySelector('[name="password"]'),null);grantOffset=300000;
});

test('requesting a new code uses the correct reset endpoint and starts the resend cooldown',async()=>{
  await mount('/en/reset-password');await input('email','reader@example.com');
  const resend=[...container.querySelectorAll('button')].find(b=>b.textContent==='Send / resend code');
  await act(async()=>resend.click());
  assert.equal(calls.at(-1).url,'/api/v1/auth/forgot-password');assert.deepEqual(calls.at(-1).body,{email:'reader@example.com'});
  assert.ok([...container.querySelectorAll('button')].find(b=>b.textContent.includes('Resend in')).disabled);
});

test('MFA lock displays its actual countdown and blocks repeated password submissions',async()=>{
  loginLock=true;
  try{
    await mount('/en/sign-in');await input('email','admin@example.com');await input('password','test-password-123');await submit();
    assert.match(container.textContent,/Two-factor verification is locked/);assert.match(container.textContent,/10m 0s/);
    assert.ok(container.querySelector('button.full').disabled);
    const before=calls.length;await submit();assert.equal(calls.length,before);
  }finally{loginLock=false;}
});


test('customer sign-in returns to the selected book without starting payment',async()=>{
  await mount('/en/sign-in?next=%2Fen%2Fbooks%2Fselected');
  assert.match(container.textContent,/choose checkout there/);
  await input('email','reader@example.com');await input('password','test-password-123');await submit();
  assert.equal(sessions.length,1);assert.ok(container.querySelector('[data-testid="selected-book"]'));
  assert.equal(calls.filter(c=>c.url.includes('/payments/')).length,0);
});

test('signup and email verification preserve the book through sign-in',async()=>{
  await mount('/en/sign-in?next=%2Fen%2Fbooks%2Fselected');
  const signup=container.querySelector('a[href^="/en/sign-up?"]');assert.ok(signup);await act(()=>signup.click());
  await input('name','Reader');await input('email','reader@example.com');await input('password','test-password-123');await input('confirmPassword','test-password-123');
  await act(()=>container.querySelector('[name="acceptTerms"]').click());await submit();
  await input('code','123456');await submit();
  const signin=container.querySelector('a[href^="/en/sign-in?"]');assert.equal(new URL(signin.href).searchParams.get('next'),'/en/books/selected');
  await act(()=>signin.click());await input('email','reader@example.com');await input('password','test-password-123');await submit();
  assert.ok(container.querySelector('[data-testid="selected-book"]'));assert.equal(sessions.length,1);
  assert.equal(calls.filter(c=>c.url.includes('/payments/')).length,0);
});

test('password recovery preserves the selected book and external return targets fall back to account',async()=>{
  await mount('/en/sign-in?next=%2Fen%2Fbooks%2Fselected');
  await act(()=>container.querySelector('a[href^="/en/forgot-password?"]').click());
  await input('email','reader@example.com');await submit();await input('code','123456');await submit();
  await input('password','new-test-password-123');await input('confirm','new-test-password-123');await submit();
  assert.equal(new URL(container.querySelector('a[href^="/en/sign-in?"]').href).searchParams.get('next'),'/en/books/selected');
  await mount('/en/sign-in?next=https%3A%2F%2Fevil.example');await input('email','reader@example.com');await input('password','test-password-123');await submit();
  assert.ok(container.querySelector('[data-testid="account"]'));
});


test('guest purchase button opens customer sign-in without calling checkout',async()=>{
  await mount('/en/customer-book');
  const button=[...container.querySelectorAll('button')].find(b=>b.textContent==='Sign in to buy');
  assert.ok(button);assert.equal(button.disabled,false);await act(()=>button.click());
  assert.ok(container.querySelector('[name="password"]'));assert.match(container.textContent,/choose checkout there/);
  assert.equal(calls.filter(c=>c.url.endsWith('/payments/checkout')).length,0);
});

test('Urdu customer sign-in returns to the Urdu book page',async()=>{
  await mount('/ur/sign-in?next=%2Fur%2Fbooks%2Fselected','ur');
  assert.equal(document.documentElement.dir,'rtl');
  await input('email','reader@example.com');await input('password','test-password-123');await submit();
  assert.ok(container.querySelector('[data-testid="selected-book"]'));assert.equal(sessions.length,1);
});
