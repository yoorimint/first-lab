// 색 묶음(테마)이 다른 파일을 한데 모을 때: '강조색 1' 같은 이름표를 그 파일에서 보이던 색으로 바꿔 적음
const ORDER = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink']; // 칸 색의 theme="번호" 차례
const ALIAS = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

/** 테마 XML → { lt1: 'FFFFFF', … } */
export function themeColors(xml) {
  const scheme = /<a:clrScheme[\s\S]*?<\/a:clrScheme>/.exec(xml)?.[0] ?? '';
  return Object.fromEntries(ORDER.flatMap((name) => {
    const hex = new RegExp(`<a:${name}>\\s*<a:\\w+[^>]*?(?:lastClr|val)="([\\dA-Fa-f]{6})"`).exec(scheme)?.[1];
    return hex ? [[name, hex.toUpperCase()]] : [];
  }));
}

/** 밝기(tint -1~1)를 먹인 색. 색상·채도는 두고 밝기만 바꿈 (엑셀과 같은 방식) */
export function tinted(hex, tint) {
  if (!tint) return hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const light = (max + min) / 2;
  const next = tint < 0 ? light * (1 + tint) : light * (1 - tint) + tint;
  const reach = (l) => 1 - Math.abs(2 * l - 1); // 그 밝기에서 낼 수 있는 가장 큰 색 폭
  const scale = reach(light) ? reach(next) / reach(light) : 0;
  return [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, next + (v - light) * scale)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** 이름표로 적힌 색을 진짜 색으로 (칸 모양·시트·차트·그림의 XML) */
export function fixColors(xml, colors) {
  return xml
    .replace(/(<[\w:]*color\b[^>]*?)\stheme="(\d+)"([^>]*>)/gi, (all, head, n, tail) => {
      const hex = colors[ORDER[n]];
      return hex ? `${head} rgb="FF${tinted(hex, Number(/\stint="([^"]*)"/.exec(head + tail)?.[1] ?? 0))}"${tail}`.replace(/\stint="[^"]*"/, '') : all;
    })
    .replace(/<a:schemeClr val="(\w+)"\s*(?:\/>|>([\s\S]*?)<\/a:schemeClr>)/g, (all, name, inner = '') => { const hex = colors[ALIAS[name] ?? name]; return hex ? `<a:srgbClr val="${hex}">${inner}</a:srgbClr>` : all; })
    .replace(/<scheme val="(?:minor|major)"\s*\/>/g, ''); // 글꼴도 적힌 이름대로
}
