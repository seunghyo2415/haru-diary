// 공용 화면 부품: 글자, 종이 카드, 칩, 버튼, 토스트, 대화상자, 도장, 아바타
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, TextProps, View, ViewStyle, StyleProp, TextInput } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AV_COLORS, hashStr } from './data';
import { FontSet, SERIF, SERIF_B, Theme, UI } from './theme';

export const LookCtx = createContext<{ t: Theme; f: FontSet }>(null as any);
export const useLook = () => useContext(LookCtx);
export const tap = () => { Haptics.selectionAsync().catch(() => {}); };

type TP = TextProps & { c?: 'ink' | 'ink2' | 'accent' | 'accentInk'; s?: number; serif?: boolean; bold?: boolean; hand?: boolean; center?: boolean };
export function T({ c = 'ink', s = 15, serif, bold, hand, center, style, ...p }: TP) {
  const { t, f } = useLook();
  const family = hand ? (bold ? f.bold : f.family) : serif ? (bold ? SERIF_B : SERIF) : UI;
  return <Text {...p} style={[{ color: t[c], fontSize: s, fontFamily: family, textAlign: center ? 'center' : undefined, fontWeight: bold && !hand && !serif ? '700' : undefined }, style]} />;
}

export function Paper({ children, style, tape }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; tape?: boolean }) {
  const { t } = useLook();
  return (
    <View style={[{ backgroundColor: t.paper, borderRadius: 22, padding: 18, shadowColor: t.shadow, shadowOpacity: t.dark ? 0.4 : 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 }, style]}>
      {tape && <View style={{ position: 'absolute', top: -11, alignSelf: 'center', width: 110, height: 26, borderRadius: 3, backgroundColor: t.tape, transform: [{ rotate: '-2.5deg' }] }} />}
      {children}
    </View>
  );
}

export function Btn({ title, onPress, kind = 'plain', style, icon, sub, disabled, small }:
  { title: string; onPress: () => void; kind?: 'plain' | 'primary' | 'danger'; style?: StyleProp<ViewStyle>; icon?: string; sub?: string; disabled?: boolean; small?: boolean }) {
  const { t } = useLook();
  const bg = kind === 'primary' ? t.accent : kind === 'danger' ? '#d9534f' : t.chip;
  const fg = kind === 'plain' ? 'ink' : 'accentInk';
  return (
    <Pressable disabled={disabled} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [{ backgroundColor: bg, borderRadius: small ? 12 : 16, paddingVertical: small ? 8 : 14, paddingHorizontal: small ? 12 : 16, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, style]}>
      {icon ? <Text style={{ fontSize: 22 }}>{icon}</Text> : null}
      <View style={{ flex: icon ? 1 : undefined, flexGrow: icon ? 1 : 1 }}>
        <T bold s={small ? 13 : 15} c={kind === 'danger' ? 'accentInk' : fg} center={!icon} style={kind === 'danger' ? { color: '#fff' } : undefined}>{title}</T>
        {sub ? <T s={12} c={kind === 'plain' ? 'ink2' : 'accentInk'} style={{ opacity: kind === 'plain' ? 1 : 0.85, marginTop: 2 }}>{sub}</T> : null}
      </View>
      {icon ? <T c="ink2" s={20}>›</T> : null}
    </Pressable>
  );
}

export function Chip({ emoji, label, on, onPress, small }: { emoji: string; label: string; on: boolean; onPress: () => void; small?: boolean }) {
  const { t } = useLook();
  const sc = useRef(new Animated.Value(1)).current;
  useEffect(() => { if (on) { sc.setValue(0.8); Animated.spring(sc, { toValue: 1.15, friction: 4, useNativeDriver: true }).start(); } else sc.setValue(1); }, [on]);
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ minWidth: small ? 50 : 56, paddingTop: 8, paddingBottom: 6, paddingHorizontal: 6, borderRadius: 16, alignItems: 'center', backgroundColor: on ? t.accent2 : t.chip, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <Animated.Text style={{ fontSize: small ? 20 : 24, opacity: on ? 1 : 0.75, transform: [{ scale: sc }] }}>{emoji}</Animated.Text>
      <T s={11} c={on ? 'ink' : 'ink2'} bold={on} style={{ marginTop: 2 }}>{label}</T>
    </Pressable>
  );
}

export function Seg<K extends string>({ items, value, onChange }: { items: [K, string][]; value: K; onChange: (k: K) => void }) {
  const { t } = useLook();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.chip, borderRadius: 14, padding: 4, gap: 4 }}>
      {items.map(([k, label]) => (
        <Pressable key={k} onPress={() => { tap(); onChange(k); }} style={{ flex: 1, paddingVertical: 9, borderRadius: 11, alignItems: 'center', backgroundColor: value === k ? t.paper : 'transparent', elevation: value === k ? 2 : 0 }}>
          <T s={13} c={value === k ? 'ink' : 'ink2'} bold={value === k} numberOfLines={1}>{label}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function Avatar({ name, id, size = 24 }: { name?: string | null; id?: string; size?: number }) {
  const n = (name || '?').trim();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: AV_COLORS[hashStr(id || n) % AV_COLORS.length], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontSize: size * 0.45, fontWeight: '700' }}>{n.slice(0, 1)}</Text>
    </View>
  );
}

export function Tag({ text, strong }: { text: string; strong?: boolean }) {
  const { t } = useLook();
  return <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: strong ? t.accent : t.chip, alignSelf: 'flex-start' }}><T s={10.5} c={strong ? 'accentInk' : 'ink2'} bold={strong}>{text}</T></View>;
}

export function Field(p: React.ComponentProps<typeof TextInput>) {
  const { t } = useLook();
  const [focus, setFocus] = useState(false);
  return <TextInput placeholderTextColor={t.ink2} {...p} onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
    style={[{ borderWidth: 2, borderColor: focus ? t.accent : t.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: t.bg, color: t.ink, fontFamily: UI, fontSize: 15 }, p.style]} />;
}

/* ---------- 토스트 · 대화상자 ---------- */
type DlgBtn = [string, any, ('ok' | 'danger')?];
type Dlg = { msg?: string; body?: React.ReactNode; buttons: DlgBtn[]; resolve: (v: any) => void } | null;
type Ui = { toast: (m: string, ms?: number) => void; dialog: (msg: string | null, buttons: DlgBtn[], body?: React.ReactNode) => Promise<any>;
  ask: (msg: string, ok?: string, danger?: boolean) => Promise<boolean>; notice: (msg: string) => Promise<void>; busy: (msg: string | null) => void };
export const UiCtx = createContext<Ui>(null as any);
export const useUi = () => useContext(UiCtx);

export function UiProvider({ children }: { children: React.ReactNode }) {
  const { t } = useLook();
  const [toastMsg, setToast] = useState('');
  const op = useRef(new Animated.Value(0)).current;
  const timer = useRef<any>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [busyMsg, setBusy] = useState<string | null>(null);
  const api: Ui = {
    toast(m, ms = 2200) {
      setToast(m); clearTimeout(timer.current);
      Animated.timing(op, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      timer.current = setTimeout(() => Animated.timing(op, { toValue: 0, duration: 250, useNativeDriver: true }).start(), ms);
    },
    dialog(msg, buttons, body) { return new Promise((resolve) => setDlg({ msg: msg || undefined, body, buttons, resolve })); },
    ask(msg, ok = '확인', danger) { return api.dialog(msg, [['취소', false], [ok, true, danger ? 'danger' : 'ok']]); },
    async notice(msg) { await api.dialog(msg, [['확인', true, 'ok']]); },
    busy: setBusy,
  };
  const close = (v: any) => { const d = dlg; setDlg(null); d?.resolve(typeof v === 'function' ? v() : v); };
  return (
    <UiCtx.Provider value={api}>
      {children}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: 110, alignSelf: 'center', maxWidth: '88%', opacity: op, transform: [{ translateY: op.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>
        <View style={{ backgroundColor: t.ink, borderRadius: 99, paddingVertical: 11, paddingHorizontal: 18 }}><T c="ink" s={13.5} center style={{ color: t.bg }}>{toastMsg}</T></View>
      </Animated.View>
      <Modal transparent visible={!!dlg} animationType="fade" onRequestClose={() => close(dlg?.buttons[0]?.[1])} statusBarTranslucent>
        <View style={st.dim}>
          <View style={[st.box, { backgroundColor: t.paper }]}>
            <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 4 }}>
              {dlg?.msg ? <T center s={14.5} style={{ lineHeight: 24, marginBottom: 18 }}>{dlg.msg}</T> : null}
              {dlg?.body}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              {dlg?.buttons.map(([label, v, k], i) => (
                <Pressable key={i} onPress={() => { tap(); close(v); }} style={{ flex: 1, padding: 13, borderRadius: 14, alignItems: 'center', backgroundColor: k === 'ok' ? t.accent : k === 'danger' ? '#d9534f' : t.chip }}>
                  <T bold c={k ? 'accentInk' : 'ink'} style={k === 'danger' ? { color: '#fff' } : undefined}>{label}</T>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
      <Modal transparent visible={busyMsg != null} animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
        <View style={st.dim}><View style={[st.box, { backgroundColor: t.paper, alignItems: 'center' }]}><ActivityIndicator color={t.accent} size="large" /><T center style={{ marginTop: 14 }}>{busyMsg}</T></View></View>
      </Modal>
    </UiCtx.Provider>
  );
}
const st = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  box: { width: '100%', maxWidth: 360, borderRadius: 22, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 16 },
});

/* ---------- "참 잘했어요" 도장 ---------- */
export function Stamp({ show, date, msg, onDone }: { show: boolean; date: string; msg: string; onDone: () => void }) {
  const { t } = useLook();
  const a = useRef(new Animated.Value(0)).current;
  const m = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!show) return;
    a.setValue(0); m.setValue(0);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Animated.sequence([
      Animated.parallel([Animated.timing(a, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
        Animated.timing(m, { toValue: 1, duration: 400, delay: 300, useNativeDriver: true })]),
      Animated.delay(1200),
      Animated.parallel([Animated.timing(a, { toValue: 2, duration: 300, useNativeDriver: true }), Animated.timing(m, { toValue: 0, duration: 300, useNativeDriver: true })]),
    ]).start(() => onDone());
  }, [show]);
  if (!show) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: t.dark ? 'rgba(29,28,41,0.55)' : 'rgba(244,236,223,0.55)',
      opacity: a.interpolate({ inputRange: [0, 0.3, 1, 2], outputRange: [0, 1, 1, 0] }) }]}>
      <Animated.View style={{ width: 150, height: 150, borderRadius: 75, borderWidth: 5, borderColor: t.stamp, backgroundColor: t.paper + 'dd', alignItems: 'center', justifyContent: 'center',
        transform: [{ rotate: '-14deg' }, { scale: a.interpolate({ inputRange: [0, 1, 2], outputRange: [2.6, 1, 1] }) }] }}>
        <View style={{ position: 'absolute', top: 5, left: 5, right: 5, bottom: 5, borderRadius: 70, borderWidth: 1.5, borderColor: t.stamp }} />
        <Text style={{ color: t.stamp, fontFamily: SERIF_B, fontSize: 22 }}>참 잘했어요</Text>
        <Text style={{ color: t.stamp, fontFamily: SERIF, fontSize: 12, marginTop: 4 }}>{date}</Text>
      </Animated.View>
      <Animated.View style={{ opacity: m, transform: [{ translateY: m.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }], marginTop: 22, paddingHorizontal: 20 }}>
        <T bold center s={15} style={{ lineHeight: 24 }}>{msg}</T>
      </Animated.View>
    </Animated.View>
  );
}
