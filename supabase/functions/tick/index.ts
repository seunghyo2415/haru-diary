// =====================================================================
//  하루한장 일기 · 알림 서버 (Supabase Edge Function 이름: tick)
//  1분마다 실행되어
//   1) 친구 글/댓글/친구 신청 알림을 푸시로 보내고
//   2) 정해 둔 시각이 된 "일기 쓰기 알람"을 보냅니다.
//  외부 라이브러리 없이 표준 WebCrypto 로 Web Push(RFC 8291, VAPID) 를 구현했습니다.
// =====================================================================

const APP_URL = 'https://seunghyo2415.github.io/haru-diary/';
const REMINDER_WINDOW_MIN = 15; // 정각을 놓쳐도 15분 안이면 보냄

// ---------- 날짜 계산 (알람) ----------
export function localNow(now: Date, tz: string) {
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short',
  }).formatToParts(now)) parts[p.type] = p.value;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute),
    dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday),
  };
}
const dayNum = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 864e5); };
const weekNum = (d: string) => Math.floor((dayNum(d) + 4) / 7); // 일요일 시작 주 번호 (1970-01-01 = 목)

export type Reminder = {
  id: string; user_id: string; at_time: string; label: string; repeat: string; days: number[];
  start_date: string; tz: string; enabled: boolean; last_sent_on: string | null;
};
export function isDue(r: Reminder, now: Date): { due: boolean; date: string } {
  const L = localNow(now, r.tz || 'Asia/Seoul');
  const no = { due: false, date: L.date };
  if (!r.enabled || r.last_sent_on === L.date) return no;
  const [h, m] = r.at_time.split(':').map(Number);
  const diff = L.minutes - (h * 60 + m);
  if (diff < 0 || diff >= REMINDER_WINDOW_MIN) return no;
  if (r.repeat === 'once') return { due: L.date === r.start_date, date: L.date };
  if (r.repeat === 'daily') return { due: true, date: L.date };
  if (!(r.days || []).includes(L.dow)) return no;
  if (r.repeat === 'weekly') return { due: true, date: L.date };
  if (r.repeat === 'biweekly') {
    const w = weekNum(L.date) - weekNum(r.start_date);
    return { due: w >= 0 && w % 2 === 0, date: L.date };
  }
  return no;
}

// ---------- Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) ----------
const enc = new TextEncoder();
export function b64u(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s: string): Uint8Array {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out;
}
const concat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

export async function generateVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return {
    publicKey: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)),
    privateJwk: JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey)),
  };
}

export async function encryptPayload(payload: Uint8Array, p256dh: string, authSecret: string) {
  const uaPublic = unb64u(p256dh);
  const auth = unb64u(authSecret);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))));
  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0); new DataView(header.buffer).setUint32(16, 4096); header[20] = asPublic.length; header.set(asPublic, 21);
  return concat(header, ct);
}

export async function vapidAuth(endpoint: string, publicKey: string, privateJwk: string, subject: string) {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(privateJwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${publicKey}`;
}

export type Sub = { endpoint: string; p256dh: string; auth: string };
export async function sendPush(sub: Sub, data: unknown, vapid: { publicKey: string; privateJwk: string }) {
  const body = await encryptPayload(enc.encode(JSON.stringify(data)), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuth(sub.endpoint, vapid.publicKey, vapid.privateJwk, APP_URL),
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high',
    },
    body,
  });
  await res.arrayBuffer().catch(() => {});
  return res.status;
}

// ---------- 알림 문구 ----------
export function messageFor(kind: string, nick: string, body: string, entryId: string | null) {
  const n = nick || '친구';
  switch (kind) {
    case 'entry': return { title: `${n}님이 일기를 작성했어요 📔`, body: body || '새 일기를 읽어 보세요', url: `${APP_URL}#e=${entryId}` };
    case 'comment': return { title: `${n}님이 댓글을 남겼어요 💬`, body, url: `${APP_URL}#e=${entryId}` };
    case 'friend_request': return { title: `${n}님이 친구 신청을 보냈어요 👋`, body: '친구 탭에서 수락할 수 있어요', url: `${APP_URL}#friends` };
    case 'friend_accept': return { title: `${n}님과 친구가 되었어요 🤝`, body: '이제 서로의 일기를 나눌 수 있어요', url: `${APP_URL}#friends` };
    default: return { title: '하루한장 일기', body, url: APP_URL };
  }
}

// ---------- Supabase REST (service role) ----------
function db() {
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const h = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  return async (path: string, init: RequestInit & { prefer?: string } = {}) => {
    const res = await fetch(`${url}/rest/v1/${path}`, { ...init, headers: { ...h, ...(init.prefer ? { Prefer: init.prefer } : {}) } });
    const text = await res.text();
    if (!res.ok) throw new Error(`${res.status} ${path}: ${text}`);
    return text ? JSON.parse(text) : null;
  };
}

async function handle(req: Request): Promise<Response> {
  const q = db();
  const cfg = Object.fromEntries(((await q('app_config?select=key,value')) as { key: string; value: string }[]).map((r) => [r.key, r.value]));
  if (!cfg.tick_secret || req.headers.get('x-tick-secret') !== cfg.tick_secret) return new Response('forbidden', { status: 403 });

  // 푸시 키가 없으면 처음 한 번 만든다
  if (!cfg.vapid_public || !cfg.vapid_private) {
    const k = await generateVapidKeys();
    await q('app_config?on_conflict=key', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: JSON.stringify([{ key: 'vapid_public', value: k.publicKey }, { key: 'vapid_private', value: k.privateJwk }]) });
    const again = Object.fromEntries(((await q('app_config?select=key,value')) as { key: string; value: string }[]).map((r) => [r.key, r.value]));
    cfg.vapid_public = again.vapid_public; cfg.vapid_private = again.vapid_private;
  }
  const vapid = { publicKey: cfg.vapid_public, privateJwk: cfg.vapid_private };

  const subsCache = new Map<string, Sub[]>();
  const subsOf = async (uid: string) => {
    if (!subsCache.has(uid)) subsCache.set(uid, await q(`push_subscriptions?select=endpoint,p256dh,auth&user_id=eq.${uid}`));
    return subsCache.get(uid)!;
  };
  let sent = 0, failed = 0;
  const pushTo = async (uid: string, msg: unknown) => {
    for (const s of await subsOf(uid)) {
      try {
        const st = await sendPush(s, msg, vapid);
        if (st === 404 || st === 410) await q(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' });
        else if (st >= 400) { failed++; console.error('push', st, s.endpoint.slice(0, 60)); } else sent++;
      } catch (e) { failed++; console.error('push error', e); }
    }
  };

  // 1) 친구 알림
  const since = new Date(Date.now() - 864e5).toISOString();
  await q(`notifications?pushed=eq.false&created_at=lt.${since}`, { method: 'PATCH', body: JSON.stringify({ pushed: true }) });
  const pending = await q(`notifications?select=id&pushed=eq.false&order=id&limit=300`) as { id: number }[];
  if (pending.length) {
    const claimed = await q(`notifications?id=in.(${pending.map((p) => p.id).join(',')})&pushed=eq.false&select=id,user_id,kind,entry_id,body,actor_profile:profiles!notifications_actor_fkey(nickname)`,
      { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify({ pushed: true }) }) as
      { user_id: string; kind: string; entry_id: string | null; body: string; actor_profile: { nickname: string } | null }[];
    for (const n of claimed) await pushTo(n.user_id, { ...messageFor(n.kind, n.actor_profile?.nickname ?? '', n.body, n.entry_id), tag: `${n.kind}-${n.entry_id ?? ''}` });
  }

  // 2) 일기 쓰기 알람
  const now = new Date();
  const reminders = await q('reminders?select=*&enabled=eq.true') as Reminder[];
  for (const r of reminders) {
    const { due, date } = isDue(r, now);
    if (!due) continue;
    const patch: Record<string, unknown> = { last_sent_on: date };
    if (r.repeat === 'once') patch.enabled = false;
    const won = await q(`reminders?id=eq.${r.id}&or=(last_sent_on.is.null,last_sent_on.neq.${date})`, { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify(patch) });
    if (!won.length) continue; // 다른 실행이 이미 보냄
    await pushTo(r.user_id, { title: r.label || '오늘의 일기 쓸 시간이에요 ✍️', body: '오늘 하루는 어땠나요? 몇 줄만 남겨 볼까요?', url: APP_URL, tag: `reminder-${r.id}` });
  }

  return new Response(JSON.stringify({ ok: true, sent, failed }), { headers: { 'Content-Type': 'application/json' } });
}

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D?.serve) D.serve((req: Request) => handle(req).catch((e) => { console.error(e); return new Response(String(e), { status: 500 }); }));
