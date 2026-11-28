// Access is derived from a confirmed paid invoice period, never a client flag.
// Subscription Checkout and webhook synchronization are the next implementation chunk.
export function membershipAllowsArticles(record, now=Date.now()) {
  return Boolean(record && record.plan==='articles-monthly' && record.livemode===false &&
    ['active','past_due'].includes(record.status) && record.revoked_at==null &&
    typeof record.stripe_subscription_id==='string' && record.stripe_subscription_id.startsWith('sub_') &&
    typeof record.last_paid_invoice_id==='string' && record.last_paid_invoice_id.startsWith('in_') &&
    Number.isFinite(record.paid_period_start) && record.paid_period_start<=now &&
    Number.isFinite(record.paid_through) && record.paid_through>now);
}

export function createMemberships({db}) {
  const find=userId=>db.one('memberships',{user_id:userId});
  async function active(userId){return membershipAllowsArticles(await find(userId));}
  async function status(req,res){
    const record=await find(req.user.id);
    res.set('Cache-Control','private, no-store').json({
      active:membershipAllowsArticles(record),
      status:record?.status||'none',
      plan:record?.plan||null,
      paidThrough:Number.isFinite(record?.paid_through)?record.paid_through:null,
      cancelAtPeriodEnd:record?.cancel_at_period_end===true,
      checkoutEnabled:false,
    });
  }
  return {active,status};
}
