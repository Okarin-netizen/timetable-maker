// 教科ごとの駒の色。職員室の時間割ボードに貼るマグネットの色分けにならう。
import type { SchoolData } from '../model/types';

/** よく使う教科には決まった色を当てる（色相）。 */
const KNOWN: Record<string, number> = {
  jpn: 4, // 国語：赤
  soc: 28, // 社会：橙
  math: 214, // 数学：青
  sci: 140, // 理科：緑
  eng: 268, // 英語：紫
  mus: 330, // 音楽：桃
  art: 48, // 美術：黄土
  pe: 178, // 保体：青緑
  tech: 22, // 技家：茶
  moral: 200,
  hr: 96,
  sogo: 160,
  jiritsu: 300,
  sagyo: 60,
  seitan: 116,
};
const NAMES: [RegExp, number][] = [
  [/国語|国/, 4],
  [/社会|地理|歴史|公民/, 28],
  [/数学|算数/, 214],
  [/理科/, 140],
  [/英語|外国語/, 268],
  [/音楽/, 330],
  [/美術|図工/, 48],
  [/体育|保健/, 178],
  [/技術|家庭/, 22],
];

/** 教科の色相（0〜359）。決まった色がなければ、教科名から毎回同じ色を作る。 */
export function subjectHue(data: SchoolData, id?: string): number | undefined {
  if (!id) return undefined;
  if (Object.prototype.hasOwnProperty.call(KNOWN, id)) return KNOWN[id];
  const s = data.subjects.find((x) => x.id === id);
  if (!s) return undefined;
  for (const [re, h] of NAMES) if (re.test(s.name)) return h;
  let h = 0;
  for (const ch of s.id + s.name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/** 駒の背景・文字・縁の色。 */
export function chipStyle(hue: number | undefined): React.CSSProperties | undefined {
  if (hue === undefined) return undefined;
  return { '--h': hue } as React.CSSProperties;
}
