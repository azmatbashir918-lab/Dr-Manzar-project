import Stripe from 'stripe';
export const STRIPE_API_VERSION='2026-10-28.endive';
export function createStripeClient(key){
  if(!key)return null;
  if(!/^(sk|rk|rkcs)_test_/.test(key))throw new Error('Only Stripe test keys are accepted in this development release');
  return new Stripe(key,{apiVersion:STRIPE_API_VERSION,maxNetworkRetries:2,timeout:15000});
}
