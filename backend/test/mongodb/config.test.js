import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadConfig} from '../../src/config.js';

test('private Render config requires HTTPS, durable media, stable MFA key and HTTPS email',()=>{
  const previous=process.env;
  try {
    const valid={NODE_ENV:'production',DEPLOYMENT_MODE:'private-testing',MONGODB_URI:'mongodb://localhost:27017',MONGODB_DB:'test',RENDER_EXTERNAL_URL:'https://testing.onrender.com',MFA_ENCRYPTION_KEY:'a'.repeat(64),MEDIA_STORAGE:'mongodb',TEST_ACCESS_USER:'reviewer',TEST_ACCESS_PASSWORD:'a'.repeat(24),MAIL_MODE:'resend',RESEND_API_KEY:'fixture',MAIL_FROM:'author@example.com'};
    process.env={...valid};const config=loadConfig();assert.equal(config.origin,valid.RENDER_EXTERNAL_URL);assert.equal(config.production,true);assert.equal(config.privateTesting,true);
    for(const [key,value] of Object.entries({NODE_ENV:'development',APP_ORIGIN:'http://testing.onrender.com',MFA_ENCRYPTION_KEY:'',TEST_ACCESS_PASSWORD:'short',MEDIA_STORAGE:'local',MAIL_MODE:'file',RESEND_API_KEY:'',MAIL_FROM:''})) {
      process.env={...valid,[key]:value};assert.throws(()=>loadConfig(),undefined,`unsafe ${key} rejected`);
    }
    process.env={...valid,DEPLOYMENT_MODE:''};assert.throws(()=>loadConfig(),/Production release blocked/);
    process.env={...valid,STRIPE_SECRET_KEY:'sk_live_forbidden'};assert.throws(()=>loadConfig(),/Only Stripe test keys/);
    process.env={...valid,STRIPE_SECRET_KEY:'rk_live_forbidden'};assert.throws(()=>loadConfig(),/Only Stripe test keys/);
    process.env={...valid,STRIPE_SECRET_KEY:'rk_test_fixture'};assert.equal(loadConfig().stripeKey,'rk_test_fixture');
    process.env={...valid,STRIPE_SECRET_KEY:'rkcs_test_fixture'};assert.equal(loadConfig().stripeKey,'rkcs_test_fixture');
  } finally { process.env=previous; }
});


test('public staging requires isolated Atlas database, explicit HTTPS origin and secure hosted services without tester credentials',()=>{
 const previous=process.env;
 const valid={NODE_ENV:'production',DEPLOYMENT_MODE:'public-staging',MONGODB_URI:'mongodb+srv://fixture:fixture@cluster.example.mongodb.net/dr_manzar_staging',MONGODB_DB:'existing_client_database',APP_ORIGIN:'https://dev.example.com',MFA_ENCRYPTION_KEY:'b'.repeat(64),MAIL_MODE:'resend',RESEND_API_KEY:'fixture',MAIL_FROM:'author@example.com',MEDIA_STORAGE:'mongodb'};
 try{
  process.env={...valid};const c=loadConfig();assert.equal(c.publicStaging,true);assert.equal(c.privateTesting,false);assert.equal(c.production,true);assert.equal(c.testAccessUser,'');assert.equal(c.enforceDatabaseScope,true);assert.equal(c.mongoDb,valid.MONGODB_DB);assert.equal(c.frontendDirectory,undefined);
  for(const overrides of [{FRONTEND_DIRECTORY:'../backend'},{FRONTEND_DIRECTORY:'../frontend/dist',PRIVATE_BOOK_DIRECTORY:'../frontend/dist/private-books'}]){process.env={...valid,...overrides};assert.throws(()=>loadConfig());}
  process.env={...valid,FRONTEND_DIRECTORY:'../frontend/dist'};assert.ok(loadConfig().frontendDirectory.endsWith('dist'));
  process.env={...valid,FRONTEND_DIRECTORY:''};assert.equal(loadConfig().frontendDirectory,undefined);
  for(const [key,value] of Object.entries({NODE_ENV:'development',APP_ORIGIN:'',MONGODB_DB:'',MONGODB_URI:'invalid',MEDIA_STORAGE:'local',MAIL_MODE:'file',MAIL_FROM:'onboarding@resend.dev',MFA_ENCRYPTION_KEY:'',STRIPE_SECRET_KEY:'sk_live_fixture'})){
   process.env={...valid,[key]:value};assert.throws(()=>loadConfig(),undefined,`${key} fails closed`);
  }
  for(const uri of [valid.MONGODB_URI+'?TLS=false',valid.MONGODB_URI+'?tlsInsecure=true',valid.MONGODB_URI+'?tlsAllowInvalidCertificates=TRUE',valid.MONGODB_URI.replace('mongodb+srv:','mongodb:')]){process.env={...valid,MONGODB_URI:uri};assert.throws(()=>loadConfig());}
  process.env={...valid,TEST_ACCESS_USER:'unused-fixture',TEST_ACCESS_PASSWORD:'unused-test-secret'};assert.equal(loadConfig().testAccessPassword,'');
  process.env={...valid,MONGODB_DB:'client_database_v2'};assert.equal(loadConfig().mongoDb,'client_database_v2');
  for(const mode of ['', 'production','public','typo']){process.env={...valid,DEPLOYMENT_MODE:mode};assert.throws(()=>loadConfig(),/Production release blocked/);}
  process.env={...valid,STRIPE_SECRET_KEY:'rk_test_fixture'};assert.throws(()=>loadConfig(),/webhook/);
  process.env={...valid,STRIPE_SECRET_KEY:'rk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture'};assert.equal(loadConfig().stripeKey,'rk_test_fixture');
 }finally{process.env=previous;}
});
