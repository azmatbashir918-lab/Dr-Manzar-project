import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase,assertStagingDatabase} from '../../src/db.js';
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
