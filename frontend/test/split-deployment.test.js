import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('split staging deploy serves React on Vercel and proxies only backend paths without caching sensitive responses',()=>{
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.equal(config.routes,undefined);
 assert.equal(config.trailingSlash,false);
 assert.deepEqual(config.rewrites,[
  {source:'/api/:path*',destination:'https://manzar-dev-backend.onrender.com/api/:path*'},
  {source:'/robots.txt',destination:'https://manzar-dev-backend.onrender.com/robots.txt'},
  ...['/en/:path*','/ur/:path*','/admin/:path*','/login','/account'].map(source=>({source,destination:'/index.html'}))
 ]);
 const headers=Object.fromEntries(config.headers[0].headers.map(h=>[h.key,h.value]));
 assert.match(headers['X-Robots-Tag'],/noindex/);assert.match(headers['Cache-Control'],/no-store/);
 assert.equal(headers['X-Content-Type-Options'],'nosniff');assert.match(headers['Content-Security-Policy'],/object-src 'none'/);
 const docker=readFileSync(new URL('../../Dockerfile',import.meta.url),'utf8');
 assert.doesNotMatch(docker,/frontend|VITE_|FRONTEND_DIRECTORY/);
 assert.match(docker,/COPY backend\/src/);assert.match(docker,/USER node/);assert.match(docker,/ffmpeg/);
});
