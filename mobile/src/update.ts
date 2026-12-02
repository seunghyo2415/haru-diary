// 새 버전 확인
//  1) 앱 안 자동 업데이트(Expo Updates)가 켜져 있으면: 받아서 다시 시작 → 재설치 필요 없음
//  2) 앱 자체(APK)가 새로 나왔으면: 받을 곳 안내
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { VERSION_URL } from './config';

export type UpdateInfo = { kind: 'ota' } | { kind: 'apk'; url: string } | null;
export const appBuild = () => Number((Constants.expoConfig?.extra as any)?.build || 0);

export async function checkForUpdate(): Promise<UpdateInfo> {
  try {
    if (Updates.isEnabled && !__DEV__) {
      const r = await Updates.checkForUpdateAsync();
      if (r.isAvailable) return { kind: 'ota' };
    }
  } catch (e) { console.warn('ota check', e); }
  try {
    const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' } as any);
    if (!res.ok) return null;
    const v = await res.json();
    if (v.apk && v.apkUrl && appBuild() && v.apk > appBuild()) return { kind: 'apk', url: v.apkUrl };
  } catch {}
  return null;
}
export async function applyOta() {
  await Updates.fetchUpdateAsync();
  await Updates.reloadAsync();
}
export const otaLabel = () => (Updates.isEnabled ? (Updates.updateId ? Updates.updateId.slice(0, 7) : '기본') : '꺼짐');
