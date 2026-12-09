// 공책 줄: 실제로 그려진 글자 줄 위치(onTextLayout)를 재서 그 아래에 줄을 긋는다.
// 글씨체·크기·안드로이드 줄 간격 처리 방식이 달라도 글자와 줄이 어긋나지 않게.
import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';
import { useLook } from './ui';

type Line = { y: number; height: number; ascender: number; text: string };

/** 각 글자 줄의 밑줄 위치(영역 위쪽 기준 y) */
export function ruleYs(lines: Line[], size: number, lh: number, minLines: number, minHeight: number) {
  const out: number[] = [];
  if (lines.length) {
    for (const l of lines) out.push(Math.round(l.y + l.ascender + size * 0.3));
  } else out.push(Math.round(lh * 0.8));
  const pitch = lines.length > 1 ? lines[1].y - lines[0].y : lines[0]?.height || lh;
  while (out.length < minLines || out[out.length - 1] + pitch < minHeight - 2) out.push(out[out.length - 1] + pitch);
  return { ys: out, pitch };
}

function Rules({ ys }: { ys: number[] }) {
  const { t } = useLook();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
      {ys.map((y, i) => <View key={i} style={{ position: 'absolute', left: 0, right: 0, top: y, height: 1, backgroundColor: t.line }} />)}
    </View>
  );
}

/* ---------- 읽기용 ---------- */
export function LinedText({ text, minLines = 4 }: { text: string; minLines?: number }) {
  const { t, f } = useLook();
  const [lines, setLines] = useState<Line[]>([]);
  const [h, setH] = useState(0);
  const { ys } = ruleYs(lines, f.size, f.lh, minLines, h);
  return (
    <View onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      <Rules ys={ys} />
      <Text selectable onTextLayout={(e) => setLines(e.nativeEvent.lines)}
        style={{ fontFamily: f.family, fontSize: f.size, lineHeight: f.lh, color: t.ink, includeFontPadding: false, minHeight: f.lh * minLines }}>
        {text}
      </Text>
    </View>
  );
}

/* ---------- 쓰기용 ---------- */
export type LinedEditorHandle = { focus: () => void; measureCursor: (cb: (top: number, bottom: number) => void) => void };
type EditorProps = { value: string; onChangeText: (v: string) => void; placeholder: string; minLines?: number; onCursorMove?: () => void };

/**
 * 보이지 않는 거울 글자(Text)로 줄 위치를 재고, 같은 위치에 밑줄을 긋는다.
 * 빈 칸 안내 문구도 이 거울 글자로 직접 그려서 줄에 맞춘다 (안드로이드 기본 안내 문구는 줄 간격을 따르지 않음).
 */
export const LinedEditor = forwardRef<LinedEditorHandle, EditorProps>(function LinedEditor({ value, onChangeText, placeholder, minLines = 6, onCursorMove }, ref) {
  const { t, f } = useLook();
  const input = useRef<any>(null);
  const area = useRef<any>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [h, setH] = useState(0);
  const sel = useRef(value.length);
  const linesRef = useRef<Line[]>([]); linesRef.current = lines;
  const { ys, pitch } = ruleYs(lines, f.size, f.lh, minLines, h);

  // 커서가 있는 줄 (거울 글자의 줄별 글자 수로 계산)
  const cursorLine = () => {
    const ls = linesRef.current; if (!ls.length || !value) return ls[0] || null;
    let n = 0;
    for (const l of ls) { n += l.text.length; if (sel.current < n || (sel.current === n && !l.text.endsWith('\n'))) return l; }
    return ls[ls.length - 1];
  };
  useImperativeHandle(ref, () => ({
    focus: () => input.current?.focus(),
    measureCursor(cb) {
      const l = cursorLine();
      area.current?.measureInWindow((_x: number, y: number) => {
        // 줄바꿈 직후 빈 새 줄은 거울에 아직 없을 수 있어 한 줄 아래로
        const extra = value.endsWith('\n') && sel.current === value.length ? pitch : 0;
        const top = y + (l ? l.y : 0) + extra;
        cb(top, top + (l ? l.height : f.lh));
      });
    },
  }));

  const common = { fontFamily: f.family, fontSize: f.size, lineHeight: f.lh, includeFontPadding: false, padding: 0, paddingTop: 0 } as const;
  return (
    <View ref={area} collapsable={false} onLayout={(e) => setH(e.nativeEvent.layout.height)} style={{ minHeight: f.lh * minLines }}>
      <Rules ys={ys} />
      {/* 거울 글자: 값이 있으면 아예 안 그림(opacity 0 — 투명 색은 일부 휴대폰에서 겹쳐 보임), 비어 있으면 안내 문구로 보임 */}
      <Text pointerEvents="none" onTextLayout={(e) => { setLines(e.nativeEvent.lines); onCursorMove?.(); }}
        style={[common, { position: 'absolute', left: 0, right: 0, top: 0, color: t.ink2 + '99', opacity: value ? 0 : 1 }]}>
        {(value || placeholder) + '​'}
      </Text>
      <TextInput ref={input} value={value} onChangeText={onChangeText} multiline scrollEnabled={false} textAlignVertical="top"
        onSelectionChange={(e) => { sel.current = e.nativeEvent.selection.end; onCursorMove?.(); }}
        onFocus={() => setTimeout(() => onCursorMove?.(), 350)}
        style={[common, { color: t.ink, minHeight: f.lh * minLines, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any]} />
    </View>
  );
});
