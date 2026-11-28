import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'./test/e2e',timeout:180000,workers:1,fullyParallel:false,
  use:{actionTimeout:15000,baseURL:'http://127.0.0.1:5188',channel:'chrome',viewport:{width:1440,height:1000},reducedMotion:'reduce',trace:'retain-on-failure'},
  outputDir:'../output/redesign/playwright-results',
  reporter:[['list'],['html',{outputFolder:'../output/redesign/report',open:'never'}]],
  webServer:[
    {command:'node ../backend/scripts/redesign-preview.js',url:'http://127.0.0.1:8188/api/v1/health',reuseExistingServer:false,timeout:120000},
    {command:'npm.cmd run dev -- --host 127.0.0.1 --port 5188 --strictPort',url:'http://127.0.0.1:5188',env:{API_PROXY_TARGET:'http://127.0.0.1:8188',QA_BROWSER_TEST:'1'},reuseExistingServer:false,timeout:60000}
  ]
});
