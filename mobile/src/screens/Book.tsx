// 일기장: 달력 + 검색 + 목록
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Image, ImageBackground } from 'expo-image';
import { DOW, Entry, VIS, diaryToday, keyOf, matchQ, moodOf, pad, parseKey, weatherOf } from '../data';
import { thumbUri } from '../store';
import { useApp } from '../state';
import { T, Tag, useLook } from '../ui';

export default function Book() {
  const app = useApp(); const { t } = useLook();
  const { width } = useWindowDimensions();
  const [cal, setCal] = useState(() => { const d = parseKey(diaryToday()); return [d.getFullYear(), d.getMonth()] as [number, number]; });
  const [q, setQ] = useState('');
  const [y, m] = cal;
  const today = diaryToday(), real = keyOf(new Date());
  const keys = useMemo(() => Object.keys(app.entries).sort(), [app.entries]);
  const monthKeys = keys.filter((k) => k.startsWith(`${y}-${pad(m + 1)}-`));
  const move = (dlt: number) => setCal(([yy, mm]) => { let n = mm + dlt, ny = yy; if (n < 0) { n = 11; ny--; } if (n > 11) { n = 0; ny++; } return [ny, n]; });
  const moveRef = useRef(move); moveRef.current = move;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderRelease: (_e, g) => { if (Math.abs(g.dx) > 60) moveRef.current(g.dx > 0 ? -1 : 1); },
  })).current;

  const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
  const cell = (Math.min(width, 560) - 32 - 20 - 24) / 7;
  const qq = q.trim();
  const list = qq ? keys.filter((k) => matchQ(app.entries[k], qq)).reverse() : monthKeys.slice().reverse();

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
        <Circle onPress={() => move(-1)}>‹</Circle>
        <T serif bold s={23}>{y}년 {m + 1}월</T>
        <Circle onPress={() => move(1)}>›</Circle>
      </View>
      {!qq && <T c="ink2" s={13} center style={{ marginVertical: 10 }}>이번 달 {monthKeys.length}장 · 모두 {keys.length}장</T>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.paper, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4, marginVertical: 12, elevation: 1 }}>
        <T>🔍</T>
        <TextInput value={q} onChangeText={setQ} placeholder="제목이나 내용으로 찾기" placeholderTextColor={t.ink2} style={{ flex: 1, color: t.ink, fontFamily: 'GowunDodum_400Regular', fontSize: 14, paddingVertical: 8 }} />
        {!!q && <Pressable hitSlop={10} onPress={() => setQ('')}><T c="ink2">✕</T></Pressable>}
      </View>
      {!qq && (
        <View {...pan.panHandlers} style={{ backgroundColor: t.paper, borderRadius: 22, padding: 10, paddingTop: 14, elevation: 2 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {[...DOW].map((c, i) => <View key={c} style={{ width: cell, alignItems: 'center', paddingBottom: 6 }}><T s={11} style={{ color: i === 0 ? '#e06a6a' : i === 6 ? '#6a8ce0' : t.ink2 }}>{c}</T></View>)}
            {Array.from({ length: first }, (_, i) => <View key={'b' + i} style={{ width: cell }} />)}
            {Array.from({ length: days }, (_, i) => {
              const dd = i + 1, k = `${y}-${pad(m + 1)}-${pad(dd)}`, e = app.entries[k], dow = (first + i) % 7;
              const ph = e?.photos[0]; const future = k > real; const isToday = k === today;
              const num = <T s={12} bold={isToday} style={{ color: ph ? '#fff' : isToday ? t.accent : dow === 0 ? '#e06a6a' : dow === 6 ? '#6a8ce0' : t.ink, textShadowColor: ph ? 'rgba(0,0,0,0.6)' : undefined, textShadowRadius: ph ? 3 : 0 }}>{dd}</T>;
              const mo = e ? <T s={18}>{moodOf(e.mood)?.[1] || '📝'}</T> : null;
              const style = { width: cell, height: cell * 1.08, borderRadius: 12, overflow: 'hidden' as const, alignItems: 'center' as const, paddingTop: 5, opacity: future ? 0.35 : 1,
                backgroundColor: e ? t.chip : 'transparent', borderWidth: isToday ? 2 : 0, borderColor: t.accent };
              return (
                <Pressable key={k} disabled={future} onPress={() => (e ? app.push({ kind: 'detail', date: k }) : app.openWrite(k))}>
                  {ph ? <ImageBackground source={{ uri: thumbUri(ph) }} style={style} contentFit="cover"><View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.18)' }]} />{num}{mo}</ImageBackground>
                    : <View style={style}>{num}{mo}</View>}
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      {!!list.length && <T c="ink2" s={13} style={{ marginTop: 20, marginBottom: 8, marginHorizontal: 4 }}>{qq ? `'${qq}' 찾은 일기 ${list.length}장` : '이 달의 일기'}</T>}
      <View style={{ gap: 12, marginTop: qq ? 0 : 4 }}>
        {list.map((k) => <Card key={k} e={app.entries[k]} q={qq} onPress={() => app.push({ kind: 'detail', date: k })} />)}
        {!list.length && <View style={{ alignItems: 'center', padding: 36 }}><T s={40}>{qq ? '🔎' : '🌱'}</T><T c="ink2" center style={{ lineHeight: 24, marginTop: 6 }}>{qq ? '찾는 일기가 없어요.' : '이 달엔 아직 일기가 없어요.\n달력에서 날짜를 눌러 써 볼까요?'}</T></View>}
      </View>
    </ScrollView>
  );
}

export function Circle({ children, onPress, dim }: { children: React.ReactNode; onPress: () => void; dim?: boolean }) {
  const { t } = useLook();
  return <Pressable disabled={dim} onPress={onPress} hitSlop={6} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: t.paper, alignItems: 'center', justifyContent: 'center', elevation: 2, opacity: dim ? 0.3 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
    {typeof children === 'string' ? <T s={18}>{children}</T> : children}
  </Pressable>;
}

/** 검색어를 강조해서 보여주기 */
export function HL({ text, q, ...p }: { text: string; q?: string } & React.ComponentProps<typeof T>) {
  const { t } = useLook();
  if (!q) return <T {...p}>{text}</T>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return <T {...p}>{parts.map((s, i) => (i % 2 ? <T key={i} {...p} style={[p.style, { backgroundColor: t.accent2 }]}>{s}</T> : s))}</T>;
}

export function Card({ e, q, onPress }: { e: Entry; q?: string; onPress: () => void }) {
  const { t, f } = useLook();
  const d = parseKey(e.date), mo = moodOf(e.mood), we = weatherOf(e.weather), v = e.visibility !== 'private' ? VIS[e.visibility] : null;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', gap: 14, backgroundColor: t.paper, borderRadius: 18, padding: 14, elevation: 2, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <View style={{ width: 44, alignItems: 'center', borderRightWidth: 1, borderStyle: 'dashed', borderRightColor: t.line, paddingRight: 12 }}>
        <T serif bold s={24}>{d.getDate()}</T><T c="ink2" s={11}>{DOW[d.getDay()]}요일</T><T s={20} style={{ marginTop: 4 }}>{mo?.[1] || ''}</T>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
          <T c="ink2" s={11}>{d.getFullYear()}.{pad(d.getMonth() + 1)}.{pad(d.getDate())}{we ? ' · ' + we[1] : ''}</T>
          {v && <Tag text={`${v[0]} ${v[1]}`} />}{e.sync === 'pending' && <Tag text="📡 올리는 중" />}
        </View>
        {!!e.title && <HL hand bold s={f.size * 0.95} numberOfLines={1} text={e.title} q={q} />}
        <HL hand s={f.size * 0.86} numberOfLines={3} style={{ lineHeight: f.size * 1.3 }} text={e.text || (e.title ? '' : '📷 사진 일기')} q={q} />
      </View>
      {e.photos[0] && <Image source={{ uri: thumbUri(e.photos[0]) }} style={{ width: 64, height: 64, borderRadius: 12, alignSelf: 'center' }} contentFit="cover" />}
    </Pressable>
  );
}
