import { timingSafeEqual } from 'node:crypto';
import * as webpush from 'web-push';
import { signedIn } from './chat.js';

// Only real browser push services; never an arbitrary address.
export const isPushService = (url) => {
  try { const u = new URL(url); return u.protocol === 'https:' && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname); }
  catch { return false; }
};
export const vapid = () => (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  ? { subject: 'https://jarvis-psi-blush.vercel.app', publicKey: process.env.VAPID_PUBLIC_KEY.trim(), privateKey: process.env.VAPID_PRIVATE_KEY.trim() } : null);

const send = (sub, title, body, url) => webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
  JSON.stringify({ title: String(title).slice(0, 150), body: String(body ?? '').slice(0, 400), url: /^\/#\/[a-z]+$/.test(url) ? url : '/' }), { vapidDetails: vapid(), TTL: 3600, urgency: 'high', timeout: 8000 });

/** Called by the database schedule. */
export async function alertSend(req, res) {
  const expected = Buffer.from(process.env.ALERT_SECRET?.trim() ?? ''), given = Buffer.from(String(req.headers['x-alert-secret'] ?? ''));
  if (!expected.length || !vapid()) return res.status(503).json({ error: 'Alerts are not set up.' });
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return res.status(401).json({ error: 'Not allowed.' });
  if (!isPushService(req.body?.endpoint)) return res.status(400).json({ error: 'Unknown push service.' });
  try { await send(req.body, req.body.title, req.body.body, req.body.url); res.json({ sent: true }); }
  catch (e) { console.error('Alert failed:', e.statusCode ?? e.message); res.status(502).json({ error: 'The push service refused the alert.' }); }
}

/** A test alert to the signed-in user's own devices. */
export async function alertTest(req, res) {
  try {
    const who = await signedIn(req, res);
    if (!who) return;
    if (!vapid()) return res.status(503).json({ error: 'Alert keys are not set on the server.' });
    const { data, error } = await who.sb.from('push_subscriptions').select('endpoint,p256dh,auth');
    if (error) return res.status(500).json({ error: 'Alerts are not set up in the database.' });
    const results = await Promise.allSettled(data.filter((s) => isPushService(s.endpoint)).map((s) => send(s, 'JARVIS', 'Alerts are working.')));
    const sent = results.filter((r) => r.status === 'fulfilled').length;
    results.forEach((r) => r.status === 'rejected' && console.error('Test alert failed:', r.reason.statusCode ?? r.reason.message));
    if (!sent) return res.status(502).json({ error: 'No alert could be sent. Turn alerts off and on again.' });
    res.json({ sent });
  } catch (e) { console.error('Test alert failed:', e.message); res.status(500).json({ error: 'Could not send a test alert.' }); }
}
