import {audioPath} from './audio.js';
import {staffProofSatisfied} from './mfa.js';
const fail=(status,message)=>Object.assign(new Error(message),{status});
export function createPaidArticles({db,narration,memberships}){
  async function owned(userId,articleId){
    const orders=await db.many('orders',{user_id:userId,article_id:articleId,status:{$in:['paid','partially_refunded']}},{sort:{created_at:-1}});
    for(const order of orders){const edition=await db.one('article_editions',{order_id:order.id,article_id:articleId});if(edition)return {order,edition};}
    return null;
  }
  const staff=async req=>staffProofSatisfied(req.user,req.session,await db.one('mfa_secrets',{user_id:req.user.id}));
  async function resolveAccess(userId,articleId){
    const purchase=await owned(userId,articleId);
    if(purchase)return {source:'purchase',payload:purchase.edition.payload};
    if(await memberships.active(userId)){
      const article=await db.one('content',{id:articleId,kind:'articles','published_payload.paid':true});
      if(article?.published_payload)return {source:'membership',payload:article.published_payload};
    }
    return null;
  }
  function readerView(id,payload,source){
    return {id,kind:'articles',...payload,locked:false,purchased:source==='purchase',accessSource:source,translations:Object.fromEntries(Object.entries(payload.translations).map(([language,v])=>[language,{...v,audioUrl:v.audioUrl?`/api/v1/articles/${id}/narration/${language}`:undefined}]))};
  }
  async function access(req,res){
    const grant=await resolveAccess(req.user.id,req.params.id);
    res.set('Cache-Control','private, no-store').json({owned:grant?.source==='purchase',canRead:Boolean(grant),accessSource:grant?.source||null});
  }
  async function read(req,res){
    res.set('Cache-Control','private, no-store');const grant=await resolveAccess(req.user.id,req.params.id);
    if(!grant)throw fail(403,'Purchase this article to read and listen.');
    res.json({item:readerView(req.params.id,grant.payload,grant.source)});
  }
  async function list(req,res){
    const limit=Math.min(100,Math.max(1,Math.trunc(Number(req.query.limit)||20))),offset=Math.max(0,Math.trunc(Number(req.query.offset)||0));
    const items=await db.aggregate('orders',[
      {$match:{user_id:req.user.id,article_id:{$type:'string'},status:{$in:['paid','partially_refunded']}}},
      {$lookup:{from:'article_editions',localField:'id',foreignField:'order_id',as:'edition'}},{$unwind:'$edition'},
      {$sort:{created_at:-1,id:1}},{$skip:offset},{$limit:limit},
      {$project:{_id:0,id:'$article_id',orderId:'$id',acquiredAt:'$created_at',slug:'$edition.payload.slug',translations:{$arrayToObject:{$map:{input:{$objectToArray:'$edition.payload.translations'},as:'variant',in:{k:'$$variant.k',v:{title:'$$variant.v.title'}}}}}}}
    ]);res.set('Cache-Control','private, no-store').json({items,limit,offset});
  }
  async function audio(req,res,next){
    res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
    let payload;
    if(req.query.preview==='1'&&await staff(req)){
      const item=await db.one('content',{id:req.params.id,kind:'articles'});payload=item?.payload;
    }else payload=(await resolveAccess(req.user.id,req.params.id))?.payload;
    if(!payload)throw fail(403,'Purchase this article to listen.');
    const source=payload.translations?.[req.params.language]?.audioUrl;
    if(!source||!audioPath.test(source))throw fail(404,'Narration is unavailable in this language');
    req.params.filename=source.split('/').at(-1);return narration.serve(req,res,next,true);
  }
  return {owned,access,read,list,audio};
}
