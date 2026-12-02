// 앱 전체 상태: 일기 · 설정 · 로그인/친구 · 화면 이동
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { Entry, diaryToday } from './data';
import { deletePhotoFiles, kv, loadEntries, saveEntries } from './store';
import { CLOUD_READY, deleteRemote, Friend, getProfile, myFriends, Profile, pullMine, sb, syncEntry, unreadCount } from './cloud';

export type Settings = { theme: string; font: string; lastBackup: number; nudgeHidden: number };
export type Tab = 'write' | 'book' | 'friends' | 'set';
export type Overlay = { kind: 'detail'; date: string } | { kind: 'remote'; id: string } | { kind: 'inbox' } | { kind: 'viewer'; uri: string } | { kind: 'reminder'; id: string | null };

type App = {
  ready: boolean;
  entries: Record<string, Entry>;
  put: (e: Entry) => Promise<void>;
  putMany: (list: Entry[]) => Promise<void>;
  remove: (date: string) => Promise<void>;
  settings: Settings; setSettings: (p: Partial<Settings>) => void;
  tab: Tab; setTab: (t: Tab) => void;
  writeDate: string; writeAuto: boolean; openWrite: (date?: string) => void;
  overlays: Overlay[]; push: (o: Overlay) => void; pop: () => void; popAll: () => void; replaceTop: (o: Overlay) => void;
  // 서버
  user: User | null; profile: Profile | null; friends: Friend[]; unread: number;
  refreshFriends: () => Promise<void>; refreshUnread: () => Promise<void>; refreshProfile: () => Promise<void>;
  syncOne: (e: Entry) => Promise<Entry>; syncPending: () => Promise<void>;
  friendsSeg: 'feed' | 'manage'; setFriendsSeg: (s: 'feed' | 'manage') => void;
  stamp: { date: string; msg: string } | null; setStamp: (s: { date: string; msg: string } | null) => void;
};
const Ctx = createContext<App>(null as any);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const ref = useRef(entries); ref.current = entries;
  const [settings, setS] = useState<Settings>({ theme: 'auto', font: 'gaegu', lastBackup: 0, nudgeHidden: 0 });
  const [tab, setTab] = useState<Tab>('write');
  const [writeDate, setWriteDate] = useState(diaryToday());
  const [writeAuto, setWriteAuto] = useState(true);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [unread, setUnread] = useState(0);
  const [friendsSeg, setFriendsSeg] = useState<'feed' | 'manage'>('feed');
  const [stamp, setStamp] = useState<{ date: string; msg: string } | null>(null);
  const userRef = useRef<User | null>(null); userRef.current = user;

  useEffect(() => {
    (async () => {
      const [all, s] = await Promise.all([loadEntries(), kv.get<Partial<Settings>>('settings', {})]);
      setEntries(all); ref.current = all; setS((p) => ({ ...p, ...s })); setReady(true);
    })();
  }, []);

  const commit = (next: Record<string, Entry>) => { ref.current = next; setEntries(next); return saveEntries(next); };
  const put = useCallback(async (e: Entry) => { await commit({ ...ref.current, [e.date]: e }); }, []);
  const putMany = useCallback(async (list: Entry[]) => { const n = { ...ref.current }; list.forEach((e) => { n[e.date] = e; }); await commit(n); }, []);
  const remove = useCallback(async (date: string) => {
    const e = ref.current[date]; if (!e) return;
    const n = { ...ref.current }; delete n[date]; await commit(n);
    for (const p of e.photos) await deletePhotoFiles(p).catch(() => {});
    if (e.remoteId) { const q = await kv.get<string[]>('pendingDeletes', []); q.push(e.remoteId); await kv.set('pendingDeletes', q); syncPending(); }
  }, []);
  const setSettings = (p: Partial<Settings>) => setS((s) => { const n = { ...s, ...p }; kv.set('settings', n); return n; });

  const openWrite = (date?: string) => { setWriteAuto(!date); setWriteDate(date || diaryToday()); setOverlays([]); setTab('write'); };
  const push = (o: Overlay) => setOverlays((l) => [...l, o]);
  const pop = () => setOverlays((l) => l.slice(0, -1));
  const popAll = () => setOverlays([]);
  const replaceTop = (o: Overlay) => setOverlays((l) => [...l.slice(0, -1), o]);

  /* ---------- 서버 ---------- */
  const refreshProfile = async () => { if (userRef.current) setProfile(await getProfile(userRef.current)); };
  const refreshFriends = async () => { if (userRef.current) setFriends(await myFriends()); };
  const refreshUnread = async () => { if (userRef.current) setUnread(await unreadCount()); };
  const syncOne = async (e: Entry) => {
    const u = userRef.current; if (!u) throw new Error('login');
    const next = await syncEntry(e, u.id);
    if (ref.current[e.date] && ref.current[e.date].updatedAt === e.updatedAt) await put(next);
    return next;
  };
  const syncing = useRef(false);
  const syncPending = async () => {
    const u = userRef.current; if (!u || syncing.current) return;
    syncing.current = true;
    try {
      const dels = await kv.get<string[]>('pendingDeletes', []);
      for (const id of [...dels]) { try { await deleteRemote(id, u.id); dels.splice(dels.indexOf(id), 1); await kv.set('pendingDeletes', dels); } catch {} }
      for (const e of Object.values(ref.current)) if (e.sync === 'pending') { try { await syncOne(e); } catch {} }
    } finally { syncing.current = false; }
  };
  useEffect(() => {
    if (!CLOUD_READY || !sb) return;
    const onUser = async (u: User | null) => {
      if ((u?.id || null) === (userRef.current?.id || null)) return;
      userRef.current = u; setUser(u); setProfile(null); setFriends([]); setUnread(0);
      if (!u) return;
      await Promise.all([refreshProfile(), refreshFriends(), refreshUnread()]).catch(() => {});
      syncPending();
      pullMine(u.id, (d) => !!ref.current[d]).then((list) => { if (list.length) putMany(list); }).catch(() => {});
    };
    sb.auth.getSession().then(({ data }) => onUser(data.session?.user || null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => { onUser(s?.user || null); });
    const app = AppState.addEventListener('change', (st) => { if (st === 'active' && userRef.current) { refreshUnread().catch(() => {}); refreshFriends().catch(() => {}); syncPending(); } });
    const iv = setInterval(() => { if (AppState.currentState === 'active' && userRef.current) refreshUnread().catch(() => {}); }, 60000);
    return () => { sub.subscription.unsubscribe(); app.remove(); clearInterval(iv); };
  }, []);

  return (
    <Ctx.Provider value={{ ready, entries, put, putMany, remove, settings, setSettings, tab, setTab, writeDate, writeAuto, openWrite, overlays, push, pop, popAll, replaceTop,
      user, profile, friends, unread, refreshFriends, refreshUnread, refreshProfile, syncOne, syncPending, friendsSeg, setFriendsSeg, stamp, setStamp }}>
      {children}
    </Ctx.Provider>
  );
}
