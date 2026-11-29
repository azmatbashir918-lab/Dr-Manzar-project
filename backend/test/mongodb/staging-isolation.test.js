import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase,assertStagingDatabase,inspectStagingPrivileges,inspectStagingIdentity} from '../../src/db.js';
import {startupFailure,attachScopeDiagnostics,startupFault} from '../../src/startup-diagnostics.js';
const name='existing_client_database';
const info=privileges=>({authenticatedUsers:[{user:'fixture',db:'admin'}],authenticatedUserPrivileges:privileges});
const scoped={resource:{db:name,collection:''},actions:['find','insert','update','remove','createIndex']};
test('staging database guard admits scoped credentials before indexes and rejects cross-database or administrative access',async()=>{
 for(const privileges of [[scoped],[],[{...scoped,resource:{db:'production',collection:''}}],[{...scoped,resource:{db:'',collection:''}}],[{...scoped,resource:{cluster:true}}],[{...scoped,resource:{anyResource:true}}],[{...scoped,actions:['grantRole']}],[scoped,{...scoped,resource:{db:'production',collection:''}}]]){
  const calls=[];const database={command:async command=>{calls.push(Object.keys(command)[0]);return command.connectionStatus?{authInfo:info(privileges)}:{setName:'isolated-test'}},collection:()=>({createIndex:async()=>calls.push('index')})};
  const client={connect:async()=>{},db:()=>database};
  if(privileges.length===1&&privileges[0]===scoped){await openDatabase({client,name,enforceDatabaseScope:true});assert.equal(calls[0],'connectionStatus');assert.ok(calls.includes('index'));}
  else{await assert.rejects(openDatabase({client,name,enforceDatabaseScope:true}));assert.ok(!calls.includes('index'));assert.ok(!calls.includes('hello'));}
 }
 await assert.rejects(assertStagingDatabase({command:async()=>({authInfo:{authenticatedUsers:[]}})},name));
 await assert.rejects(assertStagingDatabase({command:async()=>{throw Error('unavailable')}},name));
 await assert.rejects(assertStagingDatabase({command:async()=>assert.fail('must reject before contacting database')},'invalid/database'));
});


test('scope diagnostics identify exact rejection conditions without logging database or collection identities',async()=>{
 const fixtures=[
  [{...scoped,resource:{db:'',collection:''}},['database_mismatch','wildcard_database'],'all_databases'],
  [{...scoped,resource:{db:'sensitive-other-db',collection:'sensitive-collection'}},['database_mismatch'],'other_database'],
  [{resource:{cluster:true},actions:['listOwnSessions']},['database_mismatch','cluster_resource'],'cluster'],
  [{resource:{anyResource:true},actions:['find']},['database_mismatch','any_resource'],'any_resource'],
  [{resource:{},actions:['find']},['database_mismatch','missing_database'],'missing_database'],
  [{...scoped,actions:['grantRole']},['administrative_actions'],'configured_database'],
  [{...scoped,actions:'private-malformed-value'},['invalid_actions'],'configured_database'],
 ];
 for(const [privilege,reasons,kind] of fixtures){
  const diagnostic=inspectStagingPrivileges(info([scoped,privilege]),name);
  assert.equal(diagnostic.rejectedPrivilegeCount,1);assert.deepEqual(diagnostic.failedConditions,reasons);
  assert.equal(diagnostic.rejectedPrivileges[0].index,1);assert.equal(diagnostic.rejectedPrivileges[0].resourceKind,kind);
  let failure;try{await assertStagingDatabase({command:async()=>({authInfo:info([scoped,privilege])})},name);}catch(error){failure=startupFailure(error);}
  assert.equal(failure.errorCode,'DB_SCOPE_VIOLATION');assert.deepEqual(failure.databaseScope.failedConditions,reasons);
  for(const sensitive of [name,'sensitive-other-db','sensitive-collection','private-malformed-value'])assert.ok(!JSON.stringify(failure).includes(sensitive));
 }
 for(const [auth,reason] of [[{authenticatedUsers:[],authenticatedUserPrivileges:[scoped]},'no_authenticated_users'],[{authenticatedUsers:[{}]},'privileges_not_returned'],[info([]),'empty_privileges']]){
  assert.ok(inspectStagingPrivileges(auth,name).failedConditions.includes(reason));
 }
});

test('legitimate same-database and system.js/search privileges pass regardless of the admin authentication database',async()=>{
 const auth={...info([scoped,{resource:{db:name,collection:'system.js'},actions:['find','listSearchIndexes','createSearchIndexes']}]),authenticatedUserRoles:[{role:'readWrite',db:name}]};
 const diagnostic=inspectStagingPrivileges(auth,name);assert.equal(diagnostic.rejectedPrivilegeCount,0);assert.deepEqual(diagnostic.failedConditions,[]);
 await assertStagingDatabase({command:async()=>({authInfo:auth})},name);
});

test('scope diagnostic attachment logs only allowlisted labels, counts and bounded entries',()=>{
 const sensitive='sensitive-fixture-value';
 const diagnostic={authenticatedUserCount:1,privilegeCount:60,failedConditions:['wildcard_database',sensitive],rejectedPrivilegeCount:60,
 rejectedPrivileges:Array.from({length:60},()=>({index:0,resourceKind:sensitive,collectionKind:sensitive,databaseMatchesConfigured:false,failedConditions:[sensitive,'cluster_resource'],actions:[sensitive,'find'],unrecognizedActionCount:1,rawResource:{db:sensitive}})),password:sensitive};
 const failure=startupFailure(attachScopeDiagnostics(startupFault('Fixed diagnostic','DB_SCOPE_VIOLATION'),diagnostic));
 assert.equal(failure.databaseScope.rejectedPrivileges.length,50);assert.ok(!JSON.stringify(failure).includes(sensitive));assert.deepEqual(failure.databaseScope.failedConditions,['wildcard_database']);
});


test('identity diagnostics compare the decoded URI user, driver, selected database and seed without exposing names',()=>{
 const secret='never-log-this-secret',username='person@example.com',target='private-target.example.mongodb.net',databaseName='private-database';
 const uri=`mongodb+srv://person%40example.com:${secret}@${target}/?authSource=admin`;
 const client={options:{srvHost:target,credentials:{username,source:'admin'}}},database={databaseName};
 const auth={authenticatedUsers:[{user:username,db:'admin'}],authenticatedUserRoles:[{role:'readWrite',db:databaseName},{role:secret,db:'admin'}]};
 const identity=inspectStagingIdentity(auth,{uri,client,database,name:databaseName,hello:{setName:'private-replica',me:'private-node.example:27017'}});
 for(const field of ['userMatchesConnectionString','userMatchesDriver','driverMatchesConnectionString','databaseMatchesConfigured','targetMatchesConfigured'])assert.equal(identity[field],true);
 assert.equal(identity.roles[0].name,'readWrite');assert.equal(identity.roles[0].scope,'configured_database');assert.equal(identity.roles[1].name,'custom_or_unknown');
 const json=JSON.stringify(identity);for(const value of [secret,username,target,databaseName,uri,'private-replica','private-node'])assert.ok(!json.includes(value));
 const mismatch=inspectStagingIdentity({...auth,authenticatedUsers:[{user:'unexpected-account',db:'admin'}]}, {uri,client:{options:{srvHost:'different-target.example',credentials:{username:'different-account'}}},database:{databaseName:'other-db'},name:databaseName});
 for(const field of ['userMatchesConnectionString','userMatchesDriver','driverMatchesConnectionString','databaseMatchesConfigured','targetMatchesConfigured'])assert.equal(mismatch[field],false);
 const standard=inspectStagingIdentity(auth,{uri:'mongodb://person%40example.com:fixture@localhost',client:{options:{hosts:[{toString:()=> 'localhost:27017'}]}}});assert.equal(standard.targetMatchesConfigured,true);
});

test('optional target introspection failure cannot authorize unsafe privileges or block valid scoped startup',async()=>{
 const records=[];const database={databaseName:name,command:async command=>{if(command.connectionStatus)return{authInfo:info([scoped])};throw Error('hello diagnostic unavailable');}};
 await assertStagingDatabase(database,name,{report:r=>records.push(r)});assert.equal(records[0].event,'database_identity');assert.deepEqual(records[0].serverTags,[]);
 await assert.rejects(assertStagingDatabase({...database,command:async command=>{if(command.connectionStatus)return{authInfo:info([{resource:{db:'',collection:''},actions:['find','insert']}])};throw Error('unavailable');}},name,{report:r=>records.push(r)}),{code:'DB_SCOPE_VIOLATION'});
});
