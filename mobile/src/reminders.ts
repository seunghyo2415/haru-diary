// 일기 쓰기 알림: 정해 둔 시간에 푸시 알림 한 번 (계속 울리는 알람 아님). 서버 없이 휴대폰이 직접 보낸다
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { DOW, keyOf, parseKey, fmtAt } from './data';
import { kv } from './store';

export type Repeat = 'once' | 'daily' | 'weekly' | 'biweekly';
export type Reminder = { id: string; at: string; label: string; repeat: Repeat; days: number[]; start: string; enabled: boolean };
export const REPEAT: Record<Repeat, string> = { once: '한 번', daily: '매일', weekly: '매주', biweekly: '격주' };

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export const loadReminders = () => kv.get<Reminder[]>('reminders', []);

export function repeatText(r: Reminder) {
  const days = [...r.days].sort();
  const d = days.length === 7 ? '매일' : days.join() === '1,2,3,4,5' ? '평일' : days.join() === '0,6' ? '주말' : days.map((i) => DOW[i]).join('·');
  if (r.repeat === 'once') { const x = parseKey(r.start); return `${x.getMonth() + 1}월 ${x.getDate()}일 한 번`; }
  if (r.repeat === 'daily') return '매일';
  if (r.repeat === 'weekly') return d === '매일' ? '매일' : `매주 ${d}`;
  return `격주 ${d}`;
}
export const describe = (r: Reminder) => `${repeatText(r)} ${fmtAt(r.at)}`;

/** 알림 권한: granted | denied | undetermined */
export async function permission(ask: boolean) {
  if (Platform.OS === 'web') return 'denied';
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && ask) status = (await Notifications.requestPermissionsAsync()).status;
  return status;
}

/** 일요일 시작 주 번호 */
const weekNum = (k: string) => { const [y, m, d] = k.split('-').map(Number); return Math.floor((Math.floor(Date.UTC(y, m - 1, d) / 864e5) + 4) / 7); };

/** 격주: 앞으로 12주 안의 날짜들 */
export function biweeklyDates(r: Reminder, from = new Date()): Date[] {
  const [h, m] = r.at.split(':').map(Number);
  const out: Date[] = [];
  const d = new Date(from); d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 7 * 12; i++) {
    const k = keyOf(d); const w = weekNum(k) - weekNum(r.start);
    if (w >= 0 && w % 2 === 0 && r.days.includes(d.getDay())) {
      const t = new Date(d); t.setHours(h, m, 0, 0);
      if (t.getTime() > from.getTime()) out.push(t);
    }
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** 저장된 알림을 모두 다시 예약 (앱을 열 때마다 · 알림을 바꿀 때마다) */
export async function reschedule(list?: Reminder[]) {
  if (Platform.OS === 'web') return;
  list = list || (await loadReminders());
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: '일기 쓰기 알림', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200] /* 짧게 한 번 */, lightColor: '#E0775C',
    });
  }
  await Notifications.cancelAllScheduledNotificationsAsync();
  const content = (r: Reminder): Notifications.NotificationContentInput => ({
    title: r.label || '오늘의 일기 쓸 시간이에요 ✍️', body: '오늘 하루는 어땠나요? 몇 줄만 남겨 볼까요?', data: { kind: 'reminder' },
    sound: 'default', sticky: false, autoDismiss: true, // 소리 한 번, 누르면 사라짐
  });
  const ch = Platform.OS === 'android' ? { channelId: 'reminders' } : {};
  for (const r of list) {
    if (!r.enabled) continue;
    const [hour, minute] = r.at.split(':').map(Number);
    if (r.repeat === 'daily') {
      await Notifications.scheduleNotificationAsync({ content: content(r), trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, ...ch } });
    } else if (r.repeat === 'weekly') {
      for (const d of r.days) await Notifications.scheduleNotificationAsync({ content: content(r), trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: d + 1, hour, minute, ...ch } });
    } else if (r.repeat === 'biweekly') {
      for (const date of biweeklyDates(r)) await Notifications.scheduleNotificationAsync({ content: content(r), trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...ch } });
    } else {
      const t = parseKey(r.start); t.setHours(hour, minute, 0, 0);
      if (t.getTime() > Date.now()) await Notifications.scheduleNotificationAsync({ content: content(r), trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: t, ...ch } });
    }
  }
}
export async function saveReminders(list: Reminder[]) { await kv.set('reminders', list); await reschedule(list); }
