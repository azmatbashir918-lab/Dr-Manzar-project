import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api,setCsrf} from '../src/api.js';
test('tester redirects require the explicit private-mode response header; public staging errors preserve normal authentication',async()=>{
 const previousFetch=globalThis.fetch,previousWindow=globalThis.window,redirects=[],events=[];
 globalThis.window={location:{assign:path=>redirects.push(path)},dispatchEvent:event=>events.push(event.type)};
 try{
  for(const privateGate of [false,true]){
   globalThis.fetch=async(url,options)=>{assert.equal(options.credentials,'include');assert.equal(options.headers.Authorization,undefined);assert.equal(options.headers['X-CSRF-Token'],'fixture-csrf');return new Response(JSON.stringify({error:{code:'TEST_ACCESS_REQUIRED',message:'Access required'}}),{status:401,headers:{'Content-Type':'application/json',...(privateGate?{'X-Testing-Access':'required'}:{})}})};
   setCsrf('fixture-csrf');await assert.rejects(api('/users/me',{method:'PATCH',body:{name:'fixture'}}));
   assert.equal(redirects.length,privateGate?1:0);
  }
  assert.deepEqual(redirects,['/api/v1/testing-access']);assert.equal(events.length,1);
 }finally{globalThis.fetch=previousFetch;globalThis.window=previousWindow;setCsrf('');}
});


test('public-staging build ignores tester redirect signals even if an old private backend responds',async()=>{
 const {createServer}=await import('vite');
 const {fileURLToPath}=await import('node:url');
 const previousMode=process.env.VITE_DEPLOYMENT_MODE;process.env.VITE_DEPLOYMENT_MODE='public-staging';
 let server;try{server=await createServer({configFile:false,root:fileURLToPath(new URL('..',import.meta.url)),server:{middlewareMode:true,hmr:false}});}finally{if(previousMode===undefined)delete process.env.VITE_DEPLOYMENT_MODE;else process.env.VITE_DEPLOYMENT_MODE=previousMode;}
 assert.equal(server.config.env.VITE_DEPLOYMENT_MODE,'public-staging');
 const previousFetch=globalThis.fetch,previousWindow=globalThis.window,redirects=[];
 globalThis.window={location:{assign:p=>redirects.push(p)},dispatchEvent:()=>{}};
 globalThis.fetch=async()=>new Response(JSON.stringify({error:{code:'TEST_ACCESS_REQUIRED',message:'Access required'}}),{status:401,headers:{'Content-Type':'application/json','X-Testing-Access':'required'}});
 try{const {api:stagingApi}=await server.ssrLoadModule('/src/api.js');await assert.rejects(stagingApi('/users/me'));assert.deepEqual(redirects,[]);}
 finally{globalThis.fetch=previousFetch;globalThis.window=previousWindow;await server.close();}
});
