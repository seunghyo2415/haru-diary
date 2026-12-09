// 쓰기 화면
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, KeyboardEvent, Pressable, ScrollView, TextInput, View, Platform, useWindowDimensions } from 'react-native';
import { LinedEditor, LinedEditorHandle } from '../lined';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { DOW, Entry, GREETS, MOODS, PROMPTS, VIS, Visibility, WEATHERS, diaryToday, hashStr, keyOf, moodOf, pad, parseKey, streakOf, fmtLong, Photo } from '../data';
import { kv, savePhoto, thumbUri, fullUri } from '../store';
import { CLOUD_READY } from '../cloud';
import { useApp } from '../state';
import { Avatar, Btn, Chip, Paper, Seg, T, tap, useLook, useUi } from '../ui';

type Draft = { date: string; mood: string | null; weather: string | null; title: string; text: string; vis: Visibility; audience: string[]; t: number };

export default function Write() {
  const app = useApp(); const ui = useUi(); const { t, f } = useLook();
  const { entries, writeDate: date } = app;
  const [mood, setMood] = useState<string | null>(null);
  const [weather, setWeather] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [vis, setVis] = useState<Visibility>('private');
  const [audience, setAudience] = useState<string[]>([]);
  const [kb, setKb] = useState<KeyboardEvent['endCoordinates'] | null>(null);
  const scroll = useRef<any>(null); const scrollY = useRef(0);
  const editor = useRef<LinedEditorHandle>(null);
  const win = useWindowDimensions();
  const [saving, setSaving] = useState(false);
  const [iosDate, setIosDate] = useState(false);
  const [nudgeOff, setNudgeOff] = useState(false);
  const loaded = useRef('');

  // 날짜가 바뀌면 그 날 일기(또는 쓰던 초안)를 불러온다
  useEffect(() => {
    (async () => {
      const e = entries[date];
      const d = await kv.get<Draft | null>('draft', null);
      const src: any = d && d.date === date && (!e || d.t > e.updatedAt) ? d : e;
      setMood(src?.mood ?? null); setWeather(src?.weather ?? null); setTitle(src?.title || ''); setText(src?.text || '');
      setVis((src?.vis || src?.visibility || 'private') as Visibility); setAudience(src?.audience ? [...src.audience] : []);
      setPhotos(e ? [...e.photos] : []);
      loaded.current = date;
    })();
  }, [date, app.ready]);
  // 쓰는 중인 글은 계속 임시 저장
  useEffect(() => {
    if (loaded.current !== date) return;
    const id = setTimeout(() => kv.set('draft', { date, mood, weather, title, text, vis, audience, t: Date.now() } as Draft), 400);
    return () => clearTimeout(id);
  }, [mood, weather, title, text, vis, audience]);

  const today = diaryToday(); const d = parseKey(date);
  const exists = !!entries[date];
  const streak = useMemo(() => streakOf((k) => !!entries[k]), [entries]);
  const memory = useMemo(() => {
    for (let y = 1; y <= 10; y++) { const k = `${d.getFullYear() - y}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; if (entries[k]) return { e: entries[k], y }; }
    return null;
  }, [date, entries]);
  const showNudge = !nudgeOff && Object.keys(entries).length >= 7 && Date.now() - (app.settings.lastBackup || 0) > 30 * 864e5 && Date.now() - (app.settings.nudgeHidden || 0) > 7 * 864e5;
  const accepted = app.friends.filter((x) => x.status === 'accepted');

  // 키보드가 올라오면 기억해 두고, 쓰고 있는 줄이 키보드에 가리면 화면을 그만큼 내린다
  useEffect(() => {
    const s1 = Keyboard.addListener('keyboardDidShow', (e) => setKb(e.endCoordinates));
    const s2 = Keyboard.addListener('keyboardDidHide', () => setKb(null));
    return () => { s1.remove(); s2.remove(); };
  }, []);
  const kbRef = useRef(kb); kbRef.current = kb;
  const follow = useRef<any>(null);
  const followCursor = () => {
    clearTimeout(follow.current);
    follow.current = setTimeout(() => editor.current?.measureCursor((top, bottom) => {
      const k = kbRef.current; if (!k) return;
      const visibleBottom = Math.min(k.screenY, win.height) - 24; // 키보드 바로 위 여유
      const visibleTop = 60;
      if (bottom > visibleBottom) scroll.current?.scrollTo({ y: scrollY.current + (bottom - visibleBottom), animated: true });
      else if (top < visibleTop) scroll.current?.scrollTo({ y: Math.max(0, scrollY.current - (visibleTop - top)), animated: true });
    }), 60);
  };
  useEffect(() => { if (kb) followCursor(); }, [kb]);

  const pickDate = () => {
    tap();
    const go = (v?: Date) => { if (!v) return; const k = keyOf(v); if (k > keyOf(new Date())) { ui.toast('미래의 일기는 아직 쓸 수 없어요 🙂'); return; } app.openWrite(k); };
    if (Platform.OS === 'android') DateTimePickerAndroid.open({ value: d, mode: 'date', maximumDate: new Date(), onChange: (ev, v) => { if (ev.type === 'set') go(v); } });
    else setIosDate(true);
  };

  const addPhotos = async () => {
    const how = await ui.dialog('사진을 어디서 가져올까요?', [['취소', null], ['📷 찍기', 'camera'], ['🖼 앨범', 'library', 'ok']]);
    if (!how) return;
    const left = 10 - photos.length;
    let res: ImagePicker.ImagePickerResult;
    if (how === 'camera') {
      const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) { ui.notice('카메라 권한이 필요해요. 휴대폰 설정에서 허용해 주세요.'); return; }
      res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    } else {
      res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: left, quality: 1, orderedSelection: true });
    }
    if (res.canceled) return;
    ui.busy('사진을 붙이는 중…');
    const added: Photo[] = []; let fail = 0;
    for (const a of res.assets.slice(0, left)) { try { added.push(await savePhoto(a.uri, a.width, a.height)); } catch (e) { console.warn(e); fail++; } }
    ui.busy(null);
    setPhotos((p) => [...p, ...added]);
    if (fail) ui.toast(`사진 ${fail}장은 열 수 없었어요`);
  };

  const chooseVis = async (v: Visibility) => {
    if (v === 'private') { setVis(v); return; }
    if (!CLOUD_READY) { ui.notice('친구 기능은 서버가 연결된 뒤에 쓸 수 있어요.'); return; }
    if (!app.user) { if (await ui.ask('친구에게 일기를 보여 주려면 로그인이 필요해요.\n로그인하러 갈까요?', '로그인하기')) app.setTab('friends'); return; }
    if (!accepted.length) { if (await ui.ask('아직 친구가 없어요 🥲\n친구 탭에서 친구 코드로 친구를 먼저 추가해 주세요.', '친구 추가하러 가기')) { app.setFriendsSeg('manage'); app.setTab('friends'); } return; }
    setVis(v);
    if (v === 'selected' && !audience.length) { const r = await pickAudience(); if (!r || !r.length) setVis('private'); }
  };
  const pickAudience = async () => {
    const sel = new Set(audience.filter((id) => accepted.some((x) => x.id === id)));
    const r: string[] | false = await ui.dialog(null, [['취소', false], ['완료', () => [...sel], 'ok']], <AudienceList friends={accepted} sel={sel} />);
    if (r) setAudience(r);
    return r;
  };

  const save = async () => {
    const body = text.replace(/\s+$/, ''), ttl = title.trim();
    if (!body.trim() && !ttl && !photos.length) { ui.toast('한 줄이라도 적어볼까요? ✍️'); return; }
    if (vis === 'selected' && !audience.length) { ui.toast('볼 수 있는 친구를 골라 주세요'); return; }
    setSaving(true);
    try {
      const prev = entries[date], now = Date.now(); const shared = vis !== 'private';
      const e: Entry = { date, mood, weather, title: ttl, text: body, photos, visibility: vis, audience: vis === 'selected' ? audience : [], remoteId: prev?.remoteId || null,
        sync: shared || prev?.remoteId ? 'pending' : 'ok', createdAt: prev?.createdAt || now, updatedAt: now };
      await app.put(e); await kv.del('draft');
      const s = streakOf((k) => k === date || !!entries[k]);
      const msgs = ['오늘도 기록 완료! 푹 자요 🌙', '좋은 꿈 꿔요 ✨', '오늘의 나, 수고했어요 🤍'];
      let m = prev ? '고친 내용을 저장했어요 ✨' : date === today && s > 1 ? `🔥 ${s}일째 쓰는 중! 대단해요` : msgs[hashStr(date) % msgs.length];
      if (shared) m += vis === 'friends' ? '\n👥 친구들에게도 보여요' : '\n🎯 고른 친구에게 보여요';
      app.setStamp({ date: `${d.getMonth() + 1}.${d.getDate()}`, msg: m });
      if (e.sync === 'pending') app.syncOne(e).then(() => ui.toast(shared ? '친구에게 공유했어요 👥' : '친구 공개를 거뒀어요 🔒')).catch(() => ui.toast('인터넷이 연결되면 다시 올릴게요 📡', 3000));
    } catch (err) { console.warn(err); ui.notice('저장하지 못했어요 😢\n휴대폰 저장 공간이 부족한지 확인해 주세요.'); }
    setSaving(false);
  };
  const del = async () => {
    const e = entries[date]; if (!e) return;
    if (!(await ui.ask(`${fmtLong(date)} 일기를 지울까요?\n지운 일기는 되돌릴 수 없어요.${e.remoteId ? '\n(친구에게 공개한 글과 댓글도 함께 지워져요)' : ''}`, '지우기', true))) return;
    await app.remove(date); await kv.del('draft'); setMood(null); setWeather(null); setTitle(''); setText(''); setPhotos([]); setVis('private'); setAudience([]);
    ui.toast('일기를 지웠어요');
  };

  const visNote = vis === 'selected' ? (audience.length ? `고른 친구 ${audience.length}명만 볼 수 있어요. 저장하면 그 친구에게 알림이 가요.` : '볼 수 있는 친구를 골라 주세요.')
    : vis === 'friends' ? '내 친구 모두가 볼 수 있어요. 저장하면 친구들에게 알림이 가요.' : '이 휴대폰에만 저장되고 아무도 볼 수 없어요.';

  return (
    <ScrollView ref={scroll} onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16}
      contentContainerStyle={{ padding: 16, paddingBottom: kb ? kb.height + 160 : 120 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="none">
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 6, marginHorizontal: 4 }}>
        <Pressable onPress={pickDate}>
          <T c="ink2" s={13} style={{ letterSpacing: 1 }}>{d.getFullYear()}{date === today ? ' · 오늘' : ''}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <T serif bold s={27}>{d.getMonth() + 1}월 {d.getDate()}일</T>
            <T c="ink2" s={16} style={{ marginLeft: 6 }}>{DOW[d.getDay()]}요일 ▾</T>
          </View>
        </Pressable>
        <View style={{ backgroundColor: t.paper, borderRadius: 99, paddingVertical: 7, paddingHorizontal: 12, elevation: 2 }}>
          <T s={13}>{streak ? <>🔥 <T s={13} c="accent" bold>{streak}일</T> 연속</> : <>📖 <T s={13} c="accent" bold>{Object.keys(entries).length}</T>장</>}</T>
        </View>
      </View>
      {iosDate && <DateTimePicker value={d} mode="date" display="inline" maximumDate={new Date()} onChange={(_e, v) => { setIosDate(false); if (v) app.openWrite(keyOf(v)); }} />}
      <T c="ink2" s={14} style={{ marginVertical: 12, marginHorizontal: 4 }}>{date === today ? GREETS[hashStr(date) % GREETS.length] : `${d.getMonth() + 1}월 ${d.getDate()}일의 이야기를 적어요.`}</T>
      {date === today && new Date().getHours() < 4 && <T c="ink2" s={12} style={{ marginTop: -8, marginBottom: 12, marginHorizontal: 4 }}>🌙 새벽이라 어제 날짜로 적을게요. 날짜를 누르면 바꿀 수 있어요.</T>}
      {showNudge && (
        <Banner emoji="📦" title="백업한 지 오래됐어요" sub="휴대폰을 잃어버려도 일기를 지킬 수 있게 백업 파일을 만들어 두세요." onPress={() => app.setTab('set')}
          onClose={() => { setNudgeOff(true); app.setSettings({ nudgeHidden: Date.now() }); }} />
      )}
      {memory && <Banner emoji={moodOf(memory.e.mood)?.[1] || '💌'} title={`${memory.y}년 전 오늘의 나`} sub={(memory.e.title || memory.e.text || '사진 일기').slice(0, 40)} onPress={() => app.push({ kind: 'detail', date: memory.e.date })} />}

      <Paper tape style={{ paddingTop: 26, marginTop: 4 }}>
        <T c="ink2" s={12} style={{ marginBottom: 8 }}>오늘의 기분</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }} style={{ marginHorizontal: -4, marginBottom: 10 }}>
          {MOODS.map(([id, e, l]) => <Chip key={id} emoji={e} label={l} on={mood === id} onPress={() => setMood(mood === id ? null : id)} />)}
        </ScrollView>
        <T c="ink2" s={12} style={{ marginBottom: 8 }}>날씨</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 6 }} style={{ marginHorizontal: -4, marginBottom: 10 }}>
          {WEATHERS.map(([id, e, l]) => <Chip small key={id} emoji={e} label={l} on={weather === id} onPress={() => setWeather(weather === id ? null : id)} />)}
        </ScrollView>
        <View style={{ height: 1, backgroundColor: t.line, marginBottom: 6 }} />
        <TextInput value={title} onChangeText={setTitle} placeholder="제목 (없어도 괜찮아요)" placeholderTextColor={t.ink2 + '99'} maxLength={100}
          style={{ fontFamily: f.bold, fontSize: f.size * 1.15, color: t.ink, paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: t.line, marginBottom: 4 }} />
        <LinedEditor ref={editor} value={text} onChangeText={setText} onCursorMove={followCursor}
          placeholder={PROMPTS[hashStr(date + 'p') % PROMPTS.length] + '\n편하게 몇 줄만 끄적여 보세요.'} />
        {text.length > 0 && <T c="ink2" s={11} style={{ textAlign: 'right', marginTop: 6 }}>{text.length}자</T>}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          {photos.map((p, i) => (
            <Pressable key={p.id} onPress={() => app.push({ kind: 'viewer', uri: fullUri(p) })} style={{ width: 84, height: 84, borderRadius: 14, overflow: 'hidden', backgroundColor: t.chip }}>
              <Image source={{ uri: thumbUri(p) }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              <Pressable hitSlop={8} onPress={async () => { if (await ui.ask('이 사진을 뺄까요?', '빼기', true)) setPhotos((l) => l.filter((_, j) => j !== i)); }}
                style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
                <T s={12} style={{ color: '#fff' }}>✕</T>
              </Pressable>
            </Pressable>
          ))}
          {photos.length < 10 && (
            <Pressable onPress={addPhotos} style={{ width: 84, height: 84, borderRadius: 14, borderWidth: 2, borderStyle: 'dashed', borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
              <T s={22}>📷</T><T c="ink2" s={12}>사진 추가</T>
            </Pressable>
          )}
        </View>

        <View style={{ marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: t.line }}>
          <T c="ink2" s={12} style={{ marginBottom: 8 }}>누가 볼 수 있나요?</T>
          <Seg<Visibility> value={vis} onChange={chooseVis} items={[['private', '🔒 나만'], ['friends', '👥 친구 모두'], ['selected', '🎯 골라서']]} />
          {vis === 'selected' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10, alignItems: 'center' }}>
              {audience.map((id) => accepted.find((x) => x.id === id)).filter(Boolean).map((x) => (
                <View key={x!.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.chip, borderRadius: 99, paddingVertical: 5, paddingLeft: 5, paddingRight: 10 }}>
                  <Avatar name={x!.nickname} id={x!.id} /><T s={13}>{x!.nickname}</T>
                </View>
              ))}
              <Pressable onPress={pickAudience} style={{ backgroundColor: t.chip, borderRadius: 99, paddingVertical: 6, paddingHorizontal: 12 }}><T s={13} c="accent" bold>{audience.length ? '바꾸기' : '+ 친구 고르기'}</T></Pressable>
            </View>
          )}
          <T c="ink2" s={11.5} style={{ marginTop: 8, lineHeight: 17 }}>{visNote}</T>
        </View>
      </Paper>

      <Btn kind="primary" title={exists ? '✍️ 고친 내용 저장' : date === today ? '✍️ 오늘의 일기 저장' : '✍️ 이 날의 일기 저장'} onPress={save} disabled={saving} style={{ marginTop: 18, paddingVertical: 16, borderRadius: 18 }} />
      {exists && <Pressable onPress={del} style={{ alignSelf: 'center', marginTop: 14, padding: 6 }}><T c="ink2" s={12} style={{ textDecorationLine: 'underline' }}>이 날 일기 지우기</T></Pressable>}
    </ScrollView>
  );
}

export function Banner({ emoji, title, sub, onPress, onClose }: { emoji: string; title: string; sub: string; onPress: () => void; onClose?: () => void }) {
  const { t } = useLook();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.paper, borderRadius: 16, padding: 12, marginBottom: 14, elevation: 1 }}>
      <T s={22}>{emoji}</T>
      <View style={{ flex: 1 }}><T bold s={13.5}>{title}</T><T c="ink2" s={13} numberOfLines={2}>{sub}</T></View>
      {onClose ? <Pressable hitSlop={10} onPress={onClose}><T c="ink2" s={18}>✕</T></Pressable> : <T c="ink2" s={18}>›</T>}
    </Pressable>
  );
}

function AudienceList({ friends, sel }: { friends: { id: string; nickname: string }[]; sel: Set<string> }) {
  const { t } = useLook();
  const [, force] = useState(0);
  return (
    <View style={{ marginBottom: 12 }}>
      <T bold center style={{ marginBottom: 10 }}>누가 볼 수 있을까요?</T>
      {friends.map((x) => {
        const on = sel.has(x.id);
        return (
          <Pressable key={x.id} onPress={() => { tap(); on ? sel.delete(x.id) : sel.add(x.id); force((n) => n + 1); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: t.line }}>
            <Avatar name={x.nickname} id={x.id} /><T style={{ flex: 1 }}>{x.nickname}</T>
            <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: on ? t.accent : t.line, backgroundColor: on ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {on && <T s={13} c="accentInk">✓</T>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
