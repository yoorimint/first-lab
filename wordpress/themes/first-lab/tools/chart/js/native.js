// 그래프 → 파워포인트 한 장. 막대를 누르면 엑셀 자료를 고칠 수 있는 진짜 차트로 들어감
import { makePptx } from '../../slides/js/pptx.js';
import { TALL, WIDE } from '../../slides/js/theme.js';
import { inkOn, themeOf } from './theme.js';
import { scaleOf, slicesOf, sorted } from './shape.js';

export function toPptx(chart, given) {
  const pie = chart.kind === 'pie';
  const data = pie || chart.ordered ? given : sorted(given, chart.sort);
  const slices = pie ? slicesOf(data, chart.sort, chart.col) : null;
  const t = themeOf(chart, pie ? slices.length : data.series.length);
  const series = pie ? [{ name: data.series[Math.min(chart.col ?? 0, data.series.length - 1)].name, values: slices.map((s) => s.value) }] : data.series;
  const labels = pie ? slices.map((s) => s.label) : data.labels;
  const values = series.flatMap((s) => s.values).filter((v) => v !== null);
  const sums = data.labels.flatMap((_, i) => [1, -1].map((sign) => data.series.reduce((n, s) => n + Math.max(0, sign * (s.values[i] ?? 0)), 0) * sign));
  const row = chart.focus?.row === undefined ? -1 : pie ? -1 : data.rows.indexOf(chart.focus.row);
  const theme = { name: '그래프', bg: t.bg, ink: t.ink, soft: t.soft, faint: t.faint, tint: t.faint, main: t.colors[0], second: t.colors[1] ?? t.colors[0] };
  const text = (value, box, more) => ({ op: 'text', x: 48, w: WIDE - 96, align: 'left', valign: 'top', gap: 1.25, color: t.ink, paras: [{ runs: [{ text: value }] }], ...box, ...more });
  const title = chart.title?.trim();
  const unit = chart.unit?.trim();
  const source = chart.source?.trim();
  const colors = chart.focus?.col !== undefined && !pie && data.series.length > 1 ? data.series.map((s, i) => (s.at === chart.focus.col ? t.colors[i] : t.calm)) : t.colors;
  const top = title ? 84 : 28;
  const ops = [
    { op: 'rect', x: 0, y: 0, w: WIDE, h: TALL, fill: t.bg },
    ...(title ? [text(title, { y: 26, h: 48 }, { size: 28, role: 'title', valign: 'middle', paras: [{ runs: [{ text: title, bold: true }] }] })] : []),
    ...(unit && !pie ? [text(`단위: ${unit}`, { y: top, h: 20 }, { size: 13, color: t.soft, align: 'right' })] : []),
    { op: 'chart', x: 40, y: top + 20, w: WIDE - 80, h: TALL - top - 20 - (source ? 52 : 28), kind: chart.kind, corner: data.corner || ' ', labels, series, colors, unit: '', theme: t, big: 1, inside: row >= 0 && data.series.length === 1 ? undefined : t.colors.map(inkOn),
      show: chart.values === 'off' ? false : chart.values === 'on' ? true : undefined,
      scale: ['stack', 'share'].includes(chart.kind) ? scaleOf(sums) : scaleOf(values, chart.kind !== 'line' || chart.zero !== false),
      ...(row >= 0 && data.series.length === 1 && !['line'].includes(chart.kind) && { dim: { color: t.calm, row } }) },
    ...(source ? [text(/^(자료|출처)/.test(source) ? source : `자료: ${source}`, { y: TALL - 42, h: 20 }, { size: 12, color: t.soft })] : []),
  ];
  return makePptx([{ ops }], theme);
}
