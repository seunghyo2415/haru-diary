// 서버(Supabase): 로그인, 친구, 공개 일기 올리기, 댓글, 본 기록, 알림함
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { SB_KEY, SB_URL } from './config';
import type { Entry } from './data';
import { readPhoto64, savePhotoBase64 } from './store';

export const CLOUD_READY = !!(SB_URL && SB_KEY);
export const BUCKET = 'diary-photos';
export const sb: SupabaseClient | null = CLOUD_READY
  ? createClient(SB_URL, SB_KEY, { auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'haru.auth' } })
  : null;

export type Friend = { id: string; nickname: string; status: 'pending' | 'accepted'; incoming: boolean; notify_posts: boolean; since: string };
export type Profile = { id: string; nickname: string; friend_code: string };
export type RemoteEntry = { id: string; author: string; date: string; title: string; body: string; mood: string | null; weather: string | null; photos: string[];
  visibility: string; created_at: string; updated_at: string; author_profile?: { nickname: string } | null; comments?: { count: number }[] };

export const thumbPath = (p: string) => p.replace(/\.jpg$/, '_t.jpg');

export function b64ToBytes(b64: string) {
  const bin = atob(b64.replace(/[^A-Za-z0-9+/=]/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesToB64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(s);
}

export function authErr(e: any) {
  const m = (e && e.message) || '';
  if (/Invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 맞지 않아요.';
  if (/already registered|already exists/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요.';
  if (/Password should be|at least 6/i.test(m)) return '비밀번호는 6자 이상이어야 해요.';
  if (/Email not confirmed/i.test(m)) return '이메일 인증을 아직 안 했어요. 메일함의 인증 링크를 눌러 주세요.';
  if (/valid email|invalid format|is invalid/i.test(m)) return '이메일 주소를 다시 확인해 주세요.';
  if (/rate limit|too many/i.test(m)) return '잠시 후 다시 시도해 주세요. (요청이 너무 많아요)';
  if (/Network request failed|Failed to fetch/i.test(m)) return '인터넷 연결을 확인해 주세요.';
  return '문제가 생겼어요: ' + m;
}

export async function getProfile(u: User): Promise<Profile | null> {
  const { data } = await sb!.from('profiles').select('*').eq('id', u.id).maybeSingle();
  return data as Profile | null;
}
export async function myFriends(): Promise<Friend[]> {
  const { data, error } = await sb!.rpc('my_friends'); if (error) throw error; return (data || []) as Friend[];
}
export async function unreadCount() {
  const { count } = await sb!.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false); return count || 0;
}

/** 공개 일기 올리기 / 나만 보기로 바꾸면 서버에서 지우기. 바뀐 일기를 돌려준다 */
export async function syncEntry(e: Entry, uid: string): Promise<Entry> {
  const s = sb!;
  const next: Entry = { ...e, photos: e.photos.map((p) => ({ ...p })) };
  if (next.visibility === 'private') {
    if (next.remoteId) await deleteRemote(next.remoteId, uid);
    next.remoteId = null; next.photos.forEach((p) => { delete p.remote; });
  } else {
    if (!next.remoteId) next.remoteId = (await import('./data')).uuid();
    const dir = `${uid}/${next.remoteId}/`;
    const paths: string[] = [];
    for (const p of next.photos) {
      if (!p.remote || !p.remote.startsWith(dir)) {
        const name = `${dir}${p.id}.jpg`;
        const up1 = await s.storage.from(BUCKET).upload(name, b64ToBytes(await readPhoto64(p)).buffer as ArrayBuffer, { contentType: 'image/jpeg', upsert: true });
        if (up1.error) throw up1.error;
        const up2 = await s.storage.from(BUCKET).upload(thumbPath(name), b64ToBytes(await readPhoto64(p, true)).buffer as ArrayBuffer, { contentType: 'image/jpeg', upsert: true });
        if (up2.error) throw up2.error;
        p.remote = name;
      }
      paths.push(p.remote!);
    }
    const { error } = await s.rpc('save_shared_entry', { p_id: next.remoteId, p_date: next.date, p_title: next.title || '', p_body: next.text || '', p_mood: next.mood, p_weather: next.weather,
      p_visibility: next.visibility, p_audience: next.visibility === 'selected' ? next.audience : [], p_photos: paths });
    if (error) throw error;
    const { data: files } = await s.storage.from(BUCKET).list(`${uid}/${next.remoteId}`, { limit: 100 });
    const keep = new Set(paths.flatMap((p) => [p, thumbPath(p)]));
    const orphans = (files || []).map((f) => `${uid}/${next.remoteId}/${f.name}`).filter((n) => !keep.has(n));
    if (orphans.length) await s.storage.from(BUCKET).remove(orphans);
  }
  next.sync = 'ok';
  return next;
}
export async function deleteRemote(id: string, uid: string) {
  const s = sb!;
  const { data: files } = await s.storage.from(BUCKET).list(`${uid}/${id}`, { limit: 100 });
  if (files && files.length) await s.storage.from(BUCKET).remove(files.map((f) => `${uid}/${id}/${f.name}`));
  const { error } = await s.from('shared_entries').delete().eq('id', id);
  if (error) throw error;
}

/** 새 휴대폰에서 로그인하면 서버에 올린 내 공개 일기를 가져온다 */
export async function pullMine(uid: string, has: (date: string) => boolean): Promise<Entry[]> {
  const s = sb!;
  const { data, error } = await s.from('shared_entries').select('*, entry_audience(user_id)').eq('author', uid);
  if (error) throw error;
  const out: Entry[] = [];
  for (const r of (data || []) as any[]) {
    if (has(r.date)) continue;
    const photos = [];
    for (const path of r.photos || []) {
      const f = await s.storage.from(BUCKET).download(path); if (f.error) continue;
      const t = await s.storage.from(BUCKET).download(thumbPath(path));
      const toB64 = async (b: Blob) => bytesToB64(new Uint8Array(await b.arrayBuffer()));
      const p = await savePhotoBase64(await toB64(f.data), t.error ? null : await toB64(t.data));
      photos.push({ ...p, remote: path });
    }
    out.push({ date: r.date, title: r.title, text: r.body, mood: r.mood, weather: r.weather, photos, visibility: r.visibility,
      audience: (r.entry_audience || []).map((a: any) => a.user_id), remoteId: r.id, sync: 'ok', createdAt: Date.parse(r.created_at), updatedAt: Date.parse(r.updated_at) });
  }
  return out;
}

const signed = new Map<string, { url: string; exp: number }>();
export async function signUrls(paths: string[]) {
  const need = paths.filter((p) => { const x = signed.get(p); return !x || x.exp < Date.now(); });
  if (need.length) {
    const { data } = await sb!.storage.from(BUCKET).createSignedUrls(need, 3600);
    (data || []).forEach((d: any) => { if (d.signedUrl) signed.set(d.path, { url: d.signedUrl, exp: Date.now() + 3300e3 }); });
  }
  return paths.map((p) => signed.get(p)?.url || '');
}

export async function feed(uid: string) {
  const { data, error } = await sb!.from('shared_entries')
    .select('id,author,date,title,body,mood,weather,photos,visibility,created_at,updated_at,author_profile:profiles!shared_entries_author_fkey(nickname),comments(count)')
    .neq('author', uid).order('date', { ascending: false }).order('updated_at', { ascending: false }).limit(80);
  if (error) throw error;
  const rows = (data || []) as unknown as RemoteEntry[];
  let viewed = new Set<string>();
  if (rows.length) {
    const { data: v } = await sb!.from('entry_views').select('entry_id').eq('viewer', uid).in('entry_id', rows.map((r) => r.id));
    viewed = new Set((v || []).map((x: any) => x.entry_id));
  }
  return { rows, viewed };
}
export async function remoteEntry(id: string) {
  const { data, error } = await sb!.from('shared_entries').select('*, author_profile:profiles!shared_entries_author_fkey(nickname)').eq('id', id).maybeSingle();
  if (error) throw error; return data as RemoteEntry | null;
}
export type Comment = { id: number; body: string; created_at: string; author: string; p: { nickname: string } | null };
export type View_ = { viewer: string; first_viewed_at: string; last_viewed_at: string; view_count: number; p: { nickname: string } | null };
export async function social(entryId: string, mine: boolean) {
  const c = await sb!.from('comments').select('id,body,created_at,author,p:profiles!comments_author_fkey(nickname)').eq('entry_id', entryId).order('created_at');
  if (c.error) throw c.error;
  let views: View_[] | null = null;
  if (mine) {
    const v = await sb!.from('entry_views').select('viewer,first_viewed_at,last_viewed_at,view_count,p:profiles!entry_views_viewer_fkey(nickname)').eq('entry_id', entryId).order('last_viewed_at', { ascending: false });
    views = (v.data || []) as unknown as View_[];
  }
  return { comments: (c.data || []) as unknown as Comment[], views };
}
export async function markReadFor(entryId: string) { await sb!.from('notifications').update({ read: true }).eq('entry_id', entryId).eq('read', false); }
export async function delFriendship(me: string, other: string) {
  const { error } = await sb!.from('friendships').delete().or(`and(requester.eq.${me},addressee.eq.${other}),and(requester.eq.${other},addressee.eq.${me})`);
  if (error) throw error;
}
