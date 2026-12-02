// 일기 보기 (내 일기 · 친구 일기), 댓글 · 본 사람, 사진 크게 보기
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VIS, ago, fmtLong, fmtShort, fmtTime, moodOf, parseKey, weatherOf } from '../data';
import { fullUri, kv } from '../store';
import { Comment, View_, markReadFor, remoteEntry, RemoteEntry, sb, signUrls, social } from '../cloud';
import { useApp } from '../state';
import { Avatar, Btn, Paper, T, Tag, useLook, useUi } from '../ui';
import { Circle } from './Book';

function Header({ left, title, right }: { left: React.ReactNode; title?: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8 }}>
      {left}<T serif bold s={19} center style={{ flex: 1 }} numberOfLines={1}>{title || ''}</T>{right || <View style={{ width: 40 }} />}
    </View>
  );
}
function DateHead({ date, mood, weather, who }: { date: string; mood: string | null; weather: string | null; who?: React.ReactNode }) {
  const d = parseKey(date), mo = moodOf(mood), we = weatherOf(weather);
  return (
    <View style={{ alignItems: 'center', marginTop: 6, marginBottom: 18 }}>
      {who}
      <T c="ink2" s={13} style={{ letterSpacing: 1 }}>{d.getFullYear()}</T>
      <T serif bold s={26}>{fmtLong(date)}</T>
      {(mo || we) && <T c="ink2" s={14} style={{ marginTop: 6 }}>{mo ? `${mo[1]} ${mo[2]}` : ''}{mo && we ? '  ·  ' : ''}{we ? `${we[1]} ${we[2]}` : ''}</T>}
    </View>
  );
}
function Gallery({ uris, onOpen }: { uris: string[]; onOpen: (u: string) => void }) {
  if (!uris.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToAlignment="center" decelerationRate="fast"
      contentContainerStyle={{ gap: 14, paddingHorizontal: 20, paddingVertical: 10, paddingBottom: 24, flexGrow: 1, justifyContent: 'center' }} style={{ marginHorizontal: -16 }}>
      {uris.map((u, i) => (
        <Pressable key={u + i} onPress={() => onOpen(u)} style={{ width: 260, backgroundColor: '#fff', padding: 8, paddingBottom: 28, borderRadius: 4, elevation: 5, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, transform: [{ rotate: i % 2 ? '1.4deg' : '-1.6deg' }] }}>
          <Image source={{ uri: u }} style={{ width: '100%', aspectRatio: 1, borderRadius: 2, backgroundColor: '#eee' }} contentFit="cover" transition={200} />
        </Pressable>
      ))}
    </ScrollView>
  );
}
function Lined({ title, text }: { title?: string; text: string }) {
  const { t, f } = useLook();
  const [h, setH] = useState(0);
  const n = Math.max(4, Math.round(h / f.lh));
  return (
    <Paper tape style={{ paddingTop: 26 }}>
      {!!title && <T hand bold s={f.size * 1.2} style={{ paddingBottom: 6, marginBottom: 6, borderBottomWidth: 2, borderBottomColor: t.line }}>{title}</T>}
      <View>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
          {Array.from({ length: n }, (_, i) => <View key={i} style={{ height: f.lh, borderBottomWidth: 1, borderBottomColor: t.line }} />)}
        </View>
        <T hand s={f.size} onLayout={(e) => setH(e.nativeEvent.layout.height)} style={{ lineHeight: f.lh, minHeight: f.lh * 4 }} selectable>{text}</T>
      </View>
    </Paper>
  );
}

/* ---------- 내 일기 ---------- */
export function MyEntry({ date }: { date: string }) {
  const app = useApp(); const ui = useUi(); const ins = useSafeAreaInsets();
  const [cur, setCur] = useState(date);
  const e = app.entries[cur];
  useEffect(() => { if (e?.remoteId && app.user) markReadFor(e.remoteId).then(app.refreshUnread).catch(() => {}); }, [cur]);
  if (!e) return null;
  const keys = Object.keys(app.entries).sort(); const i = keys.indexOf(cur);
  const v = VIS[e.visibility || 'private'];
  const aud = e.visibility === 'selected' ? e.audience.map((id) => app.friends.find((x) => x.id === id)?.nickname).filter(Boolean) : [];
  const del = async () => {
    if (!(await ui.ask(`${fmtLong(cur)} 일기를 지울까요?\n지운 일기는 되돌릴 수 없어요.${e.remoteId ? '\n(친구에게 공개한 글과 댓글도 함께 지워져요)' : ''}`, '지우기', true))) return;
    app.pop(); await app.remove(cur); await kv.del('draft'); ui.toast('일기를 지웠어요');
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: ins.top + 12, paddingBottom: ins.bottom + 30 }}>
      <Header left={<Circle onPress={app.pop}>✕</Circle>} right={<View style={{ flexDirection: 'row', gap: 8 }}>
        <Circle dim={i <= 0} onPress={() => setCur(keys[i - 1])}>‹</Circle><Circle dim={i >= keys.length - 1} onPress={() => setCur(keys[i + 1])}>›</Circle></View>} />
      <DateHead date={cur} mood={e.mood} weather={e.weather} />
      <View style={{ alignItems: 'center', marginTop: -8, marginBottom: 14, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        <Tag text={`${v[0]} ${v[1]}${aud.length ? ' · ' + aud.join(', ') : ''}`} />{e.sync === 'pending' && <Tag text="📡 올리는 중" />}
      </View>
      <Gallery uris={e.photos.map((p) => fullUri(p))} onOpen={(uri) => app.push({ kind: 'viewer', uri })} />
      <Lined title={e.title} text={e.text} />
      {e.visibility !== 'private' && e.remoteId && <Social entryId={e.remoteId} mine />}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
        <Btn title="🗑 지우기" onPress={del} style={{ flex: 1 }} />
        <Btn kind="primary" title="✏️ 고치기" onPress={() => app.openWrite(cur)} style={{ flex: 1 }} />
      </View>
      <T c="ink2" s={11} center style={{ marginTop: 14 }}>처음 쓴 날 {fmtTime(e.createdAt)}{e.updatedAt !== e.createdAt ? ` · 고친 날 ${fmtTime(e.updatedAt)}` : ''}</T>
    </ScrollView>
  );
}

/* ---------- 친구 일기 ---------- */
export function FriendEntry({ id }: { id: string }) {
  const app = useApp(); const ins = useSafeAreaInsets();
  const [r, setR] = useState<RemoteEntry | null | 'none'>(null);
  const [uris, setUris] = useState<string[]>([]);
  useEffect(() => {
    (async () => {
      try {
        const x = await remoteEntry(id);
        if (!x) { setR('none'); return; }
        setUris(await signUrls(x.photos || [])); setR(x);
        sb!.rpc('record_view', { p_entry: id }).then(() => {});
      } catch { setR('none'); }
      markReadFor(id).then(app.refreshUnread).catch(() => {});
    })();
  }, [id]);
  const nick = r && r !== 'none' ? r.author_profile?.nickname || '친구' : '';
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: ins.top + 12, paddingBottom: ins.bottom + 30 }}>
      <Header left={<Circle onPress={app.pop}>✕</Circle>} title={nick ? `${nick}님의 일기` : ''} />
      {r === null && <T c="ink2" center style={{ padding: 30 }}>불러오는 중…</T>}
      {r === 'none' && <View style={{ alignItems: 'center', padding: 36 }}><T s={40}>🙈</T><T c="ink2" center style={{ lineHeight: 24 }}>볼 수 없는 일기예요.{'\n'}지워졌거나 공개 범위가 바뀌었어요.</T></View>}
      {r && r !== 'none' && <>
        <DateHead date={r.date} mood={r.mood} weather={r.weather} who={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}><Avatar name={nick} id={r.author} /><T bold>{nick}</T></View>} />
        <Gallery uris={uris.filter(Boolean)} onOpen={(uri) => app.push({ kind: 'viewer', uri })} />
        <Lined title={r.title} text={r.body} />
        <Social entryId={id} mine={false} />
        <T c="ink2" s={11} center style={{ marginTop: 14 }}>{fmtTime(r.created_at)}에 올림{r.updated_at !== r.created_at ? ` · ${fmtTime(r.updated_at)} 고침` : ''}</T>
      </>}
    </ScrollView>
  );
}

/* ---------- 댓글 · 본 사람 ---------- */
function Social({ entryId, mine }: { entryId: string; mine: boolean }) {
  const app = useApp(); const ui = useUi(); const { t } = useLook();
  const [data, setData] = useState<{ comments: Comment[]; views: View_[] | null } | null | 'err'>(null);
  const [msg, setMsg] = useState(''); const [sending, setSending] = useState(false);
  const load = () => social(entryId, mine).then(setData).catch(() => setData('err'));
  useEffect(() => { if (app.user) load(); }, [entryId, app.user?.id]);
  if (!app.user) return <T c="ink2" s={13} center style={{ marginTop: 18 }}>로그인하면 친구 반응을 볼 수 있어요</T>;
  if (data === null) return <T c="ink2" s={13} center style={{ marginTop: 18 }}>친구 반응 불러오는 중…</T>;
  if (data === 'err') return <T c="ink2" s={13} center style={{ marginTop: 18 }}>친구 반응을 불러오지 못했어요</T>;
  const send = async () => {
    const body = msg.trim(); if (!body) return;
    setSending(true);
    const { error } = await sb!.from('comments').insert({ entry_id: entryId, author: app.user!.id, body });
    setSending(false);
    if (error) { ui.notice('댓글을 남기지 못했어요. 인터넷 연결을 확인해 주세요.'); return; }
    setMsg(''); load();
  };
  const delC = async (id: number) => {
    if (!(await ui.ask('이 댓글을 지울까요?', '지우기', true))) return;
    const { error } = await sb!.from('comments').delete().eq('id', id);
    if (error) ui.notice('지우지 못했어요.'); else load();
  };
  return (
    <View style={{ marginTop: 18, gap: 14 }}>
      {data.views && (
        <Paper>
          <T bold>👀 {data.views.length ? `${data.views.length}명이 봤어요` : '아직 아무도 안 봤어요'}</T>
          {data.views.map((x) => { const nm = x.p?.nickname || '(친구 아님)'; return (
            <View key={x.viewer} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, marginTop: 4 }}>
              <Avatar name={nm} id={x.viewer} /><T style={{ flex: 1 }} s={13}>{nm}</T>
              <T c="ink2" s={11.5} style={{ textAlign: 'right' }}>{x.view_count > 1 ? `처음 ${fmtShort(x.first_viewed_at)}\n최근 ${fmtShort(x.last_viewed_at)} · ${x.view_count}번` : fmtShort(x.first_viewed_at)}</T>
            </View>); })}
        </Paper>
      )}
      <Paper>
        <T bold>💬 댓글 {data.comments.length || ''}</T>
        <View style={{ gap: 10, marginTop: 10 }}>
          {data.comments.map((x) => { const nm = x.p?.nickname || '(알 수 없음)'; const me = x.author === app.user!.id; return (
            <View key={x.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Avatar name={nm} id={x.author} />
              <View style={{ flex: 1, backgroundColor: me ? t.accent2 : t.bg, borderRadius: 16, borderTopLeftRadius: 4, paddingVertical: 9, paddingHorizontal: 12 }}>
                <T s={12.5} bold>{nm} <T c="ink2" s={11}>{ago(x.created_at)}</T></T>
                <T s={14} style={{ marginTop: 3, lineHeight: 21 }} selectable>{x.body}</T>
              </View>
              {(me || mine) && <Pressable hitSlop={8} onPress={() => delC(x.id)} style={{ paddingTop: 6 }}><T c="ink2" s={13}>✕</T></Pressable>}
            </View>); })}
          {!data.comments.length && <T c="ink2" s={12.5}>첫 댓글을 남겨 보세요 🙂</T>}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
          <TextInput value={msg} onChangeText={setMsg} multiline maxLength={1000} placeholder={mine ? '답글 남기기' : '따뜻한 한마디 남기기'} placeholderTextColor={t.ink2}
            style={{ flex: 1, borderWidth: 2, borderColor: t.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: t.bg, color: t.ink, fontFamily: 'GowunDodum_400Regular', fontSize: 14, maxHeight: 120 }} />
          <Btn small kind="primary" title="등록" onPress={send} disabled={sending} />
        </View>
      </Paper>
    </View>
  );
}

/* ---------- 사진 크게 ---------- */
export function Viewer({ uri }: { uri: string }) {
  const app = useApp();
  return (
    <Pressable onPress={app.pop} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' }}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
    </Pressable>
  );
}
