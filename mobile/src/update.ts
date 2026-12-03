// 새 버전 확인
//  1) 화면·기능이 바뀐 버전: 앱이 알아서 받아 둠 → "다시 시작" 한 번이면 적용 (재설치 없음, 안 눌러도 다음에 켤 때 적용)
//  2) 앱 자체(APK)가 새로 필요할 때만: 받을 곳 안내
import Constants from 'expo-constants';
import { VERSION_URL } from './config';
import { OTA_ID, downloadUpdate, otaEnabled } from './ota';

export type UpdateInfo = { kind: 'ota'; id: string } | { kind: 'apk'; url: string } | null;
export const appBuild = () => Number((Constants.expoConfig?.extra as any)?.build || 0);

export async function checkForUpdate(): Promise<UpdateInfo> {
  try {
    const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' } as any);
    if (res.ok) {
      const v = await res.json();
      if (v.apk && v.apkUrl && appBuild() && v.apk > appBuild()) return { kind: 'apk', url: v.apkUrl };
    }
  } catch {}
  const id = await downloadUpdate();
  return id ? { kind: 'ota', id } : null;
}
export const versionLabel = () => `앱 ${appBuild() || '개발용'} · 코드 ${OTA_ID.slice(0, 7)}${otaEnabled ? '' : ' (자동 업데이트 꺼짐)'}`;
