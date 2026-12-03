// 앱 자체 업데이트(OTA) — Expo 계정 없이, 일기장 웹사이트(GitHub Pages)에서 새 앱 코드를 받는다.
//
// 서버:  {WEB_URL}ota/android/{네이티브 지문}/manifest.json  → { id, file, sha256, size }
//        {WEB_URL}ota/android/{네이티브 지문}/{file}          → 새 앱 코드 (Hermes 바이트코드)
// 휴대폰: files/ota/current/{index.android.bundle, id, build}   ← 네이티브 로더(HaruOtaPackage)가 이걸로 앱을 시작
//         files/ota/previous/  (되돌리기용) · pending · tries
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as FS from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import HaruOta from '../modules/haru-ota';
import { WEB_URL } from './config';

/** 이 앱 코드의 버전(커밋). 빌드할 때 들어간다 */
export const OTA_ID = process.env.EXPO_PUBLIC_OTA_ID || 'dev';
const extra = (Constants.expoConfig?.extra || {}) as { build?: number; fp?: string };
const DIR = (FS.documentDirectory || '') + 'ota/';
const enabled = Platform.OS === 'android' && !__DEV__ && !!HaruOta && !!extra.fp && !!extra.build && OTA_ID !== 'dev';

const read = async (p: string) => { try { return (await FS.readAsStringAsync(DIR + p)).trim(); } catch { return null; } };
const del = (p: string) => FS.deleteAsync(DIR + p, { idempotent: true });

/** 지금 실행 중인 코드가 내려받은 업데이트인지 */
export async function runningUpdate() { return enabled && (await read('current/id')) === OTA_ID; }

/** 앱이 잘 켜졌다고 표시 (안 하면 다음 실행 때 이전 버전으로 되돌아감) */
export async function confirmStarted() {
  if (!enabled) return;
  if (await runningUpdate()) { await del('pending'); await del('tries'); console.log(`HARU_OTA running ${OTA_ID}`); }
  else console.log(`HARU_OTA running embedded ${OTA_ID}`);
}

let busy = false;
/** 새 코드가 있으면 받아서 다음 실행 때 쓰이게 준비. 준비되면 새 id 를 돌려준다 */
export async function downloadUpdate(): Promise<string | null> {
  if (!enabled || busy) return null;
  busy = true;
  try {
    const res = await fetch(`${WEB_URL}ota/android/${extra.fp}/manifest.json?t=${Date.now()}`, { cache: 'no-store' } as any);
    if (!res.ok) return null;
    const m = (await res.json()) as { id: string; file: string; sha256: string; size: number };
    if (!m.id || !m.file || m.id === OTA_ID) return null;
    if ((await read('current/id')) === m.id) return m.id; // 이미 받아 둠 (다시 시작하면 적용)

    await del('staging');
    await FS.makeDirectoryAsync(DIR + 'staging', { intermediates: true });
    const dl = await FS.downloadAsync(`${WEB_URL}ota/android/${extra.fp}/${m.file}`, DIR + 'staging/index.android.bundle');
    if (dl.status !== 200) throw new Error('download ' + dl.status);
    // 받은 파일이 맞는지 확인 (크기 + SHA-256)
    const b64 = await FS.readAsStringAsync(DIR + 'staging/index.android.bundle', { encoding: FS.EncodingType.Base64 });
    const bin = atob(b64); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.length !== m.size) throw new Error('size mismatch');
    const hex = Array.from(new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes))).map((x) => x.toString(16).padStart(2, '0')).join('');
    if (hex !== m.sha256) throw new Error('hash mismatch');
    await FS.writeAsStringAsync(DIR + 'staging/id', m.id);
    await FS.writeAsStringAsync(DIR + 'staging/build', String(extra.build));

    // 바꿔 끼우기: current → previous, staging → current
    await del('previous');
    if ((await FS.getInfoAsync(DIR + 'current')).exists) await FS.moveAsync({ from: DIR + 'current', to: DIR + 'previous' });
    await FS.moveAsync({ from: DIR + 'staging', to: DIR + 'current' });
    await FS.writeAsStringAsync(DIR + 'pending', '1');
    await del('tries');
    console.log(`HARU_OTA downloaded ${m.id}`);
    return m.id;
  } catch (e) {
    console.warn('HARU_OTA', e);
    await del('staging');
    return null;
  } finally { busy = false; }
}

/** 지금 바로 새 버전으로 다시 시작 */
export function restartNow() { return !!HaruOta?.restart(); }
export const otaEnabled = enabled;
