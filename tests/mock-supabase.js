// 테스트용 가짜 supabase-js (메모리)
const S = window.__SB;
const clone = x => JSON.parse(JSON.stringify(x));
const now = () => new Date().toISOString();
const prof = id => S.profiles.find(p => p.id === id);
const isFriend = (a, b) => S.friends.some(f => f.status === 'accepted' && ((f.requester === a && f.addressee === b) || (f.requester === b && f.addressee === a)));
const canView = (e, u) => e.author === u || (isFriend(e.author, u) && (e.visibility === 'friends' || S.audience.some(a => a.entry_id === e.id && a.user_id === u)));
function visible(t, rows) {
  const me = S.me;
  if (t === 'shared_entries') return rows.filter(r => canView(r, me));
  if (t === 'notifications' || t === 'reminders' || t === 'push_subscriptions') return rows.filter(r => r.user_id === me);
  if (t === 'comments') return rows.filter(c => canView(S.entries.find(e => e.id === c.entry_id) || {}, me));
  if (t === 'entry_views') return rows.filter(v => v.viewer === me || (S.entries.find(e => e.id === v.entry_id) || {}).author === me);
  if (t === 'friendships') return rows.filter(f => f.requester === me || f.addressee === me);
  return rows;
}
function decorate(t, r) {
  r = { ...r };
  if (t === 'shared_entries') { r.author_profile = { nickname: prof(r.author).nickname }; r.comments = [{ count: S.comments.filter(c => c.entry_id === r.id).length }]; r.entry_audience = S.audience.filter(a => a.entry_id === r.id).map(a => ({ user_id: a.user_id })); }
  if (t === 'comments') r.p = { nickname: prof(r.author).nickname };
  if (t === 'entry_views') r.p = { nickname: prof(r.viewer).nickname };
  if (t === 'notifications') r.a = r.actor ? { nickname: prof(r.actor).nickname } : null;
  return r;
}
const TB = { shared_entries: 'entries', notifications: 'notifs', reminders: 'reminders', push_subscriptions: 'subs', comments: 'comments', entry_views: 'views', friendships: 'friends', friend_prefs: 'prefs', profiles: 'profiles' };
let seq = 1000;
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.ord = []; }
  select(c, o) { this.sel = true; this.opts = o || {}; return this; }
  eq(k, v) { this.f.push(r => r[k] === v); return this; }
  neq(k, v) { this.f.push(r => r[k] !== v); return this; }
  in(k, a) { this.f.push(r => a.includes(r[k])); return this; }
  or(s) { const groups = [...s.matchAll(/and\(([^)]*)\)/g)].map(m => m[1].split(',').map(c => c.split('.eq.')));
    this.f.push(r => groups.some(g => g.every(([k, v]) => r[k] === v))); return this; }
  order(k, o) { this.ord.push([k, !o || o.ascending !== false]); return this; }
  limit(n) { this.lim = n; return this; }
  maybeSingle() { this.one = 1; return this; } single() { this.one = 1; return this; }
  insert(v) { this.op = 'insert'; this.val = v; return this; } update(v) { this.op = 'update'; this.val = v; return this; }
  upsert(v) { this.op = 'upsert'; this.val = v; return this; } delete() { this.op = 'delete'; return this; }
  then(a, b) { return new Promise(r => setTimeout(r, 30)).then(() => this.exec()).then(a, b); }
  exec() {
    const arr = S[TB[this.t]];
    const match = r => this.f.every(fn => fn(r));
    if (this.op === 'insert') { for (const v of [].concat(this.val)) { const row = { id: v.id || (this.t === 'reminders' ? crypto.randomUUID() : seq++), created_at: now(), ...v };
      if (this.t === 'comments') { const e = S.entries.find(x => x.id === row.entry_id); if (!canView(e, S.me)) return { error: { message: 'rls' } }; if (e.author !== S.me) S.notifs.push({ id: seq++, user_id: e.author, kind: 'comment', actor: S.me, entry_id: e.id, body: row.body, read: false, created_at: now() }); }
      arr.push(row); } return { data: null, error: null }; }
    if (this.op === 'upsert') { for (const v of [].concat(this.val)) {
      const key = this.t === 'friend_prefs' ? (r => r.user_id === v.user_id && r.friend_id === v.friend_id) : (r => r.endpoint === v.endpoint);
      const i = arr.findIndex(key); if (i >= 0) Object.assign(arr[i], v); else arr.push({ ...v }); } return { data: null, error: null }; }
    const rows = visible(this.t, arr.filter(match));
    if (this.op === 'update') { rows.forEach(r => Object.assign(r, this.val)); return { data: null, error: null }; }
    if (this.op === 'delete') { rows.forEach(r => arr.splice(arr.indexOf(r), 1)); return { data: null, error: null }; }
    let out = rows.map(r => decorate(this.t, r));
    for (const [k, asc] of [...this.ord].reverse()) out.sort((x, y) => (x[k] > y[k] ? 1 : x[k] < y[k] ? -1 : 0) * (asc ? 1 : -1));
    if (this.lim) out = out.slice(0, this.lim);
    if (this.opts && this.opts.head) return { count: out.length, data: null, error: null };
    out = clone(out);
    return { data: this.one ? out[0] || null : out, error: null };
  }
}
const rpcs = {
  my_friends() { return S.friends.filter(f => f.requester === S.me || f.addressee === S.me).map(f => { const o = f.requester === S.me ? f.addressee : f.requester;
    const pr = S.prefs.find(p => p.user_id === S.me && p.friend_id === o); return { id: o, nickname: prof(o).nickname, status: f.status, incoming: f.addressee === S.me, notify_posts: pr ? pr.notify_posts : true, since: f.created_at }; }); },
  request_friend({ code }) { const t = S.profiles.find(p => p.friend_code === code); if (!t) return 'not_found'; if (t.id === S.me) return 'self';
    S.friends.push({ id: seq++, requester: S.me, addressee: t.id, status: 'pending', created_at: now() }); return 'requested'; },
  accept_friend({ other }) { const f = S.friends.find(f => f.requester === other && f.addressee === S.me); if (f) f.status = 'accepted'; },
  save_shared_entry(p) { let e = S.entries.find(x => x.id === p.p_id);
    const row = { id: p.p_id, author: S.me, date: p.p_date, title: p.p_title, body: p.p_body, mood: p.p_mood, weather: p.p_weather, visibility: p.p_visibility, photos: p.p_photos, updated_at: now() };
    if (e) Object.assign(e, row); else S.entries.push({ ...row, created_at: now() });
    S.audience = S.audience.filter(a => a.entry_id !== p.p_id).concat((p.p_audience || []).map(u => ({ entry_id: p.p_id, user_id: u }))); S.saved = (S.saved || 0) + 1; },
  record_view({ p_entry }) { const v = S.views.find(v => v.entry_id === p_entry && v.viewer === S.me); if (v) { v.view_count++; v.last_viewed_at = now(); } else S.views.push({ entry_id: p_entry, viewer: S.me, first_viewed_at: now(), last_viewed_at: now(), view_count: 1 }); },
  vapid_public_key() { return null; },
};
const listeners = [];
export function createClient() {
  const session = () => S.me ? { user: { id: S.me, email: S.email } } : null;
  return {
    from: t => new Q(t),
    rpc: async (n, a) => { await new Promise(r => setTimeout(r, 30)); return { data: rpcs[n](a || {}) ?? null, error: null }; },
    auth: {
      getSession: async () => ({ data: { session: session() } }),
      onAuthStateChange: fn => { listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
      signUp: async ({ email, password, options }) => { S.me = 'me-0000'; S.email = email; S.profiles.push({ id: S.me, nickname: options.data.nickname, friend_code: 'ME1234' }); listeners.forEach(f => f('SIGNED_IN', session())); return { data: { session: session() }, error: null }; },
      signInWithPassword: async () => ({ error: { message: 'Invalid login credentials' } }),
      signOut: async () => { S.me = null; listeners.forEach(f => f('SIGNED_OUT', null)); return {}; },
      resetPasswordForEmail: async () => ({}),
    },
    storage: { from: () => ({
      upload: async (name, blob) => { S.files[name] = blob; return { error: null }; },
      list: async prefix => ({ data: Object.keys(S.files).filter(k => k.startsWith(prefix + '/')).map(k => ({ name: k.slice(prefix.length + 1) })) }),
      remove: async names => { names.forEach(n => delete S.files[n]); return {}; },
      download: async p => S.files[p] ? { data: S.files[p] } : { error: { message: 'nf' } },
      createSignedUrls: async paths => ({ data: paths.map(p => ({ path: p, signedUrl: S.files[p] ? URL.createObjectURL(S.files[p]) : '' })) }),
    }) },
  };
}
