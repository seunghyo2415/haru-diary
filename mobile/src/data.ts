// 일기장 공용 데이터 · 날짜 계산

export const MOODS = [
  ['happy', '😊', '행복'], ['love', '🥰', '설렘'], ['calm', '😌', '평온'], ['proud', '😎', '뿌듯'],
  ['soso', '😐', '그럭저럭'], ['tired', '😪', '피곤'], ['sad', '😢', '슬픔'], ['angry', '😤', '화남'],
] as const;
export const WEATHERS = [
  ['sun', '☀️', '맑음'], ['cloud', '⛅', '구름'], ['gray', '☁️', '흐림'], ['rain', '🌧️', '비'], ['snow', '❄️', '눈'], ['wind', '🌬️', '바람'],
] as const;
export type Visibility = 'private' | 'friends' | 'selected';
export const VIS: Record<Visibility, [string, string]> = { private: ['🔒', '나만 보기'], friends: ['👥', '친구 모두'], selected: ['🎯', '고른 친구'] };

export const PROMPTS = ['오늘 가장 기억에 남는 순간은?', '오늘 나를 웃게 한 건 뭐였나요?', '오늘 먹은 것 중 제일 맛있었던 건?', '오늘 고마웠던 사람이 있나요?',
  '오늘의 나에게 한마디 해준다면?', '오늘 새로 알게 된 게 있나요?', '오늘 조금 아쉬웠던 일은?', '내일 꼭 하고 싶은 일은?', '오늘 들은 말 중 기억에 남는 말은?',
  '오늘 하루를 한 단어로 표현하면?', '오늘 스스로 칭찬하고 싶은 점은?', '오늘 본 풍경 중 예뻤던 것은?', '요즘 자꾸 생각나는 건?', '오늘 가장 편안했던 시간은?',
  '오늘 들은 노래 중 좋았던 건?', '오늘 누구와 가장 많이 이야기했나요?', '오늘 작은 행복이 있었다면?', '오늘 나를 힘들게 한 건 뭐였나요?'];
export const GREETS = ['오늘 하루는 어땠나요?', '오늘도 수고 많았어요. 몇 줄만 남겨볼까요?', '잠들기 전, 오늘을 꼭 안아주세요.', '짧아도 괜찮아요. 오늘의 나를 기록해요.', '오늘 하루, 어떤 장면이 제일 오래 남았나요?'];
export const DOW = '일월화수목금토';
export const AV_COLORS = ['#e0775c', '#3f9a78', '#6a8ce0', '#b07cc6', '#e5a13b', '#e57f98', '#5aa9b5', '#8a7a6a'];

export const moodOf = (id?: string | null) => MOODS.find((m) => m[0] === id);
export const weatherOf = (id?: string | null) => WEATHERS.find((w) => w[0] === id);

export const pad = (n: number) => String(n).padStart(2, '0');
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
/** 새벽 4시 전엔 어제를 '오늘'로 */
export function diaryToday() { const n = new Date(); if (n.getHours() < 4) n.setDate(n.getDate() - 1); return keyOf(n); }
export function hashStr(s: string) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
export function fmtLong(k: string) { const d = parseKey(k); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`; }
export function fmtFull(k: string) { return `${parseKey(k).getFullYear()}년 ${fmtLong(k)}`; }
export function fmtTime(t: number | string) { const d = new Date(t); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function fmtShort(t: number | string) { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function ago(t: number | string) {
  const s = (Date.now() - new Date(t).getTime()) / 1000;
  if (s < 60) return '방금'; if (s < 3600) return `${Math.floor(s / 60)}분 전`; if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 2) return '어제'; const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
export const fmtAt = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h < 12 ? '오전' : '오후'} ${((h + 11) % 12) + 1}:${pad(m)}`; };

export function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); });
}

export type Photo = { id: string; remote?: string };
export type Entry = {
  date: string; mood: string | null; weather: string | null; title: string; text: string; photos: Photo[];
  visibility: Visibility; audience: string[]; remoteId: string | null; sync: 'ok' | 'pending';
  createdAt: number; updatedAt: number;
};

export function streakOf(has: (k: string) => boolean) {
  const d = parseKey(diaryToday()); if (!has(keyOf(d))) d.setDate(d.getDate() - 1);
  let n = 0; while (has(keyOf(d))) { n++; d.setDate(d.getDate() - 1); } return n;
}
export function matchQ(e: Entry, q: string) {
  const ql = q.toLowerCase();
  return (e.title || '').toLowerCase().includes(ql) || (e.text || '').toLowerCase().includes(ql) || fmtFull(e.date).includes(q) || moodOf(e.mood)?.[2] === q;
}
