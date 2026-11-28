import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';

export function createMailer(config, request = fetch) {
  const transport = config.mailMode === 'smtp' ? nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_PORT === '465',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  }) : null;
  return async ({ to, subject, text }) => {
    if (config.mailMode === 'resend') {
      const response = await request('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: {Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type':'application/json'},
        body: JSON.stringify({from: config.mailFrom, to: [to], subject, text}),
      });
      if (!response.ok) {
        const detail=await response.json?.().catch(()=>null);
        const description=typeof detail?.message==='string'?detail.message.toLowerCase():'';
        const reason=description.includes('only send testing emails')?'test_recipient_restricted'
          :description.includes('domain')&&(description.includes('not verified')||description.includes('verify a domain'))?'sender_domain_unverified'
          :response.status===429?'rate_limited'
          :response.status===401?'authentication_or_scope'
          :'provider_rejected';
        throw Object.assign(new Error('Email provider rejected delivery. Check sender verification and quota.'),{
          provider:'resend',providerStatus:Number.isInteger(response.status)?response.status:null,deliveryReason:reason,
        });
      }
      return;
    }
    if (transport) return transport.sendMail({ from: process.env.MAIL_FROM, to, subject, text });
    if (config.production) throw new Error('SMTP required in production');
    const dir = resolve(config.mailDirectory);
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, `${Date.now()}-${randomUUID()}.json`), JSON.stringify({ to, subject, text }, null, 2), { mode: 0o600 });
  };
}
