import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startupStep,startupFailure,startupFault,attachDatabaseIdentity} from '../../src/startup-diagnostics.js';
import {startServer} from '../../src/server.js';

test('startup diagnostics never serialize raw provider messages, secrets, stack traces, causes or duplicate records',async()=>{
 const secret='private-fixture-secret',uri='mongodb+srv://user:'+secret+'@private.example.net/private-db';
 for(const code of [13,18,85,86,11000,8000,'EADDRINUSE','ENOTFOUND',secret]){
  const error=Object.assign(new Error(uri+' sk_test_'+secret+' whsec_'+secret+' email@example.com'),{name:'MongoServerError',code,safeMessage:secret,stack:secret,cause:Object.assign(new Error(secret),{code:'ENOTFOUND'})});
  await assert.rejects(startupStep('mongodb_indexes',async()=>{throw error;}));
  const result=startupFailure(error),json=JSON.stringify(result);
  assert.equal(result.step,'mongodb_indexes');assert.equal(result.errorType,'MongoServerError');assert.equal(result.causeCode,'ENOTFOUND');
  for(const value of [secret,uri,'private-db','email@example.com','stack','safeMessage'])assert.ok(!json.includes(value));
 }
 const unknown=Object.assign(new Error(secret),{name:secret,code:secret});
 assert.equal(startupFailure(unknown).errorType,'Error');assert.equal(startupFailure(unknown).errorCode,null);
});

test('configuration failures are classified and retain only trusted application messages',async()=>{
 const previous=process.env,records=[];
 try{
  process.env={NODE_ENV:'production',DEPLOYMENT_MODE:'public-staging'};
  await assert.rejects(startServer(undefined,record=>records.push(record)));
  const failure=records.find(r=>r.event==='startup_failed');
  assert.equal(failure.step,'configuration');assert.equal(failure.errorCode,'CONFIG_INVALID');assert.match(failure.message,/MONGODB_URI/);
  assert.equal(records.some(r=>r.step==='mongodb_connect'),false);
  assert.equal(records.some(r=>r.event==='startup_ready'),false);
 }finally{process.env=previous;}
 const error=startupFault('A fixed application diagnostic.','DB_SCOPE_VIOLATION');
 assert.equal(startupFailure(error).message,'A fixed application diagnostic.');
});


test('actual Node entrypoint reports a structured configuration failure without a local env file',async()=>{
 const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');
 const {fileURLToPath}=await import('node:url');
 let result;
 try{await promisify(execFile)(process.execPath,['--env-file-if-exists=absent-startup-fixture.env',fileURLToPath(new URL('../../src/server.js',import.meta.url))],{env:{...process.env,NODE_ENV:'production',DEPLOYMENT_MODE:'public-staging',MONGODB_URI:''},timeout:10000});assert.fail('must exit nonzero');}
 catch(error){assert.equal(error.code,1);result=error;}
 const records=result.stdout.split(/\r?\n/).filter(line=>line.startsWith('{')).map(line=>JSON.parse(line));
 assert.equal(records.at(-1).event,'startup_failed');assert.equal(records.at(-1).step,'configuration');assert.equal(records.at(-1).errorCode,'CONFIG_INVALID');
 assert.doesNotMatch(result.stdout,/API startup failed|mongodb\+srv:\/\//);
 assert.doesNotMatch(result.stderr,/at startServer|at loadConfig/);
});


test('identity diagnostics cannot serialize injected secrets or arbitrary role and target fields',()=>{
 const secret='identity-secret-fixture';
 const diagnostic={userMatchesConnectionString:secret,configuredUserTag:secret,configuredTargetTag:secret,roles:[{name:secret,tag:secret,scope:secret,databaseTag:secret,password:secret}],authenticatedUserTags:[secret],serverTags:[secret],connectionString:secret};
 const output=startupFailure(attachDatabaseIdentity(startupFault('Fixed diagnostic'),diagnostic));
 assert.ok(!JSON.stringify(output).includes(secret));assert.equal(output.databaseIdentity.userMatchesConnectionString,null);assert.equal(output.databaseIdentity.roles[0].name,'custom_or_unknown');
});
