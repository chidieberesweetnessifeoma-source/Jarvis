import { supabase } from './data';

const toBytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toUrl = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const current = async () => (supported() ? (await navigator.serviceWorker.ready).pushManager.getSubscription() : null);

export async function enable(publicKey: string) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications were not allowed. Turn them on for JARVIS in iPad Settings > Notifications.');
  const manager = (await navigator.serviceWorker.ready).pushManager;
  await (await manager.getSubscription())?.unsubscribe(); // a fresh one always matches the current key
  const sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
  const { endpoint, keys } = sub.toJSON();
  const { error } = await supabase!.from('push_subscriptions').upsert({ endpoint, p256dh: keys!.p256dh, auth: keys!.auth, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }, { onConflict: 'endpoint' });
  if (error) { await sub.unsubscribe(); throw new Error(/schema cache|does not exist/i.test(error.message) ? 'Run 0003_alerts.sql in Supabase first.' : error.message); }
}
export async function disable() {
  const sub = await current();
  if (!sub) return;
  const { error } = await supabase!.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  if (error) throw new Error(error.message);
  await sub.unsubscribe();
}

/** Makes the server's keys on this device, so no one else ever sees them. */
export async function makeKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    VAPID_PUBLIC_KEY: toUrl(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    VAPID_PRIVATE_KEY: jwk.d!,
    ALERT_SECRET: toUrl(crypto.getRandomValues(new Uint8Array(32))),
  };
}
