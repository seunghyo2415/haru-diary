// 백업 파일(.json, 사진 포함) 만들기·불러오기, 엑셀(CSV) 내보내기. 웹 버전 백업 파일과 서로 호환
import * as DocumentPicker from 'expo-document-picker';
import { File, FileMode, Paths } from 'expo-file-system';
import * as FS from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { DOW, Entry, keyOf, moodOf, parseKey, fmtTime, VIS, weatherOf, Visibility } from './data';
import { readPhoto64, savePhotoBase64 } from './store';

const APP_ID = 'haru-diary';
export const backupName = () => `하루한장-일기-백업-${keyOf(new Date())}.json`;

/** 사진이 많아도 메모리가 넘치지 않게 일기 하나씩 파일에 이어 쓴다 */
export async function writeBackup(list: Entry[], progress: (i: number) => void): Promise<string> {
  const file = new File(Paths.cache, backupName());
  if (file.exists) file.delete();
  file.create();
  const h = file.open(FileMode.ReadWrite);
  const enc = new TextEncoder();
  try {
    await h.writeBytes(enc.encode(`{"app":"${APP_ID}","version":2,"exportedAt":"${new Date().toISOString()}","count":${list.length},"entries":[`));
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const photos = [];
      for (const p of e.photos) photos.push({ full: 'data:image/jpeg;base64,' + (await readPhoto64(p)), thumb: 'data:image/jpeg;base64,' + (await readPhoto64(p, true)), remote: p.remote || null });
      await h.writeBytes(enc.encode((i ? ',' : '') + JSON.stringify({ ...e, photos })));
      progress(i + 1);
    }
    await h.writeBytes(enc.encode(']}'));
  } finally { h.close(); }
  return file.uri;
}
export async function shareFile(uri: string, mimeType: string, title: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('공유를 쓸 수 없어요');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: title, UTI: mimeType === 'text/csv' ? 'public.comma-separated-values-text' : 'public.json' });
}

export async function pickBackup(): Promise<any | null | 'bad'> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  try {
    const data = JSON.parse(await FS.readAsStringAsync(r.assets[0].uri));
    if (!data || data.app !== APP_ID || !Array.isArray(data.entries)) return 'bad';
    return data;
  } catch { return 'bad'; }
}
/** 백업 속 일기 하나를 이 앱 형식으로 (사진은 파일로 저장) */
export async function importEntry(e: any): Promise<Entry> {
  const photos = [];
  for (const p of e.photos || []) {
    if (!p || typeof p.full !== 'string') continue;
    const b64 = (s: string) => s.slice(s.indexOf(',') + 1);
    const ph = await savePhotoBase64(b64(p.full), typeof p.thumb === 'string' ? b64(p.thumb) : null);
    photos.push(p.remote ? { ...ph, remote: p.remote } : ph);
  }
  const vis: Visibility = e.visibility in VIS ? e.visibility : 'private';
  return { date: e.date, mood: moodOf(e.mood) ? e.mood : null, weather: weatherOf(e.weather) ? e.weather : null, title: String(e.title || ''), text: String(e.text || ''),
    photos, visibility: vis, audience: Array.isArray(e.audience) ? e.audience : [], remoteId: e.remoteId || null, sync: 'ok',
    createdAt: +e.createdAt || Date.now(), updatedAt: +e.updatedAt || Date.now() };
}

export async function writeCsv(list: Entry[]) {
  const q = (s: unknown) => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
  const rows = [['날짜', '요일', '제목', '기분', '날씨', '내용', '공개 범위', '사진 수', '처음 쓴 시각', '고친 시각'].map(q).join(',')];
  for (const e of list) rows.push([e.date, DOW[parseKey(e.date).getDay()], e.title, moodOf(e.mood)?.[2] || '', weatherOf(e.weather)?.[2] || '', e.text,
    VIS[e.visibility || 'private'][1], e.photos.length, fmtTime(e.createdAt), fmtTime(e.updatedAt)].map(q).join(','));
  const uri = FS.cacheDirectory + `하루한장-일기-${keyOf(new Date())}.csv`;
  await FS.writeAsStringAsync(uri, '﻿' + rows.join('\r\n'));
  return uri;
}
