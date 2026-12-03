// 하루한장 일기 — 앱 뼈대: 글꼴 · 테마 · 하단 탭 · 겹쳐 뜨는 화면 · 새 버전 알림
import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Linking, Modal, Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import * as Notifications from 'expo-notifications';
import { useFonts } from 'expo-font';
// 쓰는 굵기만 (안 쓰는 글꼴이 APK 에 들어가지 않게)
import { Gaegu_400Regular } from '@expo-google-fonts/gaegu/400Regular';
import { Gaegu_700Bold } from '@expo-google-fonts/gaegu/700Bold';
import { GowunBatang_400Regular } from '@expo-google-fonts/gowun-batang/400Regular';
import { GowunBatang_700Bold } from '@expo-google-fonts/gowun-batang/700Bold';
import { GowunDodum_400Regular } from '@expo-google-fonts/gowun-dodum/400Regular';
import { NanumPenScript_400Regular } from '@expo-google-fonts/nanum-pen-script/400Regular';
import { FONTS, THEMES } from './theme';
import { AppProvider, Overlay, Tab, useApp } from './state';
import { LookCtx, Stamp, T, UiProvider, tap, useLook, useUi } from './ui';
import { reschedule } from './reminders';
import { UpdateInfo, checkForUpdate } from './update';
import { confirmStarted, restartNow } from './ota';
import Write from './screens/Write';
import Book from './screens/Book';
import Friends, { Inbox } from './screens/Friends';
import Settings, { ReminderEdit } from './screens/Settings';
import { FriendEntry, MyEntry, Viewer } from './screens/Detail';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fonts] = useFonts({ Gaegu_400Regular, Gaegu_700Bold, GowunBatang_400Regular, GowunBatang_700Bold, GowunDodum_400Regular, NanumPenScript_400Regular });
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Look fontsReady={fonts} />
      </AppProvider>
    </SafeAreaProvider>
  );
}

function Look({ fontsReady }: { fontsReady: boolean }) {
  const app = useApp(); const scheme = useColorScheme();
  const th = app.settings.theme === 'auto' ? (scheme === 'dark' ? 'night' : 'cream') : app.settings.theme;
  const t = THEMES[th] || THEMES.cream; const f = FONTS[app.settings.font] || FONTS.gaegu;
  useEffect(() => { SystemUI.setBackgroundColorAsync(t.bg).catch(() => {}); }, [t.bg]);
  useEffect(() => { if (fontsReady && app.ready) SplashScreen.hideAsync().catch(() => {}); }, [fontsReady, app.ready]);
  if (!fontsReady || !app.ready) return null;
  return (
    <LookCtx.Provider value={{ t, f }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <UiProvider><Shell /></UiProvider>
    </LookCtx.Provider>
  );
}

const TABS: [Tab, string, string][] = [['write', '✏️', '쓰기'], ['book', '📖', '일기장'], ['friends', '👥', '친구'], ['set', '⚙️', '설정']];

function Shell() {
  const app = useApp(); const { t } = useLook(); const ins = useSafeAreaInsets(); const ui = useUi();
  const [upd, setUpd] = useState<UpdateInfo>(null);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    reschedule().catch(() => {}); // 격주 알림 날짜 채우기 등
    const sub = Notifications.addNotificationResponseReceivedListener(() => app.openWrite());
    const t0 = setTimeout(() => confirmStarted().catch(() => {}), 3000); // 잘 켜졌다고 표시
    const t1 = setTimeout(() => checkForUpdate().then(setUpd), 5000);
    const app$ = AppState.addEventListener('change', (st) => { if (st === 'active') checkForUpdate().then((u) => u && setUpd(u)); });
    return () => { sub.remove(); clearTimeout(t0); clearTimeout(t1); app$.remove(); };
  }, []);
  useEffect(() => { Animated.spring(slide, { toValue: upd ? 1 : 0, useNativeDriver: true, friction: 8 }).start(); }, [upd]);

  const badge = app.user ? app.unread + app.friends.filter((x) => x.status === 'pending' && x.incoming).length : 0;
  const goUpdate = async () => {
    if (!upd) return;
    if (upd.kind === 'apk') { Linking.openURL(upd.url); return; }
    if (!restartNow()) ui.toast('앱을 껐다 켜면 새 버전이 적용돼요');
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flex: 1, paddingTop: ins.top }}>
        {app.tab === 'write' && <Write />}
        {app.tab === 'book' && <Book />}
        {app.tab === 'friends' && <Friends />}
        {app.tab === 'set' && <Settings />}
      </View>

      {/* 하단 탭 */}
      <View style={{ position: 'absolute', bottom: ins.bottom + 12, alignSelf: 'center', flexDirection: 'row', gap: 2, padding: 6, borderRadius: 99, backgroundColor: t.paper,
        elevation: 10, shadowColor: t.shadow, shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }}>
        {TABS.map(([k, e, l]) => { const on = app.tab === k; return (
          <Pressable key={k} onPress={() => { tap(); if (k === 'write' && app.tab !== 'write') app.openWrite(); else app.setTab(k); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: on ? 16 : 14, borderRadius: 99, backgroundColor: on ? t.accent : 'transparent' }}>
            <T s={18} style={{ opacity: on ? 1 : 0.55 }}>{e}</T>
            {on && <T bold s={13} c="accentInk">{l}</T>}
            {k === 'friends' && badge > 0 && <View style={{ position: 'absolute', top: 4, right: 6, width: 9, height: 9, borderRadius: 5, backgroundColor: t.stamp }} />}
          </Pressable>); })}
      </View>

      {/* 새 버전 알림 */}
      <Animated.View pointerEvents={upd ? 'auto' : 'none'} style={{ position: 'absolute', top: ins.top + 10, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 10,
        backgroundColor: t.ink, borderRadius: 18, paddingVertical: 10, paddingLeft: 16, paddingRight: 10, elevation: 12,
        transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-160, 0] }) }] }}>
        <T s={13.5} style={{ flex: 1, color: t.bg, lineHeight: 19 }}>{upd?.kind === 'apk' ? '📱 앱 새 버전이 나왔어요. 받아서 설치하면 일기는 그대로 남아요.' : '✨ 새 버전을 받아 뒀어요! 다시 시작하면 바로 적용돼요.'}</T>
        <Pressable onPress={goUpdate} style={{ backgroundColor: t.accent, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 14 }}><T bold c="accentInk" s={13.5}>{upd?.kind === 'apk' ? '받기' : '다시 시작'}</T></Pressable>
        <Pressable onPress={() => setUpd(null)} hitSlop={8} style={{ padding: 4 }}><T s={14} style={{ color: t.bg, opacity: 0.6 }}>✕</T></Pressable>
      </Animated.View>

      {app.overlays.map((o, i) => <Layer key={i + o.kind} o={o} />)}
      <Stamp show={!!app.stamp} date={app.stamp?.date || ''} msg={app.stamp?.msg || ''} onDone={() => app.setStamp(null)} />
    </View>
  );
}

function Layer({ o }: { o: Overlay }) {
  const app = useApp(); const { t } = useLook();
  const viewer = o.kind === 'viewer';
  return (
    <Modal visible animationType={viewer ? 'fade' : 'slide'} transparent={viewer} onRequestClose={app.pop} statusBarTranslucent navigationBarTranslucent>
      <UiProvider>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: viewer ? 'transparent' : t.bg }]}>
          {o.kind === 'detail' && <MyEntry date={o.date} />}
          {o.kind === 'remote' && <FriendEntry id={o.id} />}
          {o.kind === 'inbox' && <Inbox />}
          {o.kind === 'reminder' && <ReminderEdit id={o.id} />}
          {o.kind === 'viewer' && <Viewer uri={o.uri} />}
        </View>
      </UiProvider>
    </Modal>
  );
}
