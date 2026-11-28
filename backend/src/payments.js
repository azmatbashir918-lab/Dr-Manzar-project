import { randomUUID,randomBytes } from 'node:crypto';
import { z } from 'zod';
import { contentSchema } from './schemas.js';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const integrationIdentifier='dr_manzar_test_'+Array.from(randomBytes(8),value=>String.fromCharCode(97+value%26)).join('');
export function createPayments({db,config,stripe,library,privateBooks,articles}){
  async function lockIntent(intent){
    await db.update('payment_reversals',{payment_intent:intent},{$inc:{serial:1},$setOnInsert:{fully_refunded:0,amount_refunded:0}},{upsert:true});
    return db.one('payment_reversals',{payment_intent:intent});
  }
  async function process(event){
    await db.transaction(async()=>{
      if(await db.one('payment_events',{id:event.id}))return;
      const object=event.data.object;
      if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)&&object.payment_status==='paid'){
        const order=await db.one('orders',{stripe_session:object.id});
        if(!order)throw fail(409,'Unknown checkout session; retry after order reconciliation');
        if(object.amount_total!==order.amount||object.currency!==order.currency||object.metadata?.orderId!==order.id)throw fail(409,'Payment does not match order');
        const intent=typeof object.payment_intent==='string'?object.payment_intent:object.payment_intent?.id||null;
        if(!intent)throw fail(400,'Paid Checkout must reference a PaymentIntent');
        if(order.payment_intent&&order.payment_intent!==intent)throw fail(409,'Payment intent does not match order');
        const reversal=intent?await lockIntent(intent):null;
        const status=order.status==='refunded'||reversal?.fully_refunded?'refunded':reversal?.amount_refunded||order.status==='partially_refunded'?'partially_refunded':'paid';
        await db.update('orders',{id:order.id},{$set:{status,...(intent?{payment_intent:intent}:{})}});
        if(status==='refunded')await library.revoke(order.id);else await library.grant(order);
      }
      if(event.type==='charge.refunded'){
        const intent=typeof object.payment_intent==='string'?object.payment_intent:object.payment_intent?.id;
        if(intent&&Number.isInteger(object.amount_refunded)&&object.amount_refunded>0&&Number.isInteger(object.amount)){
          await lockIntent(intent);
          await db.update('payment_reversals',{payment_intent:intent},{$max:{fully_refunded:Number(object.refunded===true&&object.amount_refunded>=object.amount),amount_refunded:object.amount_refunded}});
          const reversal=await db.one('payment_reversals',{payment_intent:intent}),order=await db.one('orders',{payment_intent:intent});
          if(order){await db.update('orders',{id:order.id},{$set:{status:reversal.fully_refunded?'refunded':'partially_refunded'}});if(reversal.fully_refunded)await library.revoke(order.id);}
        }
      }
      if(['checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type))await db.update('orders',{stripe_session:object.id,status:'pending'},{$set:{status:'failed'}});
      await db.insert('payment_events',{id:event.id,created_at:Date.now()});
    });
  }
  async function webhook(req,res){
    if(!stripe||!config.webhookSecret)throw fail(503,'Stripe is not configured');
    let event;try{event=stripe.webhooks.constructEvent(req.body,req.headers['stripe-signature'],config.webhookSecret);}catch{throw fail(400,'Invalid Stripe signature');}
    if(event.livemode!==false)throw fail(400,'Only Stripe test events are accepted');
    if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)&&event.data.object.mode!=='payment')throw fail(400,'Unexpected Checkout mode');
    try{await process(event);}catch(error){
      // Concurrent event/intent creation can produce a duplicate-key error rather
      // than a labelled write conflict. Retry against a fresh snapshot.
      if(error.code!==11000)throw error;
      if(!await db.one('payment_events',{id:event.id}))await process(event);
    }res.json({received:true});
  }
  async function checkout(req,res){
    if(req.body?.articleId)return checkoutArticle(req,res);
    if(!stripe||!config.webhookSecret)throw fail(503,'Stripe test checkout and its webhook must both be configured');
    const {bookId,attemptId=randomUUID()}=z.object({bookId:z.uuid(),attemptId:z.uuid().optional()}).strict().parse(req.body);
    let order=await db.one('orders',{user_id:req.user.id,checkout_attempt:attemptId});
    if(order&&order.book_id!==bookId)throw fail(409,'Checkout attempt belongs to another book');
    if(order&&order.status!=='pending')throw fail(409,'This checkout attempt is already complete. Start a new purchase.');
    const owned=await db.aggregate('entitlements',[
      {$match:{user_id:req.user.id,revoked_at:null}},
      {$lookup:{from:'orders',localField:'order_id',foreignField:'id',as:'order'}},{$unwind:'$order'},
      {$match:{'order.user_id':req.user.id,'order.book_id':bookId,'order.status':{$in:['paid','partially_refunded']}}},{$limit:1}
    ]);
    if(owned.length)throw fail(409,'You already own this book. Open My Library to download it.');
    if(order?.stripe_session&&order.checkout_url)return res.status(201).json({orderId:order.id,checkoutUrl:order.checkout_url});
    if(!order){
    const book=await db.one('content',{id:bookId,kind:'books',published_payload:{$ne:null}});
    if(!book)throw fail(404,'Book not found');
    const data=contentSchema.parse(book.published_payload);
    await privateBooks.validateReferences('books',book.id,data);
    if(!data.digitalAvailable||!data.priceMinor||!data.currency)throw fail(409,'Book is not available for digital purchase');
    const id=randomUUID();
    const checkoutPayload={mode:'payment',customer_email:req.user.email,metadata:{orderId:id},integration_identifier:integrationIdentifier,
      line_items:[{price_data:{currency:data.currency,unit_amount:data.priceMinor,product_data:{name:(data.translations[req.user.language]||data.translations.ur||data.translations.en).title,description:`PDF editions: ${Object.keys(data.digitalFileIds||{}).join(', ')}`}},quantity:1}],
      success_url:`${config.origin}/${req.user.language}/orders/${id}?checkout=returned`,cancel_url:`${config.origin}/${req.user.language}/books/${data.slug}`};
    try{await db.transaction(async()=>{
      await db.insert('orders',{id,user_id:req.user.id,book_id:bookId,amount:data.priceMinor,currency:data.currency,status:'pending',created_at:Date.now(),checkout_attempt:attemptId,checkout_payload:checkoutPayload});
      for(const [language,fileId]of Object.entries(data.digitalFileIds||{}))await db.insert('order_editions',{order_id:id,file_id:fileId,language,title:(data.translations[language]||data.translations.ur||data.translations.en).title});
    });}catch(error){if(error.code!==11000)throw error;}
    order=await db.one('orders',{user_id:req.user.id,checkout_attempt:attemptId});
    if(!order||order.book_id!==bookId)throw fail(409,'Checkout attempt could not be reconciled');
    }
    try{
      const session=await stripe.checkout.sessions.create(order.checkout_payload,{idempotencyKey:order.id});
      if(session.livemode!==false||session.mode!=='payment'||!session.url?.startsWith('https://checkout.stripe.com/'))throw new Error('Unexpected Stripe session');
      await db.update('orders',{id:order.id},{$set:{stripe_session:session.id,checkout_url:session.url}});res.status(201).json({orderId:order.id,checkoutUrl:session.url});
    }catch{throw fail(502,'Checkout unavailable; order retained for reconciliation');}
  }
  async function checkoutArticle(req,res){
    if(!stripe||!config.webhookSecret)throw fail(503,'Stripe test checkout and its webhook must both be configured');
    const {articleId,attemptId=randomUUID()}=z.object({articleId:z.uuid(),attemptId:z.uuid().optional()}).strict().parse(req.body);
    let order=await db.one('orders',{user_id:req.user.id,checkout_attempt:attemptId});
    if(order&&order.article_id!==articleId)throw fail(409,'Checkout attempt belongs to another item');
    if(order&&order.status!=='pending')throw fail(409,'This checkout attempt is already complete.');
    if(await articles.owned(req.user.id,articleId))throw fail(409,'You already own this article. Open My Articles to read it.');
    if(order?.stripe_session&&order.checkout_url)return res.status(201).json({orderId:order.id,checkoutUrl:order.checkout_url});
    if(!order){
      const article=await db.one('content',{id:articleId,kind:'articles',published_payload:{$ne:null}});
      if(!article)throw fail(404,'Article not found');
      const data=contentSchema.parse(article.published_payload);
      if(!data.paid||!data.priceMinor||!data.currency)throw fail(409,'Article is not available for purchase');
      const id=randomUUID(),checkoutPayload={mode:'payment',customer_email:req.user.email,metadata:{orderId:id},integration_identifier:integrationIdentifier,
        line_items:[{price_data:{currency:data.currency,unit_amount:data.priceMinor,product_data:{name:(data.translations[req.user.language]||data.translations.en||data.translations.ur).title,description:'Article reading and narration access'}},quantity:1}],
        success_url:`${config.origin}/${req.user.language}/orders/${id}?checkout=returned`,cancel_url:`${config.origin}/${req.user.language}/articles/${data.slug}`};
      try{await db.transaction(async()=>{
        await db.insert('orders',{id,user_id:req.user.id,article_id:articleId,content_kind:'articles',amount:data.priceMinor,currency:data.currency,status:'pending',created_at:Date.now(),checkout_attempt:attemptId,checkout_payload:checkoutPayload});
        await db.insert('article_editions',{order_id:id,article_id:articleId,payload:data});
      });}catch(error){if(error.code!==11000)throw error;}
      order=await db.one('orders',{user_id:req.user.id,checkout_attempt:attemptId});
      if(!order||order.article_id!==articleId)throw fail(409,'Checkout attempt could not be reconciled');
    }
    try{
      const session=await stripe.checkout.sessions.create(order.checkout_payload,{idempotencyKey:order.id});
      if(session.livemode!==false||session.mode!=='payment'||!session.url?.startsWith('https://checkout.stripe.com/'))throw new Error('Unexpected Stripe session');
      await db.update('orders',{id:order.id},{$set:{stripe_session:session.id,checkout_url:session.url}});
      res.status(201).json({orderId:order.id,checkoutUrl:session.url});
    }catch{throw fail(502,'Checkout unavailable; order retained for reconciliation');}
  }
  return{webhook,checkout};
}
