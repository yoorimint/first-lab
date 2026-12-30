// 파워포인트 안의 진짜 그래프(차트) 한 장의 XML. 파워포인트에서 눌러 숫자와 색을 고칠 수 있음
// o: { kind, labels, series: [{ name, values }] (빈칸은 null), colors, unit, theme: { ink, soft, faint, bg }, big, show?: true/false, scale?: { low, high, step }, dim?: { color, row, at } }
import { esc } from '../../pdf/js/office.js';
import { digitsOf, FEW, scaleOf, sideOf } from './flat.js';

const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006';
const OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const FONT = '<a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/>';
export const hex = (color) => color.replace('#', '').toUpperCase();
export const solid = (color) => `<a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill>`;
export const letter = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));

/** 종류마다 다른 것: 바깥 태그, 쌓는 법, 숫자 자리 (쌓은 막대에 outEnd 를 쓰면 파워포인트가 파일을 못 엶) */
const KINDS = {
  bar: { tag: 'barChart', dir: 'col', grouping: 'clustered', at: 'outEnd', gap: 60 },
  side: { tag: 'barChart', dir: 'bar', grouping: 'clustered', at: 'outEnd', gap: 55 },
  stack: { tag: 'barChart', dir: 'col', grouping: 'stacked', at: 'ctr', gap: 60 },
  share: { tag: 'barChart', dir: 'col', grouping: 'percentStacked', at: 'ctr', gap: 60 },
  line: { tag: 'lineChart', grouping: 'standard', at: 't' },
  pie: { tag: 'doughnutChart' },
};

export function chartXml(o) {
  const t = o.theme;
  const how = KINDS[o.kind];
  const n = o.labels.length;
  const [line, pie] = [o.kind === 'line', o.kind === 'pie'];
  const font = (size, color, bold = 0) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${Math.round(size * o.big * 100)}" b="${bold}">${solid(color)}${FONT}</a:defRPr></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr>`;
  const strs = (ref, list) => `<c:strRef><c:f>${ref}</c:f><c:strCache><c:ptCount val="${list.length}"/>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
  const all = o.series.flatMap((s) => s.values).filter((v) => v !== null);
  const few = o.show ?? o.series.length * n <= FEW;
  const { low, high, step } = o.scale ?? scaleOf(all); // 화면에서 본 눈금 그대로
  const shows = (percent = 0) => `<c:showLegendKey val="0"/><c:showVal val="${percent ? 0 : 1}"/><c:showCatName val="${percent ? 1 : 0}"/><c:showSerName val="0"/><c:showPercent val="${percent}"/><c:showBubbleSize val="0"/>`;
  const code = (values) => { const d = digitsOf(values); return `#,##0${d ? `.${'0'.repeat(d)}` : ''}`; };
  const format = `<c:numFmt formatCode="${code(all)}" sourceLinked="0"/>`;
  const one = (k, i) => { const side = sideOf(o.series, k, i); return side ? `<c:dLbl><c:idx val="${i}"/>${format}<c:spPr><a:noFill/></c:spPr>${font(13, t.ink, 1)}<c:dLblPos val="${side[0]}"/>${shows()}</c:dLbl>` : `<c:dLbl><c:idx val="${i}"/><c:delete val="1"/></c:dLbl>`; };
  const point = (i, color) => `<c:dPt><c:idx val="${i}"/>${pie ? '' : '<c:invertIfNegative val="0"/>'}<c:bubble3D val="0"/><c:spPr>${solid(color)}${pie ? `<a:ln w="19050">${solid(t.bg)}</a:ln>` : ''}</c:spPr></c:dPt>`;
  const looks = (s, i) => {
    if (pie) return s.values.map((_, k) => point(k, o.colors[k % o.colors.length])).join('');
    if (line) return `<c:marker><c:symbol val="circle"/><c:size val="8"/><c:spPr>${solid(o.colors[i])}</c:spPr></c:marker>`;
    return `<c:invertIfNegative val="0"/>${o.dim ? s.values.map((_, k) => (o.dim.row === k ? '' : point(k, o.dim.color))).join('') : ''}`;
  };
  const labels = (s, i) => {
    if (!few) return '';
    if (pie) return `<c:dLbls><c:numFmt formatCode="0.0%" sourceLinked="0"/><c:spPr><a:noFill/></c:spPr>${font(13, t.ink, 1)}${shows(1)}<c:separator>\n</c:separator><c:showLeaderLines val="1"/></c:dLbls>`;
    return `<c:dLbls>${line ? s.values.map((_, k) => one(i, k)).join('') : ''}${format}${font(13, how.at === 'ctr' ? o.inside?.[i] ?? t.ink : t.ink, 1)}<c:dLblPos val="${how.at}"/>${shows()}</c:dLbls>`;
  };
  const series = o.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strs(`Sheet1!$${letter(i + 1)}$1`, [s.name])}</c:tx>${pie ? '' : `<c:spPr>${line ? `<a:ln w="38100" cap="rnd">${solid(o.colors[i])}<a:round/></a:ln>` : solid(o.colors[i])}</c:spPr>`}${looks(s, i)}${labels(s, i)}<c:cat>${strs(`Sheet1!$A$2:$A$${n + 1}`, o.labels)}</c:cat><c:val><c:numRef><c:f>Sheet1!$${letter(i + 1)}$2:$${letter(i + 1)}$${n + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${s.values.map((v, k) => (v === null ? '' : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`)).join('')}</c:numCache></c:numRef></c:val>${line ? '<c:smooth val="0"/>' : ''}</c:ser>`).join('');
  const axes = '<c:axId val="111"/><c:axId val="112"/>';
  const body = pie ? `<c:doughnutChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/><c:holeSize val="56"/></c:doughnutChart>`
    : line ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${axes}</c:lineChart>`
      : `<c:barChart><c:barDir val="${how.dir}"/><c:grouping val="${how.grouping}"/><c:varyColors val="0"/>${series}<c:gapWidth val="${how.gap}"/>${how.at === 'ctr' ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>`;
  const [across, share] = [how.dir === 'bar', o.kind === 'share'];
  const category = `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="${across ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${across ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="12700">${solid(t.soft)}</a:ln></c:spPr>${font(14, t.ink)}<c:crossAx val="112"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const hidden = across && few; // 막대 끝에 숫자가 다 있으면 눈금은 필요 없음
  const value = `<c:valAx><c:axId val="112"/><c:scaling><c:orientation val="minMax"/>${share ? '' : `<c:max val="${high}"/><c:min val="${low}"/>`}</c:scaling><c:delete val="${hidden ? 1 : 0}"/><c:axPos val="${across ? 't' : 'l'}"/>${hidden ? '' : `<c:majorGridlines><c:spPr><a:ln w="6350">${solid(t.faint)}</a:ln></c:spPr></c:majorGridlines>`}<c:numFmt formatCode="${share ? '0%' : `${code([step])}${o.unit ? `&quot;${esc(o.unit)}&quot;` : ''}`}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${font(12, t.soft)}<c:crossAx val="111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/>${share ? '' : `<c:majorUnit val="${step}"/>`}</c:valAx>`;
  return `${XML}<c:chartSpace xmlns:c="${DRAWING}/chart" xmlns:a="${DRAWING}/main" xmlns:r="${OD}"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>${body}${pie ? '' : category + value}</c:plotArea>${o.series.length > 1 && !pie ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${font(14, t.ink)}</c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}
