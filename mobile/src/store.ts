// 이 휴대폰 안의 저장소: 일기(JSON 한 파일) + 사진(파일) + 설정(AsyncStorage)
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FS from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import type { Entry, Photo } from './data';

const WEB = Platform.OS === 'web';
const DOC = WEB ? '' : FS.documentDirectory!;
const ENTRIES = DOC + 'entries.json';
export const PHOTO_DIR = DOC + 'photos/';

/* ---------- 설정 ---------- */
export const kv = {
  async get<T>(k: string, d: T): Promise<T> { try { const v = await AsyncStorage.getItem('haru.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  async set(k: string, v: unknown) { try { await AsyncStorage.setItem('haru.' + k, JSON.stringify(v)); } catch {} },
  async del(k: string) { try { await AsyncStorage.removeItem('haru.' + k); } catch {} },
};

/* ---------- 사진 ---------- */
const webPhotos = new Map<string, string>(); // 웹 미리보기용
export const fullUri = (p: Photo | string) => { const id = typeof p === 'string' ? p : p.id; return WEB ? webPhotos.get(id) || '' : `${PHOTO_DIR}${id}.jpg`; };
export const thumbUri = (p: Photo | string) => { const id = typeof p === 'string' ? p : p.id; return WEB ? webPhotos.get(id) || '' : `${PHOTO_DIR}${id}_t.jpg`; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

async function ensureDir() { if (WEB) return; const i = await FS.getInfoAsync(PHOTO_DIR); if (!i.exists) await FS.makeDirectoryAsync(PHOTO_DIR, { intermediates: true }); }

/** 고른 사진을 줄여서(긴 변 1600 / 썸네일 420) 앱 안에 저장 */
export async function savePhoto(srcUri: string, w = 0, h = 0): Promise<Photo> {
  const id = newId();
  if (WEB) { webPhotos.set(id, srcUri); return { id }; }
  await ensureDir();
  const make = async (max: number, q: number, dest: string) => {
    const ctx = ImageManipulator.manipulate(srcUri);
    if (Math.max(w, h) > max || !w) ctx.resize(w >= h ? { width: max } : { height: max });
    const img = await ctx.renderAsync();
    const r = await img.saveAsync({ compress: q, format: SaveFormat.JPEG });
    await FS.moveAsync({ from: r.uri, to: dest });
  };
  await make(1600, 0.84, fullUri(id));
  await make(420, 0.8, thumbUri(id));
  return { id };
}
/** base64 사진(백업·서버에서 받은 것)을 앱 안에 저장 */
export async function savePhotoBase64(full64: string, thumb64?: string | null): Promise<Photo> {
  const id = newId();
  if (WEB) { webPhotos.set(id, 'data:image/jpeg;base64,' + full64); return { id }; }
  await ensureDir();
  await FS.writeAsStringAsync(fullUri(id), full64, { encoding: FS.EncodingType.Base64 });
  if (thumb64) await FS.writeAsStringAsync(thumbUri(id), thumb64, { encoding: FS.EncodingType.Base64 });
  else {
    const img = await ImageManipulator.manipulate(fullUri(id)).resize({ width: 420 }).renderAsync();
    const r = await img.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
    await FS.moveAsync({ from: r.uri, to: thumbUri(id) });
  }
  return { id };
}
export async function readPhoto64(p: Photo, thumb = false) {
  if (WEB) return (webPhotos.get(p.id) || '').split(',')[1] || '';
  return FS.readAsStringAsync(thumb ? thumbUri(p) : fullUri(p), { encoding: FS.EncodingType.Base64 });
}
export async function deletePhotoFiles(p: Photo) {
  if (WEB) { webPhotos.delete(p.id); return; }
  await FS.deleteAsync(fullUri(p), { idempotent: true }); await FS.deleteAsync(thumbUri(p), { idempotent: true });
}

/* ---------- 일기 ---------- */
export async function loadEntries(): Promise<Record<string, Entry>> {
  if (WEB) return kv.get('webEntries', {});
  for (const f of [ENTRIES, ENTRIES + '.tmp']) { // 바꿔치기 도중 꺼졌으면 임시 파일에서
    const i = await FS.getInfoAsync(f);
    if (!i.exists) continue;
    try { return JSON.parse(await FS.readAsStringAsync(f)); } catch {}
  }
  return {};
}
let writing: Promise<void> = Promise.resolve();
/** 한 번에 하나씩, 임시 파일에 쓴 뒤 바꿔치기 (쓰다가 꺼져도 안전) */
export function saveEntries(all: Record<string, Entry>) {
  const json = JSON.stringify(all);
  writing = writing.then(async () => {
    if (WEB) { await kv.set('webEntries', all); return; }
    const tmp = ENTRIES + '.tmp';
    await FS.writeAsStringAsync(tmp, json);
    await FS.deleteAsync(ENTRIES, { idempotent: true });
    await FS.moveAsync({ from: tmp, to: ENTRIES });
  }).catch((e) => { console.warn('saveEntries', e); });
  return writing;
}
