import { startupFault, startupStep } from './startup-diagnostics.js';
import { MongoClient } from 'mongodb';
import { AsyncLocalStorage } from 'node:async_hooks';

export const COLLECTIONS = ['users','sessions','tokens','content','revisions','audit','enquiries','orders','payment_events',
  'mfa_secrets','mfa_challenges','mfa_recovery','mfa_attempts','cover_uploads','narration_uploads','private_book_files',
  'order_editions','article_editions','entitlements','download_links','payment_reversals','email_otps','memberships'];
const indexes = {
  users: [[{id:1},{unique:true}],[{email:1},{unique:true}]],
  sessions: [[{token_hash:1},{unique:true}],[{user_id:1},{}]],
  tokens: [[{token_hash:1},{unique:true}],[{user_id:1,purpose:1},{}]],
  email_otps: [[{user_id:1,purpose:1},{unique:true}]],
  content: [[{id:1},{unique:true}],[{kind:1,slug:1},{unique:true}],[{kind:1,published_slug:1},{unique:true,partialFilterExpression:{published_slug:{$type:'string'}}}]],
  orders: [[{id:1},{unique:true}],[{user_id:1,created_at:-1},{}],[{user_id:1,checkout_attempt:1},{unique:true,partialFilterExpression:{checkout_attempt:{$type:'string'}}}],...['stripe_session','payment_intent'].map(k=>[{[k]:1},{unique:true,partialFilterExpression:{[k]:{$type:'string'}}}])],
  payment_events: [[{id:1},{unique:true}]],
  revisions: [[{id:1},{unique:true}],[{content_id:1,created_at:-1},{}]],
  audit: [[{id:1},{unique:true}],[{created_at:-1},{}]],
  enquiries: [[{id:1},{unique:true}]],
  mfa_secrets: [[{user_id:1},{unique:true}]],
  mfa_challenges: [[{token_hash:1},{unique:true}],[{user_id:1},{}]],
  mfa_recovery: [[{code_hash:1},{unique:true}]],
  mfa_attempts: [[{user_id:1},{unique:true}]],
  cover_uploads: [[{id:1},{unique:true}],[{filename:1},{unique:true}]],
  narration_uploads: [[{id:1},{unique:true}],[{filename:1},{unique:true}]],
  private_book_files: [[{id:1},{unique:true}],[{filename:1},{unique:true}],[{book_id:1},{}]],
  article_editions: [[{order_id:1},{unique:true}],[{article_id:1},{}]],
  memberships: [[{user_id:1},{unique:true}],[{stripe_subscription_id:1},{unique:true,partialFilterExpression:{stripe_subscription_id:{$type:'string'}}}]],
  order_editions: [[{order_id:1,language:1},{unique:true}]],
  entitlements: [[{id:1},{unique:true}],[{order_id:1,file_id:1},{unique:true}],[{user_id:1,created_at:-1},{}]],
  download_links: [[{token_hash:1},{unique:true}]],
  payment_reversals: [[{payment_intent:1},{unique:true}]],
};

// Run before any application index creation or writes. Fail closed if privileges
// cannot be established; a development-looking database name alone is insufficient.
export async function assertStagingDatabase(database,name){
  if(!name || /[\/\\. "$*<>:|?\x00]/.test(name))throw new Error('A valid configured database name is required.');
  const result=await database.command({connectionStatus:1,showPrivileges:true});
  const info=result.authInfo,privileges=info?.authenticatedUserPrivileges;
  if(!info?.authenticatedUsers?.length || !Array.isArray(privileges) || !privileges.length || privileges.some(p=>p.resource?.db!==name || p.resource?.anyResource || p.resource?.cluster || (p.actions||[]).some(a=>['grantRole','revokeRole','createUser','updateUser','dropUser','createRole','updateRole','dropRole'].includes(a))))throw startupFault('Staging requires a database user restricted to readWrite on its development database only.','DB_SCOPE_VIOLATION');
}

export async function openDatabase({uri,name,client:suppliedClient,enforceDatabaseScope=false,onStartup}={}) {
  if (!uri && !suppliedClient) throw new Error('MONGODB_URI is required.');
  if (!name || /[\/\\. "$*<>:|?\x00]/.test(name)) throw new Error('A valid MONGODB_DB is required.');
  const client=suppliedClient || await startupStep('mongodb_client',()=>new MongoClient(uri,{serverSelectionTimeoutMS:10000,connectTimeoutMS:10000,socketTimeoutMS:20000,maxPoolSize:10,appName:'DrManzarAPI'}),onStartup);
  try {
    await startupStep('mongodb_connect',()=>client.connect(),onStartup);
    const database=client.db(name);
    if(enforceDatabaseScope)await startupStep('mongodb_scope',()=>assertStagingDatabase(database,name),onStartup);
    await startupStep('mongodb_topology',async()=>{
      const hello=await database.command({hello:1});
      if (!hello.setName && hello.msg!=='isdbgrid') throw startupFault('MongoDB must be a replica set or sharded cluster for atomic payments and authentication.','DB_TOPOLOGY_UNSUPPORTED');
    },onStartup);
    await startupStep('mongodb_indexes',async()=>{
      for (const collection of COLLECTIONS) for (const [key,options] of indexes[collection] || []) await database.collection(collection).createIndex(key,options);
      for (const collection of ['sessions','tokens','mfa_challenges','download_links','email_otps']) await database.collection(collection).createIndex({expires_on:1},{expireAfterSeconds:0});
    },onStartup);
    const scope=new AsyncLocalStorage();
    const options=extra=>({...extra,...(scope.getStore()?{session:scope.getStore()}:{})});
    const withExpiry=doc=>doc.expires_at!==undefined?{...doc,expires_on:new Date(doc.expires_at)}:doc;
    return {
      kind:'mongodb',client,database,
      one:(name,filter,extra={})=>database.collection(name).findOne(filter,options({projection:{_id:0},...extra})),
      many:(name,filter={},extra={})=>database.collection(name).find(filter,options({projection:{_id:0},...extra})).toArray(),
      count:(name,filter={})=>database.collection(name).countDocuments(filter,options()),
      insert:async(name,doc)=>{const row=withExpiry({...doc});await database.collection(name).insertOne(row,options());delete row._id;return row;},
      update:(name,filter,update,extra={})=>database.collection(name).updateOne(filter,update.$set?.expires_at!==undefined?{...update,$set:withExpiry(update.$set)}:update,options(extra)),
      updateMany:(name,filter,update)=>database.collection(name).updateMany(filter,update,options()),
      delete:(name,filter)=>database.collection(name).deleteMany(filter,options()),
      aggregate:(name,pipeline)=>database.collection(name).aggregate(pipeline,options()).toArray(),
      close:()=>suppliedClient?Promise.resolve():client.close(),
      async transaction(fn){
        if(scope.getStore())return fn();
        const session=client.startSession();
        try{return await session.withTransaction(()=>scope.run(session,fn),{readConcern:{level:'snapshot'},writeConcern:{w:'majority'},readPreference:'primary',maxCommitTimeMS:10000,timeoutMS:20000});}
        finally{await session.endSession();}
      },
    };
  }catch(error){if(!suppliedClient)await client.close().catch(()=>{});throw error;}
}
export const transaction=(db,fn)=>db.transaction(fn);
