// 친구 탭: 로그인 · 친구 일기 · 친구 관리 · 알림함
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOW, ago, moodOf, parseKey } from '../data';
import { CLOUD_READY, RemoteEntry, authErr, delFriendship, feed, sb, signUrls, thumbPath } from '../cloud';
import { WEB_URL } from '../config';
import { useApp } from '../state';
import { Avatar, Btn, Field, Paper, Seg, T, Tag, useLook, useUi } from '../ui';
import { Circle, HL } from './Book';

export default function Friends() {
  const app = useApp(); const { t } = useLook();
  const incoming = app.friends.filter((f) => f.status === 'pending' && f.incoming).length;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12 }}>
        <T serif bold s={23}>친구</T>
        {app.user && <Pressable onPress={() => app.push({ kind: 'inbox' })} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.paper, alignItems: 'center', justifyContent: 'center', elevation: 2 }}>
          <T s={18}>🔔</T>
          {app.unread > 0 && <View style={{ position: 'absolute', top: 2, right: 2, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: t.stamp, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
            <T s={10} bold style={{ color: '#fff' }}>{app.unread > 99 ? '99+' : app.unread}</T></View>}
        </Pressable>}
      </View>
      {!CLOUD_READY ? <Notice emoji="🌱" title="친구 기능 준비 중이에요" body={'서버가 연결되면 친구와 일기를 나누고, 댓글을 달고, 알림을 받을 수 있어요.\n(나만 보는 일기는 지금도 그대로 쓸 수 있어요)'} />
        : !app.user ? <Auth />
        : <>
          <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
            <Seg value={app.friendsSeg} onChange={app.setFriendsSeg} items={[['feed', '📖 친구 일기'], ['manage', `👥 친구 관리${incoming ? ` (${incoming})` : ''}`]]} />
          </View>
          {app.friendsSeg === 'feed' ? <Feed /> : <Manage />}
        </>}
    </View>
  );
}

function Notice({ emoji, title, body }: { emoji: string; title: string; body: string }) {
  return <View style={{ padding: 16 }}><Paper><View style={{ alignItems: 'center', padding: 8 }}><T s={40}>{emoji}</T><T bold style={{ marginVertical: 6 }}>{title}</T><T c="ink2" center style={{ lineHeight: 22 }}>{body}</T></View></Paper></View>;
}

function Auth() {
  const ui = useUi();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [nick, setNick] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const go = async () => {
    if (!email.trim() || !pw) { ui.toast('이메일과 비밀번호를 적어 주세요'); return; }
    if (mode === 'signup' && !nick.trim()) { ui.toast('닉네임을 적어 주세요'); return; }
    ui.busy(mode === 'signup' ? '가입하는 중…' : '로그인하는 중…');
    try {
      if (mode === 'signup') {
        const { data, error } = await sb!.auth.signUp({ email: email.trim(), password: pw, options: { data: { nickname: nick.trim() } } });
        ui.busy(null);
        if (error) return ui.notice(authErr(error));
        if (!data.session) return ui.notice('가입 확인 메일을 보냈어요 📮\n메일의 링크를 누른 뒤 로그인해 주세요.');
        ui.toast(`${nick.trim()}님, 환영해요! 🎉`);
      } else {
        const { error } = await sb!.auth.signInWithPassword({ email: email.trim(), password: pw });
        ui.busy(null);
        if (error) return ui.notice(authErr(error));
        ui.toast('로그인했어요 👋');
      }
    } catch (e) { ui.busy(null); ui.notice(authErr(e)); }
  };
  const forgot = async () => {
    if (!email.trim()) { ui.toast('이메일을 먼저 적어 주세요'); return; }
    const { error } = await sb!.auth.resetPasswordForEmail(email.trim(), { redirectTo: WEB_URL });
    ui.notice(error ? authErr(error) : '비밀번호를 다시 정하는 메일을 보냈어요 📮');
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Paper>
        <T bold s={16}>{mode === 'login' ? '로그인' : '처음이에요? 가입하기'}</T>
        <T c="ink2" s={12.5} style={{ marginTop: 4, marginBottom: 14, lineHeight: 19 }}>로그인하면 친구와 일기를 나누고, 댓글을 주고받을 수 있어요. 나만 보는 일기는 로그인과 상관없이 이 휴대폰에만 저장돼요.</T>
        <Seg value={mode} onChange={setMode} items={[['login', '로그인'], ['signup', '가입하기']]} />
        <View style={{ gap: 8, marginTop: 14 }}>
          {mode === 'signup' && <Field value={nick} onChangeText={setNick} placeholder="닉네임 (친구에게 보이는 이름)" maxLength={20} />}
          <Field value={email} onChangeText={setEmail} placeholder="이메일" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <Field value={pw} onChangeText={setPw} placeholder="비밀번호 (6자 이상)" secureTextEntry autoComplete={mode === 'login' ? 'password' : 'new-password'} onSubmitEditing={go} />
        </View>
        <Btn kind="primary" title={mode === 'login' ? '로그인' : '가입하고 시작하기'} onPress={go} style={{ marginTop: 14 }} />
        {mode === 'login' && <Pressable onPress={forgot} style={{ alignSelf: 'center', marginTop: 12 }}><T c="ink2" s={12} style={{ textDecorationLine: 'underline' }}>비밀번호를 잊었어요</T></Pressable>}
      </Paper>
    </ScrollView>
  );
}

function Feed() {
  const app = useApp(); const { t, f } = useLook();
  const [rows, setRows] = useState<RemoteEntry[] | null>(null);
  const [viewed, setViewed] = useState<Set<string>>(new Set());
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [q, setQ] = useState(''); const [err, setErr] = useState(false); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await feed(app.user!.id); setRows(r.rows); setViewed(r.viewed); setErr(false);
      const withPh = r.rows.filter((x) => x.photos?.[0]);
      const urls = await signUrls(withPh.map((x) => thumbPath(x.photos[0])));
      setThumbs(Object.fromEntries(withPh.map((x, i) => [x.id, urls[i]])));
    } catch { setErr(true); }
  }, [app.user?.id]);
  useEffect(() => { load(); }, [load, app.overlays.length]);
  const ql = q.trim().toLowerCase();
  const list = (rows || []).filter((r) => !ql || (r.title || '').toLowerCase().includes(ql) || (r.body || '').toLowerCase().includes(ql) || (r.author_profile?.nickname || '').toLowerCase().includes(ql));
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120, gap: 12 }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} colors={[t.accent]} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.paper, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4, elevation: 1 }}>
        <T>🔍</T><TextInput value={q} onChangeText={setQ} placeholder="친구 일기에서 찾기 (제목·내용·이름)" placeholderTextColor={t.ink2} style={{ flex: 1, color: t.ink, fontFamily: 'GowunDodum_400Regular', fontSize: 14, paddingVertical: 8 }} />
      </View>
      {rows === null && !err && <T c="ink2" center style={{ padding: 30 }}>불러오는 중…</T>}
      {err && !rows && <Notice emoji="📡" title="불러오지 못했어요" body="인터넷 연결을 확인하고 아래로 당겨 새로고침해 주세요." />}
      {rows && !list.length && <View style={{ alignItems: 'center', padding: 36 }}><T s={40}>{ql ? '🔎' : app.friends.some((x) => x.status === 'accepted') ? '📭' : '🤝'}</T>
        <T c="ink2" center style={{ marginTop: 6 }}>{ql ? '찾는 일기가 없어요.' : app.friends.some((x) => x.status === 'accepted') ? '아직 친구가 공개한 일기가 없어요.' : '친구를 추가하면 친구가 공개한 일기가 여기에 보여요.'}</T></View>}
      {list.map((r) => {
        const d = parseKey(r.date); const nick = r.author_profile?.nickname || '친구'; const cc = r.comments?.[0]?.count || 0;
        return (
          <Pressable key={r.id} onPress={() => { setViewed((s) => new Set(s).add(r.id)); app.push({ kind: 'remote', id: r.id }); }}
            style={({ pressed }) => ({ flexDirection: 'row', gap: 14, backgroundColor: t.paper, borderRadius: 18, padding: 14, elevation: 2, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
            <View style={{ width: 44, alignItems: 'center', borderRightWidth: 1, borderStyle: 'dashed', borderRightColor: t.line, paddingRight: 12 }}>
              <T serif bold s={24}>{d.getDate()}</T><T c="ink2" s={11}>{d.getMonth() + 1}월 {DOW[d.getDay()]}</T><T s={20} style={{ marginTop: 4 }}>{moodOf(r.mood)?.[1] || ''}</T>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}><Avatar name={nick} id={r.author} /><T bold s={12.5}>{nick}</T>{!viewed.has(r.id) && <Tag strong text="NEW" />}</View>
              {!!r.title && <HL hand bold s={f.size * 0.95} numberOfLines={1} text={r.title} q={q.trim()} />}
              <HL hand s={f.size * 0.86} numberOfLines={3} style={{ lineHeight: f.size * 1.3 }} text={r.body || (r.title ? '' : '📷 사진 일기')} q={q.trim()} />
              <T c="ink2" s={11} style={{ marginTop: 6 }}>{ago(r.updated_at)}{cc ? ` · 💬 ${cc}` : ''}{r.visibility === 'selected' ? ' · 🎯 나에게만 보여준 일기' : ''}</T>
            </View>
            {thumbs[r.id] ? <Image source={{ uri: thumbs[r.id] }} style={{ width: 64, height: 64, borderRadius: 12, alignSelf: 'center', backgroundColor: t.chip }} contentFit="cover" /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Manage() {
  const app = useApp(); const ui = useUi(); const { t } = useLook();
  const [code, setCode] = useState('');
  const p = app.profile;
  const acc = app.friends.filter((f) => f.status === 'accepted'), inc = app.friends.filter((f) => f.status === 'pending' && f.incoming), out = app.friends.filter((f) => f.status === 'pending' && !f.incoming);
  const run = async (fn: () => Promise<void>) => { try { await fn(); await app.refreshFriends(); } catch { ui.notice('처리하지 못했어요. 인터넷 연결을 확인해 주세요.'); } };
  const add = () => run(async () => {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) { ui.toast('6자리 코드를 확인해 주세요'); return; }
    const { data, error } = await sb!.rpc('request_friend', { code: c }); if (error) throw error;
    ui.toast(({ not_found: '그 코드의 친구를 찾지 못했어요 🤔', self: '내 코드예요 🙂', already: '이미 친구예요!', pending: '이미 신청했어요. 수락을 기다려 주세요.', requested: '친구 신청을 보냈어요 💌', accepted: '친구가 되었어요 🤝' } as any)[data] || data, 2600);
    setCode('');
  });
  const Row = ({ f, children, sub }: { f: { id: string; nickname: string }; children: React.ReactNode; sub: string }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.line }}>
      <Avatar name={f.nickname} id={f.id} size={40} /><View style={{ flex: 1 }}><T bold>{f.nickname}</T><T c="ink2" s={11.5}>{sub}</T></View>{children}
    </View>
  );
  const Ico = ({ s, onPress, off }: { s: string; onPress: () => void; off?: boolean }) => <Pressable onPress={onPress} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.chip, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.45 : 1 }}><T s={16}>{s}</T></Pressable>;
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120, gap: 14 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Paper style={{ alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Avatar name={p?.nickname} id={app.user?.id} size={40} /><T bold s={17}>{p?.nickname || ''}</T></View>
        <T c="ink2" s={12.5} style={{ marginTop: 10 }}>내 친구 코드</T>
        <T serif bold s={34} c="accent" style={{ letterSpacing: 7, marginVertical: 4 }}>{p?.friend_code || '------'}</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignSelf: 'stretch' }}>
          <Btn title="📋 코드 복사" style={{ flex: 1 }} onPress={async () => { await Clipboard.setStringAsync(p?.friend_code || ''); ui.toast('코드를 복사했어요'); }} />
          <Btn kind="primary" title="💌 초대 보내기" style={{ flex: 1 }} onPress={() => Share.share({ message: `하루한장 일기에서 친구해요! 📔\n내 친구 코드: ${p?.friend_code}\n${WEB_URL}#add=${p?.friend_code}` })} />
        </View>
      </Paper>
      <Paper>
        <T bold>친구 추가</T>
        <T c="ink2" s={12.5} style={{ marginVertical: 6, lineHeight: 19 }}>친구에게 받은 6자리 코드를 넣으면 친구 신청이 가요. 친구가 수락하면 서로 친구가 돼요.</T>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Field value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder="예: K7P2QX" maxLength={6} autoCapitalize="characters" style={{ flex: 1, letterSpacing: 3 }} onSubmitEditing={add} />
          <Btn kind="primary" title="신청" onPress={add} />
        </View>
      </Paper>
      {!!inc.length && <><T c="ink2" s={12.5} style={{ marginLeft: 4 }}>받은 친구 신청 {inc.length}</T>
        <Paper style={{ paddingVertical: 4 }}>{inc.map((f) => <Row key={f.id} f={f} sub={`${ago(f.since)} 신청`}>
          <Btn small title="거절" onPress={async () => { if (await ui.ask(`${f.nickname}님의 친구 신청을 거절할까요?`, '네')) run(() => delFriendship(app.user!.id, f.id)); }} />
          <Btn small kind="primary" title="수락" onPress={() => run(async () => { const { error } = await sb!.rpc('accept_friend', { other: f.id }); if (error) throw error; ui.toast(`${f.nickname}님과 친구가 되었어요 🤝`); })} />
        </Row>)}</Paper></>}
      <T c="ink2" s={12.5} style={{ marginLeft: 4 }}>내 친구 {acc.length}명 · 🔔 = 새 일기 알림 받기</T>
      <Paper style={{ paddingVertical: 4 }}>
        {acc.map((f) => <Row key={f.id} f={f} sub={f.notify_posts ? '새 일기 알림 받는 중' : '알림 끔'}>
          <Ico s={f.notify_posts ? '🔔' : '🔕'} off={!f.notify_posts} onPress={() => run(async () => {
            const v = !f.notify_posts; const { error } = await sb!.from('friend_prefs').upsert({ user_id: app.user!.id, friend_id: f.id, notify_posts: v }); if (error) throw error;
            ui.toast(v ? `${f.nickname}님 새 일기 알림을 받아요 🔔` : `${f.nickname}님 새 일기 알림을 껐어요 🔕`); })} />
          <Ico s="⋯" onPress={async () => { if (await ui.ask(`${f.nickname}님과 친구를 끊을까요?\n서로의 친구 공개 일기를 더 이상 볼 수 없어요.`, '친구 끊기', true)) run(async () => { await delFriendship(app.user!.id, f.id); ui.toast('친구를 끊었어요'); }); }} />
        </Row>)}
        {!acc.length && <View style={{ alignItems: 'center', padding: 14 }}><T s={34}>🤝</T><T c="ink2" center style={{ lineHeight: 22 }}>아직 친구가 없어요.{'\n'}내 코드를 보내거나 친구 코드를 넣어 보세요.</T></View>}
      </Paper>
      {!!out.length && <><T c="ink2" s={12.5} style={{ marginLeft: 4 }}>보낸 신청</T>
        <Paper style={{ paddingVertical: 4 }}>{out.map((f) => <Row key={f.id} f={f} sub="수락을 기다리는 중">
          <Btn small title="취소" onPress={async () => { if (await ui.ask('친구 신청을 취소할까요?', '네')) run(() => delFriendship(app.user!.id, f.id)); }} />
        </Row>)}</Paper></>}
    </ScrollView>
  );
}

const NTF: Record<string, [string, string]> = { entry: ['📔', '님이 일기를 작성했어요'], comment: ['💬', '님이 댓글을 남겼어요'], friend_request: ['👋', '님이 친구 신청을 보냈어요'], friend_accept: ['🤝', '님과 친구가 되었어요'] };
export function Inbox() {
  const app = useApp(); const { t } = useLook(); const ins = useSafeAreaInsets();
  const [list, setList] = useState<any[] | null>(null);
  const load = async () => { const { data } = await sb!.from('notifications').select('id,kind,entry_id,body,read,created_at,actor,a:profiles!notifications_actor_fkey(nickname)').order('created_at', { ascending: false }).limit(60); setList(data || []); };
  useEffect(() => { load(); }, []);
  const open = async (n: any) => {
    sb!.from('notifications').update({ read: true }).eq('id', n.id).then(() => app.refreshUnread());
    setList((l) => l && l.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    if (n.entry_id) { const mine = Object.values(app.entries).find((e) => e.remoteId === n.entry_id); app.push(mine ? { kind: 'detail', date: mine.date } : { kind: 'remote', id: n.entry_id }); }
    else { await app.refreshFriends(); app.setFriendsSeg('manage'); app.popAll(); app.setTab('friends'); }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: ins.top + 12, paddingBottom: ins.bottom + 30 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <Circle onPress={app.pop}>✕</Circle><T serif bold s={19}>알림</T>
        <Btn small title="모두 읽음" onPress={async () => { await sb!.from('notifications').update({ read: true }).eq('read', false); setList((l) => l && l.map((x) => ({ ...x, read: true }))); app.refreshUnread(); }} />
      </View>
      {list === null && <T c="ink2" center style={{ padding: 30 }}>불러오는 중…</T>}
      {list && !list.length && <View style={{ alignItems: 'center', padding: 36 }}><T s={40}>🔕</T><T c="ink2">아직 알림이 없어요.</T></View>}
      {list?.map((n) => { const k = NTF[n.kind] || ['🔔', ' 새 소식']; return (
        <Pressable key={n.id} onPress={() => open(n)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 13, borderRadius: 16, marginBottom: 6, backgroundColor: t.paper, borderLeftWidth: n.read ? 0 : 3, borderLeftColor: t.accent }}>
          <T s={22}>{k[0]}</T>
          <View style={{ flex: 1 }}><T s={13.5}><T s={13.5} bold>{n.a?.nickname || '친구'}</T>{k[1]}</T>{!!n.body && <T c="ink2" s={12} numberOfLines={1}>{n.body}</T>}</View>
          <T c="ink2" s={11}>{ago(n.created_at)}</T>
        </Pressable>); })}
    </ScrollView>
  );
}
