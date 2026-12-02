// 색 테마 · 글씨체
export type Theme = {
  name: string; dark: boolean;
  bg: string; paper: string; ink: string; ink2: string; line: string; accent: string; accent2: string; accentInk: string;
  chip: string; shadow: string; tape: string; stamp: string;
};
export const THEMES: Record<string, Theme> = {
  cream: { name: '크림', dark: false, bg: '#f4ecdf', paper: '#fffaf2', ink: '#3d3229', ink2: '#8a7a6a', line: '#eadcc6', accent: '#e0775c', accent2: '#f6c9b8', accentInk: '#ffffff', chip: '#f3e8d8', shadow: '#3c2814', tape: 'rgba(240,170,150,0.55)', stamp: '#d9483b' },
  night: { name: '밤', dark: true, bg: '#1d1c29', paper: '#2a2940', ink: '#ece7f6', ink2: '#9d97b5', line: '#3b3956', accent: '#b9a3ff', accent2: '#4b4380', accentInk: '#1d1c29', chip: '#343250', shadow: '#000000', tape: 'rgba(185,163,255,0.35)', stamp: '#ff8a8a' },
  mint: { name: '민트', dark: false, bg: '#e4f1ea', paper: '#f8fffb', ink: '#2d3d36', ink2: '#6f877c', line: '#d2e6da', accent: '#3f9a78', accent2: '#b6dfcc', accentInk: '#ffffff', chip: '#e3f1e9', shadow: '#143c28', tape: 'rgba(120,200,170,0.5)', stamp: '#d9483b' },
  blossom: { name: '벚꽃', dark: false, bg: '#fbeaee', paper: '#fffafb', ink: '#4a3237', ink2: '#9b7a81', line: '#f2d6dc', accent: '#e57f98', accent2: '#f8cdd7', accentInk: '#ffffff', chip: '#fbe8ec', shadow: '#5a1e32', tape: 'rgba(150,190,240,0.45)', stamp: '#d9483b' },
};
export const THEME_CHOICES: [string, string, string[]][] = [
  ['auto', '자동', ['#f4ecdf', '#2a2940']], ['cream', '크림', ['#f4ecdf']], ['night', '밤', ['#2a2940']], ['mint', '민트', ['#cfe8db']], ['blossom', '벚꽃', ['#f8d5dd']],
];

export type FontSet = { name: string; family: string; bold: string; size: number; lh: number };
export const FONTS: Record<string, FontSet> = {
  gaegu: { name: '손글씨', family: 'Gaegu_400Regular', bold: 'Gaegu_700Bold', size: 21, lh: 36 },
  pen: { name: '펜글씨', family: 'NanumPenScript_400Regular', bold: 'NanumPenScript_400Regular', size: 26, lh: 36 },
  batang: { name: '바탕', family: 'GowunBatang_400Regular', bold: 'GowunBatang_700Bold', size: 17, lh: 34 },
  dodum: { name: '돋움', family: 'GowunDodum_400Regular', bold: 'GowunDodum_400Regular', size: 17, lh: 34 },
};
export const UI = 'GowunDodum_400Regular';
export const SERIF = 'GowunBatang_400Regular';
export const SERIF_B = 'GowunBatang_700Bold';
