// 설정: 통계 · 알림(알람) · 백업 · 계정 · 꾸미기 · 버전
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOW, fmtAt, fmtTime, keyOf, moodOf, pad, parseKey } from '../data';
import { FONTS, THEME_CHOICES } from '../theme';
import { CLOUD_READY, sb } from '../cloud';
import { importEntry, pickBackup, shareFile, writeBackup, writeCsv } from '../backup';
import { REPEAT, Reminder, Repeat, describe, loadReminders, permission, repeatText, saveReminders } from '../reminders';
import { appBuild, otaLabel } from '../update';
import { useApp } from '../state';
import { Avatar, Btn, Field, Paper, Seg, T, tap, useLook, useUi } from '../ui';
import { Circle } from './Book';

export default function Settings() {
  const app = useApp(); const ui = useUi(); const { t } = useLook();
  const all = Object.values(app.entries);
  const photos = all.reduce((n, e) => n + e.photos.length, 0);
  const cnt: Record<string, number> = {}; all.forEach((e) => { if (e.mood) cnt[e.mood] = (cnt[e.mood] || 0) + 1; });
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  const lb = app.settings.lastBackup; const stale = Date.now() - (lb || 0) > 30 * 864e5;

  const doBackup = async () => {
    if (!all.length) { ui.toast('아직 백업할 일기가 없어요'); return; }
    const list = all.sort((a, b) => a.date.localeCompare(b.date));
    ui.busy('백업 파일을 만드는 중…');
    try {
      const uri = await writeBackup(list, (i) => { if (i % 5 === 0) ui.busy(`백업 파일을 만드는 중… ${i}/${list.length}`); });
      ui.busy(null);
      await shareFile(uri, 'application/json', '하루한장 일기 백업');
      app.setSettings({ lastBackup: Date.now() });
      ui.toast('백업 파일을 만들었어요 📦');
    } catch (e: any) { ui.busy(null); ui.notice('백업 파일을 만들지 못했어요.\n' + (e?.message || '')); }
  };
  const doImport = async () => {
    const data = await pickBackup();
    if (data === null) return;
    if (data === 'bad') { ui.notice("하루한장 백업 파일이 아니에요 🤔\n\n'하루한장-일기-백업-날짜.json' 파일을 골라 주세요. (엑셀 CSV 파일은 보기용이라 불러올 수 없어요)"); return; }
    const valid = data.entries.filter((e: any) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date));
    if (!(await ui.ask(`백업 파일에 일기 ${valid.length}장이 있어요.\n가져올까요?\n\n같은 날짜에 이미 일기가 있으면 더 최근에 고친 쪽을 남겨요.`, '가져오기'))) return;
    let added = 0, updated = 0, kept = 0, failed = 0; const out = [];
    for (let i = 0; i < valid.length; i++) {
      const e = valid[i]; const cur = app.entries[e.date];
      if (cur && (cur.updatedAt || 0) >= (e.updatedAt || 0)) { kept++; continue; }
      try { out.push(await importEntry(e)); cur ? updated++ : added++; } catch { failed++; }
      if (i % 3 === 0) ui.busy(`일기를 가져오는 중… ${i + 1}/${valid.length}`);
    }
    await app.putMany(out); ui.busy(null);
    await ui.notice(`가져오기 완료! 🎉\n\n새 일기 ${added}장${updated ? `\n최신으로 바뀐 일기 ${updated}장` : ''}${kept ? `\n그대로 둔 일기 ${kept}장` : ''}${failed ? `\n가져오지 못한 일기 ${failed}장` : ''}`);
    app.setTab('book');
  };
  const doCsv = async () => {
    if (!all.length) { ui.toast('아직 내보낼 일기가 없어요'); return; }
    try { await shareFile(await writeCsv(all.sort((a, b) => a.date.localeCompare(b.date))), 'text/csv', '하루한장 일기 (엑셀)'); } catch (e: any) { ui.notice('내보내지 못했어요. ' + (e?.message || '')); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 14 }}>
      <T serif bold s={23} style={{ marginTop: 8, marginLeft: 4 }}>설정</T>
      <Paper>
        <T bold>나의 일기장</T><T c="ink2" s={12.5} style={{ marginTop: 2, marginBottom: 12 }}>지금까지 차곡차곡 쌓인 기록이에요.</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[[String(all.length), '쓴 일기'], [String(photos), '사진'], [top ? moodOf(top[0])?.[1] || '–' : '–', '자주 느낀 기분']].map(([v, l]) => (
            <View key={l} style={{ flex: 1, backgroundColor: t.chip, borderRadius: 14, paddingVertical: 12, alignItems: 'center' }}><T serif bold s={22}>{v}</T><T c="ink2" s={11}>{l}</T></View>))}
        </View>
      </Paper>

      <Alarms />
      {CLOUD_READY && <Account />}

      <Paper>
        <T bold>💾 백업 · 옮기기</T>
        <T c="ink2" s={12.5} style={{ marginVertical: 6, lineHeight: 20 }}>일기는 <T s={12.5} bold>이 휴대폰 안에</T> 저장돼요. 휴대폰을 바꾸거나 앱을 지우기 전에 백업 파일을 만들어 두세요. 사진까지 모두 파일 하나에 담겨요. 웹(크롬)에서 만든 백업 파일도 불러올 수 있어요.</T>
        <View style={{ backgroundColor: t.bg, borderRadius: 12, padding: 10, marginBottom: 4 }}>
          <T s={12.5} c={all.length && stale ? 'accent' : 'ink2'}>{lb ? `마지막 백업: ${fmtTime(lb)}` : all.length ? '⚠️ 아직 백업한 적이 없어요' : '아직 쓴 일기가 없어요'}</T>
        </View>
        <View style={{ gap: 8, marginTop: 8 }}>
          <Btn kind="primary" icon="📦" title="백업 파일 만들기" sub="사진 포함 · 드라이브·카톡·파일로 저장" onPress={doBackup} />
          <Btn icon="📥" title="백업 파일 불러오기" sub="같은 날짜는 더 최근에 쓴 일기로 합쳐져요" onPress={doImport} />
          <Btn icon="📊" title="엑셀(CSV)로 내보내기" sub="글만 표로 보기용 · 사진은 백업 파일에" onPress={doCsv} />
        </View>
      </Paper>

      <Paper>
        <T bold>🎨 일기장 색</T><T c="ink2" s={12.5} style={{ marginTop: 2, marginBottom: 12 }}>자기 전엔 '밤'이 눈에 편해요.</T>
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          {THEME_CHOICES.map(([id, n, cs]) => { const on = app.settings.theme === id; return (
            <Pressable key={id} onPress={() => { tap(); app.setSettings({ theme: id }); }} style={{ alignItems: 'center', gap: 5 }}>
              <View style={{ width: 46, height: 46, borderRadius: 23, overflow: 'hidden', flexDirection: 'row', borderWidth: 3, borderColor: on ? t.accent : 'transparent', elevation: 2 }}>
                {cs.map((c) => <View key={c} style={{ flex: 1, backgroundColor: c }} />)}
              </View>
              <T s={11} c={on ? 'ink' : 'ink2'} bold={on}>{n}</T>
            </Pressable>); })}
        </View>
      </Paper>
      <Paper>
        <T bold>✒️ 글씨체</T><T c="ink2" s={12.5} style={{ marginTop: 2, marginBottom: 12 }}>일기 글씨 모양을 골라요.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {Object.entries(FONTS).map(([id, fo]) => { const on = app.settings.font === id; return (
            <Pressable key={id} onPress={() => { tap(); app.setSettings({ font: id }); }} style={{ width: '48%', flexGrow: 1, backgroundColor: t.chip, borderRadius: 14, paddingVertical: 12, alignItems: 'center', borderWidth: 2, borderColor: on ? t.accent : 'transparent' }}>
              <T style={{ fontFamily: fo.family, fontSize: fo.size }}>오늘 하루 끝</T><T c="ink2" s={11}>{fo.name}</T>
            </Pressable>); })}
        </View>
      </Paper>
      <T c="ink2" s={11} center style={{ marginTop: 4 }}>하루한장 일기 · 앱 {appBuild() || '개발용'} · 업데이트 {otaLabel()}</T>
    </ScrollView>
  );
}

function Account() {
  const app = useApp(); const ui = useUi();
  if (!app.user) return (
    <Paper><T bold>👤 계정</T><T c="ink2" s={12.5} style={{ marginVertical: 6 }}>로그인하면 친구와 일기를 나눌 수 있어요.</T>
      <Btn kind="primary" icon="🔑" title="로그인 / 가입하기" sub="이메일로 간단하게" onPress={() => app.setTab('friends')} /></Paper>
  );
  const p = app.profile;
  return (
    <Paper>
      <T bold>👤 계정</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
        <Avatar name={p?.nickname} id={app.user.id} size={40} />
        <View style={{ flex: 1 }}><T bold>{p?.nickname}</T><T c="ink2" s={11.5}>{app.user.email} · 코드 {p?.friend_code}</T></View>
        <Btn small title="이름 바꾸기" onPress={async () => {
          let v = p?.nickname || '';
          const r = await ui.dialog(null, [['취소', false], ['바꾸기', () => v.trim(), 'ok']], <View style={{ marginBottom: 14 }}><T bold center style={{ marginBottom: 10 }}>새 닉네임</T><Field defaultValue={v} onChangeText={(x) => { v = x; }} maxLength={20} /></View>);
          if (!r) return;
          const { error } = await sb!.from('profiles').update({ nickname: r }).eq('id', app.user!.id);
          if (error) ui.notice('바꾸지 못했어요.'); else { await app.refreshProfile(); ui.toast('닉네임을 바꿨어요'); }
        }} />
      </View>
      <Btn icon="🚪" title="로그아웃" sub="이 휴대폰의 일기는 그대로 남아요" onPress={async () => { if (await ui.ask('로그아웃할까요?', '로그아웃')) { await sb!.auth.signOut(); ui.toast('로그아웃했어요'); } }} />
    </Paper>
  );
}

function Alarms() {
  const app = useApp(); const ui = useUi(); const { t } = useLook();
  const [list, setList] = useState<Reminder[] | null>(null);
  const [perm, setPerm] = useState<string>('');
  useEffect(() => { loadReminders().then(setList); permission(false).then(setPerm); }, [app.overlays.length]);
  if (Platform.OS === 'web') return null;
  const toggle = async (r: Reminder) => {
    const next = (list || []).map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled, start: !x.enabled && x.repeat === 'once' && x.start < keyOf(new Date()) ? keyOf(new Date()) : x.start } : x));
    setList(next); await saveReminders(next);
  };
  return (
    <Paper>
      <T bold>⏰ 일기 쓰기 알림</T>
      <T c="ink2" s={12.5} style={{ marginVertical: 6, lineHeight: 19 }}>알람처럼 원하는 시간에 알려 드려요. 인터넷이 없어도 휴대폰이 직접 울려요.</T>
      {perm && perm !== 'granted' && (
        <Btn kind="primary" icon="🔔" title="알림 허용하기" sub={perm === 'denied' ? '차단돼 있어요 · 눌러서 휴대폰 설정 열기' : '알림을 받으려면 허용해 주세요'} onPress={async () => {
          const s = await permission(true); setPerm(s); if (s !== 'granted') Linking.openSettings();
        }} />
      )}
      {(list || []).map((r) => (
        <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.line, opacity: r.enabled ? 1 : 0.5 }}>
          <Pressable style={{ flex: 1 }} onPress={() => app.push({ kind: 'reminder', id: r.id })}>
            <T serif bold s={26}>{fmtAt(r.at)}</T><T c="ink2" s={12}>{repeatText(r)}{r.label ? ' · ' + r.label : ''}</T>
          </Pressable>
          <Switch on={r.enabled} onPress={() => toggle(r)} />
        </View>
      ))}
      {list && !list.length && <T c="ink2" s={12.5} style={{ marginVertical: 6 }}>아직 알림이 없어요. 자기 전 시간으로 하나 만들어 볼까요? 🌙</T>}
      <Btn icon="➕" title="알림 추가" sub="여러 개 만들 수 있어요" onPress={() => app.push({ kind: 'reminder', id: null })} style={{ marginTop: 10 }} />
    </Paper>
  );
}
export function Switch({ on, onPress }: { on: boolean; onPress: () => void }) {
  const { t } = useLook();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={8} style={{ width: 48, height: 28, borderRadius: 14, backgroundColor: on ? t.accent : t.line, justifyContent: 'center', paddingHorizontal: 3 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignSelf: on ? 'flex-end' : 'flex-start', elevation: 2 }} />
    </Pressable>
  );
}

/* ---------- 알림 추가/고치기 ---------- */
export function ReminderEdit({ id }: { id: string | null }) {
  const app = useApp(); const ui = useUi(); const { t } = useLook(); const ins = useSafeAreaInsets();
  const today = keyOf(new Date());
  const [r, setR] = useState<Reminder>({ id: '', at: '22:00', label: '', repeat: 'daily', days: [0, 1, 2, 3, 4, 5, 6], start: today, enabled: true });
  const [list, setList] = useState<Reminder[]>([]);
  const [iosPick, setIosPick] = useState<'time' | 'date' | null>(null);
  useEffect(() => { loadReminders().then((l) => { setList(l); const x = l.find((y) => y.id === id); if (x) setR({ ...x, days: [...x.days] }); }); }, [id]);
  const set = (p: Partial<Reminder>) => setR((x) => ({ ...x, ...p }));
  const [hh, mm] = r.at.split(':').map(Number);
  const pick = (mode: 'time' | 'date') => {
    tap();
    const value = mode === 'time' ? new Date(2000, 0, 1, hh, mm) : parseKey(r.start < today ? today : r.start);
    const apply = (v: Date) => (mode === 'time' ? set({ at: `${pad(v.getHours())}:${pad(v.getMinutes())}` }) : set({ start: keyOf(v) }));
    if (Platform.OS === 'android') DateTimePickerAndroid.open({ value, mode, is24Hour: false, minimumDate: mode === 'date' ? new Date() : undefined, onChange: (e, v) => { if (e.type === 'set' && v) apply(v); } });
    else setIosPick(mode);
  };
  const thisWeek = r.start <= today;
  const save = async () => {
    if ((r.repeat === 'weekly' || r.repeat === 'biweekly') && !r.days.length) { ui.toast('요일을 골라 주세요'); return; }
    const item: Reminder = { ...r, id: r.id || Date.now().toString(36), label: r.label.trim(), enabled: true,
      days: r.repeat === 'daily' || r.repeat === 'once' ? [0, 1, 2, 3, 4, 5, 6] : r.days };
    const next = r.id ? list.map((x) => (x.id === r.id ? item : x)) : [...list, item];
    next.sort((a, b) => a.at.localeCompare(b.at));
    let p = await permission(true);
    await saveReminders(next);
    app.pop();
    if (p === 'granted') ui.toast(`${describe(item)}에 알려 드릴게요 ⏰`, 2600);
    else if (await ui.ask('알림이 꺼져 있어서 울리지 않아요.\n휴대폰 설정에서 알림을 허용할까요?', '설정 열기')) Linking.openSettings();
  };
  const del = async () => { if (!(await ui.ask('이 알림을 지울까요?', '지우기', true))) return; await saveReminders(list.filter((x) => x.id !== r.id)); app.pop(); };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: ins.top + 12, paddingBottom: ins.bottom + 30 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <Circle onPress={app.pop}>✕</Circle><T serif bold s={19}>{r.id ? '알림 고치기' : '새 알림'}</T><View style={{ width: 40 }} />
      </View>
      <Paper>
        <Pressable onPress={() => pick('time')} style={{ backgroundColor: t.chip, borderRadius: 18, paddingVertical: 14, alignItems: 'center' }}>
          <T serif bold s={42}>{fmtAt(r.at)}</T><T c="ink2" s={12}>눌러서 시간 바꾸기</T>
        </Pressable>
        <T c="ink2" s={12.5} style={{ marginTop: 16, marginBottom: 8 }}>알림 문구</T>
        <Field value={r.label} onChangeText={(v) => set({ label: v })} placeholder="오늘의 일기 쓸 시간이에요 ✍️" maxLength={60} />
        <T c="ink2" s={12.5} style={{ marginTop: 16, marginBottom: 8 }}>반복</T>
        <Seg<Repeat> value={r.repeat} items={Object.entries(REPEAT) as [Repeat, string][]} onChange={(v) => set({ repeat: v, start: v === 'once' || v === 'daily' ? today : r.start, days: (v === 'weekly' || v === 'biweekly') && r.days.length === 7 ? [new Date().getDay()] : r.days })} />
        {(r.repeat === 'weekly' || r.repeat === 'biweekly') && <>
          <T c="ink2" s={12.5} style={{ marginTop: 16, marginBottom: 8 }}>요일</T>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {[...DOW].map((c, i) => { const on = r.days.includes(i); return (
              <Pressable key={i} onPress={() => { tap(); set({ days: on ? r.days.filter((x) => x !== i) : [...r.days, i].sort() }); }}
                style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accent : t.chip }}>
                <T bold s={14} style={{ color: on ? t.accentInk : i === 0 ? '#e06a6a' : i === 6 ? '#6a8ce0' : t.ink2 }}>{c}</T>
              </Pressable>); })}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
            {[['평일', [1, 2, 3, 4, 5]], ['주말', [0, 6]], ['매일', [0, 1, 2, 3, 4, 5, 6]]].map(([l, d]) => (
              <Pressable key={l as string} onPress={() => { tap(); set({ days: d as number[] }); }} style={{ backgroundColor: t.chip, borderRadius: 99, paddingVertical: 6, paddingHorizontal: 12 }}><T c="ink2" s={12}>{l as string}</T></Pressable>))}
          </View>
        </>}
        {r.repeat === 'biweekly' && <>
          <T c="ink2" s={12.5} style={{ marginTop: 16, marginBottom: 8 }}>언제부터</T>
          <Seg value={thisWeek ? 'this' : 'next'} items={[['this', '이번 주부터'], ['next', '다음 주부터']]} onChange={(v) => { const d = new Date(); if (v === 'next') d.setDate(d.getDate() + 7 - d.getDay()); set({ start: keyOf(d) }); }} />
        </>}
        {r.repeat === 'once' && <>
          <T c="ink2" s={12.5} style={{ marginTop: 16, marginBottom: 8 }}>날짜</T>
          <Pressable onPress={() => pick('date')} style={{ backgroundColor: t.bg, borderRadius: 14, borderWidth: 2, borderColor: t.line, padding: 12 }}><T>{(() => { const d = parseKey(r.start < today ? today : r.start); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`; })()}</T></Pressable>
        </>}
        <View style={{ backgroundColor: t.bg, borderRadius: 12, padding: 10, marginTop: 16 }}>
          <T c="ink2" s={12.5}>🔔 {(r.repeat === 'weekly' || r.repeat === 'biweekly') && !r.days.length ? '요일을 하나 이상 골라 주세요' : `${describe(r)}에 알려 드려요`}</T>
        </View>
      </Paper>
      {iosPick && <DateTimePicker value={iosPick === 'time' ? new Date(2000, 0, 1, hh, mm) : parseKey(r.start)} mode={iosPick} display="spinner" onChange={(_e, v) => { if (v) (iosPick === 'time' ? set({ at: `${pad(v.getHours())}:${pad(v.getMinutes())}` }) : set({ start: keyOf(v) })); }} />}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
        {!!r.id && <Btn title="🗑 지우기" onPress={del} style={{ flex: 1 }} />}
        <Btn kind="primary" title="저장" onPress={save} style={{ flex: 1 }} />
      </View>
    </ScrollView>
  );
}
