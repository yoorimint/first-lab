// 문서 → A4 쪽(canvas). 미리보기·사진·PDF 가 모두 이 그림 하나를 씀
import { VAT_MODES, addDays, formatBizNo, hangulAmount, isBlank, lineAmount, toNumber, totals, won } from './calc.js';

const W = 794;
const H = 1123;
const M = 46;              // 바깥 여백
const INNER = W - M * 2;
const FONT = '"IBM Plex Sans KR", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const ROW = 27;            // 기본 줄 높이
const MIN_ROWS = 10;       // 품목이 적어도 표는 이만큼
const FOOT = 34;           // 쪽 번호 자리

const INK = { black: '#1b1b1d', blue: '#1746b8', red: '#c4281c' };

/** 표 칸: [제목, 너비 비율, 정렬, 값] */
const COLUMNS = {
  quote: [
    ['번호', 5, 'center', (row) => String(row.index + 1)],
    ['품목', 25, 'left', (row) => row.item.name],
    ['규격', 11, 'center', (row) => row.item.spec],
    ['수량', 9, 'right', (row) => quantity(row.item)],
    ['단가', 12, 'right', (row) => signedPrice(row.item)],
    ['공급가액', 14, 'right', (row) => won(row.amount.supply)],
    ['세액', 11, 'right', (row) => won(row.amount.tax)],
    ['비고', 13, 'left', (row) => row.item.note],
  ],
  statement: [
    ['월일', 7, 'center', (row) => monthDay(row.item.date || row.doc.date)],
    ['품목', 24, 'left', (row) => row.item.name],
    ['규격', 11, 'center', (row) => row.item.spec],
    ['수량', 9, 'right', (row) => quantity(row.item)],
    ['단가', 12, 'right', (row) => signedPrice(row.item)],
    ['공급가액', 14, 'right', (row) => won(row.amount.supply)],
    ['세액', 11, 'right', (row) => won(row.amount.tax)],
    ['비고', 12, 'left', (row) => row.item.note],
  ],
};

const quantity = (item) => (toNumber(item.qty) ? toNumber(item.qty).toLocaleString('ko-KR', { maximumFractionDigits: 3 }) + (item.unit || '') : '');
const signedPrice = (item) => (item.discount ? '-' : '') + Math.abs(toNumber(item.price)).toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const blankOr = (value) => (String(value ?? '').trim() ? won(toNumber(value)) : '');
const monthDay = (ymd) => (ymd ? ymd.slice(5).replace('-', '/') : '');
const longDate = (ymd) => { const [y, m, d] = String(ymd).split('-').map(Number); return y ? `${y}년 ${m}월 ${d}일` : ''; };

class Page {
  constructor(scale, ink) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(W * scale);
    this.canvas.height = Math.round(H * scale);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.scale(scale, scale);
    this.ctx.fillStyle = '#fff';
    this.ctx.fillRect(0, 0, W, H);
    this.ctx.textBaseline = 'middle';
    this.ink = ink;
  }

  font(size, weight = 400) { this.ctx.font = `${weight} ${size}px ${FONT}`; }

  line(x1, y1, x2, y2, width = 0.8) {
    Object.assign(this.ctx, { strokeStyle: this.ink, lineWidth: width });
    this.ctx.beginPath(); this.ctx.moveTo(x1, y1); this.ctx.lineTo(x2, y2); this.ctx.stroke();
  }

  box(x, y, w, h, { width = 0.8, tint = false } = {}) {
    if (tint) { this.ctx.globalAlpha = 0.08; this.ctx.fillStyle = this.ink; this.ctx.fillRect(x, y, w, h); this.ctx.globalAlpha = 1; }
    Object.assign(this.ctx, { strokeStyle: this.ink, lineWidth: width });
    this.ctx.strokeRect(x, y, w, h);
  }

  /** 한 줄 글자. 칸보다 길면 글자를 줄여 맞춤 */
  text(value, x, y, w, { size = 12, weight = 400, align = 'left', color = '#1b1b1d', pad = 6 } = {}) {
    const str = String(value ?? '');
    if (!str) return;
    this.font(size, weight);
    const room = w - pad * 2;
    const wide = this.ctx.measureText(str).width;
    if (wide > room) this.font(Math.max(6, (size * room) / wide), weight);
    this.ctx.fillStyle = color;
    this.ctx.textAlign = align;
    const at = { left: x + pad, center: x + w / 2, right: x + w - pad }[align];
    this.ctx.fillText(str, at, y, room);
  }

  wrap(value, w, size, weight = 400) {
    this.font(size, weight);
    const out = [];
    for (const raw of String(value ?? '').split('\n')) {
      let line = '';
      for (const ch of raw) {
        if (line && this.ctx.measureText(line + ch).width > w) { out.push(line); line = ch.trimStart(); } else line += ch;
      }
      out.push(line);
    }
    return out;
  }

  /** 이름표 칸 + 값 칸 */
  field(label, value, x, y, labelW, w, h = ROW, opts = {}) {
    this.box(x, y, labelW, h, { tint: true });
    this.text(label, x, y + h / 2, labelW, { size: 11, align: 'center', color: this.ink, pad: 2 });
    this.box(x + labelW, y, w - labelW, h);
    this.text(value, x + labelW, y + h / 2, w - labelW, opts);
  }
}

function drawHeader(page, doc, { title, copyLabel, stamp }) {
  page.text(title, M, 70, INNER, { size: 34, weight: 700, align: 'center', color: page.ink });
  if (copyLabel) page.text(copyLabel, M, 98, INNER, { size: 11, align: 'center', color: page.ink });
  page.text(`No. ${doc.no || ''}`, M, 98, 220, { size: 11, pad: 0 });

  // 왼쪽: 받는 분
  const top = 118;
  const leftW = 300;
  const { client, supplier } = doc;
  const to = [client.name, client.person].filter((s) => s?.trim()).join(' ');
  page.text(to, M, top + 18, leftW - 48, { size: 18, weight: 700, pad: 0 });
  page.text(client.person?.trim() ? '귀하' : '귀중', M + leftW - 46, top + 18, 46, { size: 14, align: 'right', pad: 2 });
  page.line(M, top + 34, M + leftW, top + 34, 1.4);
  const facts = [
    [doc.type === 'quote' ? '견적일' : '거래일', longDate(doc.date)],
    doc.type === 'quote' && toNumber(doc.validDays) ? ['유효기간', `${longDate(addDays(doc.date, toNumber(doc.validDays)))}까지`] : null,
    client.bizNo ? ['등록번호', formatBizNo(client.bizNo)] : null,
    client.addr ? ['주소', client.addr] : null,
    client.tel ? ['연락처', client.tel] : null,
  ].filter(Boolean);
  facts.forEach(([label, value], i) => {
    page.text(label, M, top + 52 + i * 19, 60, { size: 11.5, color: page.ink, pad: 0 });
    page.text(value, M + 60, top + 52 + i * 19, leftW - 60, { size: 12, pad: 0 });
  });

  // 오른쪽: 공급자
  const x = M + leftW + 22;
  const w = INNER - leftW - 22;
  const sideW = 26;
  const bx = x + sideW;
  const bw = w - sideW;
  page.box(x, top, sideW, ROW * 5, { tint: true });
  ['공', '급', '자'].forEach((ch, i) => page.text(ch, x, top + ROW * 2.5 + (i - 1) * 26, sideW, { size: 12, align: 'center', color: page.ink, pad: 0 }));
  page.field('등록번호', formatBizNo(supplier.bizNo), bx, top, 58, bw, ROW, { size: 14, weight: 700, align: 'center' });
  const half = bw / 2 + 12;
  page.field('상호', supplier.name, bx, top + ROW, 58, half, ROW, { weight: 600 });
  page.field('대표자', supplier.ceo, bx + half, top + ROW, 44, bw - half);
  page.field('주소', supplier.addr, bx, top + ROW * 2, 58, bw);
  page.field('업태', supplier.bizType, bx, top + ROW * 3, 58, half);
  page.field('종목', supplier.bizItem, bx + half, top + ROW * 3, 44, bw - half);
  page.field('전화', supplier.tel, bx, top + ROW * 4, 58, bw);
  if (stamp) {
    const size = 52;
    page.ctx.globalCompositeOperation = 'multiply'; // 흰 바탕 도장 사진도 글자를 가리지 않게
    page.ctx.drawImage(stamp, bx + bw - size - 4, top + ROW * 1.5 - size / 2, size, size);
    page.ctx.globalCompositeOperation = 'source-over';
  }
  return top + ROW * 5 + 18;
}

function drawTotalBar(page, doc, sum, y) {
  const h = 38;
  page.box(M, y, INNER, h, { width: 1.4 });
  page.box(M, y, 92, h, { tint: true });
  page.text('합계금액', M, y + h / 2, 92, { size: 13, weight: 700, align: 'center', color: page.ink });
  page.text(`일금 ${hangulAmount(sum.total)}원정`, M + 92, y + h / 2, INNER - 92 - 250, { size: 14, weight: 600, pad: 10 });
  const taxNote = doc.vat === 'none' ? VAT_MODES.none : '부가세 포함';
  page.text(`₩${won(sum.total)}  (${taxNote})`, M + INNER - 250, y + h / 2, 250, { size: 15, weight: 700, align: 'right', pad: 10 });
  return y + h + 8;
}

const columnBoxes = (columns) => {
  const unit = INNER / columns.reduce((acc, c) => acc + c[1], 0);
  let x = M;
  return columns.map((c) => { const box = { x, w: c[1] * unit }; x += box.w; return box; });
};

const isWrapped = (label) => label === '품목' || label === '규격' || label === '비고';

function measureRow(page, columns, boxes, row) {
  const cells = columns.map(([label, , , value], i) => (isWrapped(label) ? page.wrap(value(row), boxes[i].w - 10, 12) : [value(row)]));
  return { cells, height: Math.max(ROW, Math.max(...cells.map((c) => c.length)) * 16 + 11) };
}

function drawTableHead(page, columns, boxes, y, vat) {
  columns.forEach(([name], i) => {
    const label = name === '단가' && vat === 'incl' ? '단가(부가세 포함)' : name;
    page.box(boxes[i].x, y, boxes[i].w, ROW, { tint: true });
    page.text(label, boxes[i].x, y + ROW / 2, boxes[i].w, { size: 11.5, weight: 600, align: 'center', color: page.ink, pad: 2 });
  });
  return y + ROW;
}

function drawRow(page, columns, boxes, row, y) {
  columns.forEach(([, , align], i) => {
    const { x, w } = boxes[i];
    page.box(x, y, w, row.height);
    const lines = row.cells?.[i] ?? [];
    lines.forEach((line, k) => page.text(line, x, y + row.height / 2 + (k - (lines.length - 1) / 2) * 16, w, { align, pad: 5 }));
  });
  return y + row.height;
}

/** 표 아래: 합계 줄 + 조건·메모 */
function footerParts(page, doc, sum) {
  const rows = doc.type === 'quote'
    ? [['납기', doc.delivery], ['결제조건', doc.payment], ['입금계좌', doc.supplier.bank]]
    : [['입금계좌', doc.supplier.bank]];
  const facts = rows.filter(([, v]) => v?.trim());
  const memo = doc.memo?.trim() ? page.wrap(doc.memo.trim(), INNER - 90, 12) : [];
  const memoH = memo.length ? memo.length * 17 + 14 : 0;
  const balance = doc.type === 'statement';
  const height = ROW + (balance ? ROW + 8 : 0) + facts.length * ROW + memoH + 12;
  return {
    height,
    draw(y0) {
      let y = y0;
      const cells = [['공급가액', won(sum.supply)], ['세액', won(sum.tax)], ['합계', won(sum.total)]];
      const w = INNER / 3;
      cells.forEach(([label, value], i) => page.current.field(label, value, M + w * i, y, 62, w, ROW, { size: 13, weight: 700, align: 'right' }));
      y += ROW;
      if (balance) {
        y += 8;
        const parts = [['전미수금', blankOr(doc.prevDue)], ['입금액', blankOr(doc.paid)], ['미수잔액', sum.due === null ? '' : won(sum.due)], ['인수자', '(인)']];
        const q = INNER / 4;
        parts.forEach(([label, value], i) => page.current.field(label, value, M + q * i, y, 58, q, ROW, { align: 'right', weight: i === 2 ? 700 : 400 }));
        y += ROW;
      }
      y += 12;
      facts.forEach(([label, value]) => { page.current.field(label, value, M, y, 74, INNER); y += ROW; });
      if (memo.length) {
        page.current.field('비고', '', M, y, 74, INNER, memoH);
        memo.forEach((line, i) => page.current.text(line, M + 74, y + 16 + i * 17, INNER - 74));
      }
    },
  };
}

function renderCopy(doc, { scale, ink, copyLabel, stamp }) {
  const pages = [];
  const newPage = () => { const p = new Page(scale, ink); pages.push(p); return p; };
  const sum = totals(doc);
  const columns = COLUMNS[doc.type];
  const boxes = columnBoxes(columns);
  const title = doc.type === 'quote' ? '견 적 서' : '거 래 명 세 서';

  let page = newPage();
  const probe = page; // 글자 폭 재기용
  const rows = doc.items.filter((it) => !isBlank(it))
    .map((item, index) => measureRow(probe, columns, boxes, { item, index, doc, amount: lineAmount(item, doc.vat) }));
  const holder = { wrap: (...a) => probe.wrap(...a), current: page };
  const foot = footerParts(holder, doc, sum);

  let y = drawHeader(page, doc, { title, copyLabel, stamp });
  y = drawTotalBar(page, doc, sum, y);
  const startTable = (top) => drawTableHead(page, columns, boxes, top, doc.vat);
  y = startTable(y);
  const bottom = H - M - FOOT / 2;
  const nextPage = () => {
    page = newPage();
    page.text(`${title.replace(/ /g, '')}  No. ${doc.no || ''} (이어서)`, M, M + 8, INNER, { size: 11.5, pad: 0, color: ink });
    return M + 26;
  };
  for (const row of rows) {
    if (y + row.height > bottom) y = startTable(nextPage());
    y = drawRow(page, columns, boxes, row, y);
  }
  for (let n = rows.length; n < MIN_ROWS && y + ROW + foot.height <= bottom; n += 1) y = drawRow(page, columns, boxes, { height: ROW }, y);
  if (y + foot.height > bottom) y = nextPage();
  holder.current = page;
  foot.draw(y);

  if (pages.length > 1) pages.forEach((p, i) => p.text(`${i + 1} / ${pages.length}`, M, H - M + 6, INNER, { size: 11, align: 'center' }));
  return pages.map((p) => p.canvas);
}

/** 문서의 모든 쪽. 거래명세서를 2부로 하면 공급받는자용(파랑)·공급자용(빨강) */
export function renderDoc(doc, { scale = 2, stamp = null } = {}) {
  if (doc.type === 'quote') return renderCopy(doc, { scale, stamp, ink: INK.black });
  const receiver = renderCopy(doc, { scale, stamp, ink: INK.blue, copyLabel: doc.twoCopies ? '(공급받는자 보관용)' : '' });
  return doc.twoCopies ? [...receiver, ...renderCopy(doc, { scale, stamp, ink: INK.red, copyLabel: '(공급자 보관용)' })] : receiver;
}

/** 그리기 전에 이 문서에 쓰인 글자의 글꼴을 받아 둠 (못 받으면 기기 글꼴로) */
export async function loadFonts(doc) {
  const text = `${JSON.stringify(doc)}견적서거래명세서공급자등록번호상호대표자주소업태종목전화합계금액일이삼사오육칠팔구십백천만억조원정부가세포함없음번호품목규격수량단가공급가액세액비고월일납기결제조건입금계좌전미수잔액인수자귀하중연락처유효기간까지년보관용받는이어서₩()0123456789`;
  const faces = [400, 600, 700].map((w) => document.fonts.load(`${w} 14px "IBM Plex Sans KR"`, text));
  await Promise.race([Promise.allSettled(faces), new Promise((done) => setTimeout(done, 4000))]);
}
