import * as T from '../supabase/functions/tick/index.ts';
import ece from 'http_ece';
import crypto from 'node:crypto';
// 1) 암호화 → http_ece 로 복호화
const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
const auth = crypto.randomBytes(16);
const msg = { title: '민지님이 일기를 작성했어요 📔', body: '오늘은 맑음', url: 'x#e=1' };
const body = await T.encryptPayload(new TextEncoder().encode(JSON.stringify(msg)), T.b64u(ua.getPublicKey()), T.b64u(auth));
const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: auth });
console.log('decrypt ok:', JSON.parse(plain.toString()).title === msg.title);
// 2) VAPID 서명 검증
const k = await T.generateVapidKeys();
const h = await T.vapidAuth('https://fcm.googleapis.com/fcm/send/abc', k.publicKey, k.privateJwk, 'https://x/');
const [, jwt, kk] = h.match(/^vapid t=([^,]+), k=(.+)$/);
const [hd, pl, sg] = jwt.split('.');
const pub = await crypto.webcrypto.subtle.importKey('raw', T.unb64u(kk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
console.log('vapid sig ok:', await crypto.webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, T.unb64u(sg), new TextEncoder().encode(hd + '.' + pl)), JSON.parse(Buffer.from(pl, 'base64url')).aud, 'pubkey bytes', T.unb64u(k.publicKey).length);
// 3) 알람 판정
const base = { id: '1', user_id: 'u', label: '', tz: 'Asia/Seoul', enabled: true, last_sent_on: null, days: [1, 3], start_date: '2026-11-30' };
const at = (iso) => new Date(iso); // KST = UTC+9
const cases = [
  ['daily 21:30 at 21:30', { ...base, at_time: '21:30:00', repeat: 'daily' }, '2026-12-02T12:30:00Z', true],
  ['daily 21:30 at 21:44', { ...base, at_time: '21:30:00', repeat: 'daily' }, '2026-12-02T12:44:00Z', true],
  ['daily 21:30 at 21:45', { ...base, at_time: '21:30:00', repeat: 'daily' }, '2026-12-02T12:45:00Z', false],
  ['daily already sent', { ...base, at_time: '21:30:00', repeat: 'daily', last_sent_on: '2026-12-02' }, '2026-12-02T12:31:00Z', false],
  ['weekly Mon/Wed on Wed', { ...base, at_time: '07:00', repeat: 'weekly' }, '2026-12-01T22:00:00Z', true],
  ['weekly Mon/Wed on Thu', { ...base, at_time: '07:00', repeat: 'weekly' }, '2026-12-02T22:00:00Z', false],
  ['biweekly start wk, Wed', { ...base, at_time: '07:00', repeat: 'biweekly' }, '2026-12-01T22:00:00Z', true],
  ['biweekly next wk, Wed', { ...base, at_time: '07:00', repeat: 'biweekly' }, '2026-12-08T22:00:00Z', false],
  ['biweekly +2wk, Mon', { ...base, at_time: '07:00', repeat: 'biweekly' }, '2026-12-13T22:00:00Z', true],
  ['once on date', { ...base, at_time: '09:00', repeat: 'once', start_date: '2026-12-03' }, '2026-12-03T00:00:00Z', true],
  ['once other date', { ...base, at_time: '09:00', repeat: 'once', start_date: '2026-12-03' }, '2026-12-04T00:00:00Z', false],
  ['disabled', { ...base, at_time: '21:30', repeat: 'daily', enabled: false }, '2026-12-02T12:30:00Z', false],
];
let bad = 0;
for (const [n, r, t, want] of cases) { const got = T.isDue(r, at(t)).due; if (got !== want) { bad++; console.log('FAIL', n, got); } }
console.log('reminder cases:', cases.length - bad, '/', cases.length);
