// 할 수 있는 일 목록. 한 줄 = 단추 하나. 새 기능은 여기에 더하면 화면에 저절로 나온다.
//   name·hint  단추 글과 창의 설명        fields  창에서 물어볼 것 (없으면 바로 실행)
//   edit(값, ctx)    작업대를 바꿈        save(값, ctx)  파일을 만들어 [{name, blob}] 로 돌려줌
//   picks: true      쪽을 골라 두면 그 쪽만 하는 일
//   단추 글은 하는 일만 적는다 ('저장'은 마지막 창에서 한 번만 나와야 헷갈리지 않음)
import { compress, compressTo } from './compress.js';
import { addNumbers, addWatermark, cleanInfo, contentBox, cropMargins, fitA4, flattenForm, halve, manyUp, toPictures } from './effects.js';
import { innerImages, readable, readScan, toExcel, toImages, toSlides, toText, toWord } from './extract.js';
import { qpdf } from './libs.js';
import { zip } from './office.js';
import { everyN, fileSize, groupName, interleave, parseGroups } from './ranges.js';
import { change, insertSource, now, picked, pickedIndexes, sources } from './state.js';
import { blankSource, openPdf, renderPage } from './view.js';

const PDF = 'application/pdf';
const pdfFile = (name, bytes) => ({ name: `${name}.pdf`, blob: new Blob([bytes], { type: PDF }) });

/** 여러 파일이면 zip 하나로. 낱개(pieces)도 같이 돌려줘서 휴대폰에서는 사진첩·카톡으로 바로 보냄 */
async function pack(name, files) {
  if (files.length === 1) return [{ name: `${name}_${files[0].name}`, blob: files[0].blob }];
  const entries = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer());
  return [{ name: `${name}.zip`, blob: new Blob([await zip(entries)], { type: 'application/zip' }), note: `파일 ${files.length}개를 한 묶음(zip)으로 담았어요`, pieces: files }];
}

const radio = (name, label, options, start = options[0][0]) => ({ type: 'radio', name, label, options, start });
const check = (name, label, start = false) => ({ type: 'check', name, label, start });
const number = (name, label, start, min, max) => ({ type: 'number', name, label, start, min, max });

/** 화면에 있는 그대로 PDF 를 만들고, fn 으로 바꾼 것으로 작업대를 바꿈 */
const whole = (fn) => async (v, ctx) => ctx.replace(await fn(await ctx.pdf(), v, ctx.scope()));

const EDITOR = (tool) => ({ open: tool });

/** 글자가 든 원본. 사진·스캔 쪽은 글자 인식까지 알아서 해 둠 */
async function withText(ctx) {
  const source = await ctx.source();
  const read = await readable(source, ctx.progress);
  return read ? { ...await openPdf(read, ctx.name), read: true } : source;
}
const checkRead = (source) => (source.read ? '사진에서 읽은 글자라 틀린 곳이 있을 수 있어요. 금액과 날짜는 원본과 맞춰 보세요' : undefined);

export const GROUPS = [
  ['쪽 정리', {
    merge: { name: '합치기', hint: '넣은 파일을 보이는 순서대로 한 PDF로 만들어요.', button: '합치기', save: (_, ctx) => ctx.savePdf() },
    split: {
      name: '나누기', button: '나누기',
      fields: [
        radio('how', '어떻게 나눌까요?', [['each', '한 쪽씩 전부'], ['every', '몇 쪽씩 묶어서'], ['range', '쪽 번호를 직접 적기'], ['only', '필요한 쪽만 뽑아 한 파일로'], ['file', '넣은 파일별로']]),
        { ...number('n', '몇 쪽씩', 2, 1, 999), when: (v) => v.how === 'every' },
        { type: 'text', name: 'ranges', label: '쪽 번호 (쉼표마다 파일 하나)', start: '', placeholder: '예: 1-3, 4-7, 8', when: (v) => v.how === 'range' },
        { type: 'text', name: 'only', label: '뽑을 쪽', start: '', placeholder: '예: 1, 3-5', when: (v) => v.how === 'only' },
      ],
      async save({ how, n, ranges, only }, ctx) {
        if (how === 'only') return TASKS.extract.save({ ranges: only }, ctx);
        const total = now.pages.length;
        const groups = { each: () => everyN(total, 1), every: () => everyN(total, n), range: () => parseGroups(ranges, total), file: () => now.files.map((f) => now.pages.flatMap((p, i) => (p.file === f.id ? [i] : []))) }[how]();
        const files = [];
        for (const [i, g] of groups.entries()) {
          const label = how === 'file' ? ctx.nameOf(now.files[i].name) : groupName(g);
          files.push(pdfFile(`${String(i + 1).padStart(String(groups.length).length, '0')}_${label}`, await ctx.pdf(g.map((x) => now.pages[x]))));
          ctx.progress((i + 1) / groups.length);
        }
        return pack(`${ctx.name}_나눔`, files);
      },
    },
    extract: {
      name: '필요한 쪽만 뽑기', button: '뽑기', hint: '적은 쪽만 모아 PDF 하나로 만들어요.',
      fields: [{ type: 'text', name: 'ranges', label: '뽑을 쪽', start: () => pickedIndexes().map((i) => i + 1).join(', '), placeholder: '예: 1, 3-5' }],
      save: async ({ ranges }, ctx) => [pdfFile(`${ctx.name}_고른쪽`, await ctx.pdf(parseGroups(ranges, now.pages.length).flat().map((i) => now.pages[i])))],
    },
    pick: {
      name: '여러 쪽 고르기', button: '고르기',
      fields: [
        radio('how', '어떤 쪽을 고를까요?', [['all', '전부'], ['odd', '홀수 쪽'], ['even', '짝수 쪽'], ['blank', '빈 쪽 찾기'], ['range', '쪽 번호로']]),
        { type: 'text', name: 'ranges', label: '쪽 번호', start: '', placeholder: '예: 1-3, 7', when: (v) => v.how === 'range' },
      ],
      async edit({ how, ranges }, ctx) {
        const { pages } = now;
        let hit;
        if (how === 'blank') {
          hit = [];
          for (const [i, p] of pages.entries()) {
            const box = contentBox(await renderPage(sources.get(p.src), p, { width: 240, marks: p.marks }));
            if (!box || box.ink < 0.0004) hit.push(i);
            ctx.progress((i + 1) / pages.length);
          }
        } else hit = { all: () => pages.map((_, i) => i), odd: () => pages.map((_, i) => i).filter((i) => i % 2 === 0), even: () => pages.map((_, i) => i).filter((i) => i % 2), range: () => parseGroups(ranges, pages.length).flat() }[how]();
        picked.clear();
        hit.forEach((i) => picked.add(pages[i].id));
        ctx.refresh();
        return hit.length ? `${hit.length}쪽을 골랐어요. 아래 단추로 한꺼번에 바꾸세요` : '해당하는 쪽이 없어요';
      },
    },
    reverse: { name: '거꾸로 순서', edit: () => { change({ pages: [...now.pages].reverse() }); return '순서를 거꾸로 바꿨어요'; } },
    interleave: {
      name: '앞뒤 번갈아 끼우기', button: '번갈아 끼우기', hint: '앞면만, 뒷면만 따로 스캔한 두 파일을 1앞·1뒤·2앞·2뒤 순서로 맞춰요.',
      fields: [check('reverse', '뒷면 파일이 마지막 쪽부터 스캔돼 있어요', true)],
      edit({ reverse }) {
        if (now.files.length !== 2) throw new Error('앞면 파일과 뒷면 파일, 딱 두 개를 넣어 주세요');
        const [a, b] = now.files.map((f) => now.pages.filter((p) => p.file === f.id));
        change({ pages: interleave(a, b, reverse) });
        return '앞뒤를 번갈아 끼웠어요';
      },
    },
    blank: {
      name: '빈 쪽 넣기', button: '넣기',
      fields: [number('after', '몇 쪽 뒤에 넣을까요? (0은 맨 앞)', () => (pickedIndexes().at(-1) ?? now.pages.length - 1) + 1, 0, () => now.pages.length)],
      async edit({ after }) {
        const near = now.pages[Math.max(0, after - 1)];
        const v = (await sources.get(near.src).view.getPage(near.index + 1)).getViewport({ scale: 1 });
        insertSource(await blankSource(v.width, v.height), after);
        return '빈 쪽을 넣었어요';
      },
    },
    halve: { name: '한 쪽을 둘로 자르기', button: '자르기', picks: true, hint: '책을 펼쳐 스캔한 쪽을 왼쪽·오른쪽 두 쪽으로 나눠요.', fields: [radio('way', '자르는 방향', [['side', '왼쪽 · 오른쪽'], ['stack', '위 · 아래']])], edit: whole(halve) },
  }],
  ['종이에 맞추기', {
    nup: { name: '모아찍기', button: '모아찍기', hint: '여러 쪽을 종이 한 장에 줄여 넣어요. 인쇄할 때 종이를 아껴요.', fields: [radio('count', '한 장에', [['2', '2쪽'], ['4', '4쪽'], ['6', '6쪽'], ['9', '9쪽']]), check('border', '쪽마다 테두리 넣기', true)], edit: whole((b, v) => manyUp(b, { ...v, count: +v.count })) },
    a4: { name: 'A4에 맞추기', button: '맞추기', picks: true, hint: '크기가 제각각인 쪽과 사진을 모두 A4로 맞춰요.', fields: [radio('margin', '여백', [['0', '없음'], ['28', '1cm'], ['57', '2cm']], '28')], edit: whole((b, v, s) => fitA4(b, { margin: +v.margin }, s)) },
    crop: { name: '여백 잘라내기', button: '잘라내기', picks: true, hint: '글이 있는 곳만 남기고 흰 여백을 줄여요. 휴대폰에서 글씨가 커 보여요.', fields: [radio('keep', '남길 여백', [['14', '조금'], ['28', '1cm'], ['4', '거의 없이']])], edit: whole((b, v, s) => cropMargins(b, { keep: +v.keep }, s)) },
  }],
  ['쓰고 꾸미기', {
    text: { name: '글자 넣기', ...EDITOR('text') },
    fix: { name: '글자 고치기', ...EDITOR('fix') },
    sign: { name: '서명 넣기', ...EDITOR('sign') },
    image: { name: '도장·사진 넣기', ...EDITOR('image') },
    highlight: { name: '형광펜', ...EDITOR('highlight') },
    ink: { name: '그리기', ...EDITOR('ink') },
    number: {
      name: '쪽번호 넣기', button: '넣기', picks: true,
      fields: [
        radio('style', '모양', [['plain', '1'], ['dash', '- 1 -'], ['total', '1 / 10']]),
        { type: 'select', name: 'place', label: '자리', start: 'bottom-center', options: [['bottom-center', '아래 가운데'], ['bottom-right', '아래 오른쪽'], ['bottom-left', '아래 왼쪽'], ['top-center', '위 가운데'], ['top-right', '위 오른쪽'], ['top-left', '위 왼쪽']] },
        number('start', '시작 번호', 1, 0, 9999), number('size', '글자 크기', 11, 6, 40), check('skipFirst', '첫 쪽(표지)에는 넣지 않기'),
      ],
      edit: whole(addNumbers),
    },
    watermark: {
      name: '워터마크', button: '넣기', picks: true, hint: '"사본", "대외비" 같은 글자를 쪽 위에 흐리게 깔아요.',
      fields: [
        { type: 'text', name: 'text', label: '넣을 글자', start: '사본', need: '넣을 글자를 적어 주세요' },
        radio('layout', '모양', [['slope', '비스듬히 크게'], ['straight', '반듯하게'], ['tile', '여러 번 반복']]),
        radio('color', '색', [['#777777', '회색'], ['#c4281c', '빨강'], ['#1746b8', '파랑']]),
        radio('opacity', '진하기', [['0.12', '흐리게'], ['0.22', '보통'], ['0.4', '진하게']], '0.22'),
      ],
      edit: whole((b, v, s) => addWatermark(b, { ...v, opacity: +v.opacity }, s)),
    },
  }],
  ['다른 파일로 바꾸기', {
    images: {
      name: 'PDF를 사진으로', button: '사진으로 바꾸기',
      fields: [
        radio('format', '사진 종류', [['jpg', 'JPG (작은 용량)'], ['png', 'PNG (글자가 또렷)']]),
        radio('dpi', '크기', [['110', '작게'], ['160', '보통'], ['300', '크게 (인쇄용)']], '160'),
        { ...check('long', '모든 쪽을 세로로 길게 이어 한 장으로'), when: () => now.pages.length > 1 },
      ],
      save: async (v, ctx) => pack(`${ctx.name}_사진`, await toImages(await ctx.source(), { ...v, dpi: +v.dpi }, ctx.progress)),
    },
    frompic: { name: '사진을 PDF로', hint: 'JPG·PNG 사진을 넣으면 한 장이 한 쪽이 돼요.', button: 'PDF로 바꾸기', fields: [radio('margin', '종이', [['keep', '사진 비율 그대로'], ['0', 'A4에 꽉 차게'], ['28', 'A4, 여백 1cm']])], save: async ({ margin }, ctx) => [pdfFile(ctx.name, margin === 'keep' ? await ctx.pdf() : await fitA4(await ctx.pdf(), { margin: +margin }, {}))] },
    word: { name: 'PDF를 워드로', button: '워드로 바꾸기', hint: '글자와 줄, 칸이 나뉜 표를 옮겨요. 사진과 디자인은 옮기지 않아요.', fields: [], async save(_, ctx) { const source = await withText(ctx); return [{ name: `${ctx.name}.docx`, blob: await toWord(source, ctx.progress), note: checkRead(source) }]; } },
    excel: { name: 'PDF를 엑셀로', button: '엑셀로 바꾸기', hint: '줄과 칸을 찾아 옮기고, 금액은 계산되는 숫자로 넣어요. 칸이 복잡하게 합쳐진 표는 손볼 곳이 있을 수 있어요.', fields: [{ ...radio('one', '시트', [['', '쪽마다 시트 하나'], ['1', '한 시트에 모두']]), when: () => now.pages.length > 1 }], async save(v, ctx) { const source = await withText(ctx); return [{ name: `${ctx.name}.xlsx`, blob: await toExcel(source, v, ctx.progress), note: checkRead(source) }]; } },
    ppt: { name: 'PDF를 파워포인트로', button: '파워포인트로 바꾸기', hint: '한 쪽이 슬라이드 한 장이 돼요. 모양은 똑같지만 그림이라 글자는 고칠 수 없어요.', fields: [], save: async (_, ctx) => [{ name: `${ctx.name}.pptx`, blob: await toSlides(await ctx.source(), ctx.progress) }] },
    txt: {
      name: '글자 복사하기', button: '글자 복사하기',
      async save(_, ctx) {
        const source = await withText(ctx);
        const text = await toText(source, ctx.progress);
        return [{ name: `${ctx.name}.txt`, blob: new Blob(['\ufeff', text], { type: 'text/plain' }), text, note: checkRead(source) ?? '아래 글자를 복사해서 붙여 넣으세요' }];
      },
    },
    photos: { name: '안에 든 사진 꺼내기', button: '사진 꺼내기', fields: [], hint: 'PDF에 들어 있는 사진만 원래 크기로 꺼내요.', save: async (_, ctx) => pack(`${ctx.name}_사진`, await innerImages(await ctx.source(), ctx.progress)) },
  }],
  ['용량·스캔', {
    compress: {
      name: '용량 줄이기', button: '용량 줄이기',
      fields: [radio('level', '얼마나 줄일까요?', [['light', '조금: 화질을 거의 그대로'], ['normal', '보통: 메일·제출용'], ['strong', '많이: 사진이 조금 흐려져요'], ['max', '최대: 쪽을 통째로 그림으로 (글자 복사 안 됨)'], ['fit', '정해진 용량에 맞추기']], 'normal'), { ...number('mb', '몇 MB 이하로 (예: 1, 0.5)', 1, 0.1, 500), when: (v) => v.level === 'fit' }],
      async save(v, ctx) {
        const source = await ctx.source();
        const limit = v.level === 'fit' ? v.mb * 1024 * 1024 : Infinity;
        if (!(limit > 0)) throw new Error('몇 MB 이하로 할지 적어 주세요');
        const out = v.level === 'fit' ? await compressTo(source.bytes, limit, ctx.progress) : await compress(source.bytes, v, { progress: ctx.progress, view: source.view });
        if (out.length > limit) return [{ ...pdfFile(`${ctx.name}_줄임`, out), note: `${fileSize(out.length)}까지만 줄었어요. 필요 없는 쪽을 빼거나 둘로 나눠 보세요` }];
        const before = ctx.originalSize() || source.bytes.length;
        const less = Math.round((1 - out.length / before) * 100);
        return [{ ...pdfFile(`${ctx.name}_줄임`, out), note: less > 0 ? `${fileSize(before)} → ${fileSize(out.length)} (${less}% 줄었어요)` : `이미 작은 파일이라 더 줄지 않았어요${v.level === 'max' ? '' : '. "최대"로 해 보세요'}` }];
      },
    },
    ocr: {
      name: '글자 인식 (OCR)', button: '글자 읽기', picks: true, hint: '스캔이나 사진 속 한글·영어를 읽어, 검색하고 복사할 수 있는 PDF로 바꿔요. 처음 한 번 약 8MB를 받아요.', fields: [],
      async edit(_, ctx) {
        const source = await ctx.source();
        const { bytes, text } = await readScan(source.bytes, source.view, ctx.scope());
        if (!text) throw new Error('읽을 수 있는 글자를 찾지 못했어요');
        await ctx.replace(bytes);
        return '글자를 읽었어요. 이제 검색하고 복사할 수 있어요';
      },
    },
    scan: { name: '스캔 선명하게', button: '바꾸기', picks: true, hint: '휴대폰으로 찍은 서류의 그림자를 지우고 종이를 희게 해요. 쪽이 그림으로 바뀌어요.', fields: [radio('mode', '모양', [['scan', '색은 살리고 종이만 희게'], ['bw', '검정·흰색만 (복사기처럼, 용량 작음)']])], edit: whole((b, v, s) => toPictures(b, { ...v, dpi: 200, quality: 0.82 }, s)) },
    gray: { name: '회색으로 바꾸기', button: '바꾸기', picks: true, hint: '컬러 잉크를 아낄 때 써요. 쪽이 그림으로 바뀌어요.', fields: [], edit: whole((b, _, s) => toPictures(b, { mode: 'gray', dpi: 200, quality: 0.85 }, s)) },
  }],
  ['암호·개인정보', {
    lock: {
      name: '암호 걸기', button: '암호 걸기', hint: '열 때 암호를 묻는 PDF로 저장해요. 잊으면 아무도 풀 수 없으니 꼭 적어 두세요.',
      fields: [{ type: 'password', name: 'pw', label: '암호', start: '', need: '암호를 적어 주세요' }, { type: 'password', name: 'again', label: '암호 한 번 더', start: '' }],
      async save({ pw, again }, ctx) {
        if (pw !== again) throw new Error('두 암호가 달라요');
        return [{ ...pdfFile(`${ctx.name}_암호`, await qpdf(await ctx.pdf(), ['--encrypt', pw, pw, '256', '--', 'IN', 'OUT'])), closed: true }];
      },
    },
    unlock: { name: '암호 풀기', button: '암호 풀기', async save(_, ctx) { if (!now.files.some((f) => sources.get(f.id)?.locked)) throw new Error('암호가 걸려 있지 않은 파일이에요'); return ctx.savePdf('_암호풀림'); } }, // 암호는 파일을 열 때 이미 물었으니 더 묻지 않음
    redact: { name: '개인정보 가리기', ...EDITOR('redact') },
    clean: { name: '문서 정보 지우기', button: '지우기', hint: '파일에 숨어 있는 만든 사람·제목·날짜와 딸린 파일을 지워요. 쪽에 보이는 내용은 그대로예요.', fields: [], async edit(_, ctx) { await ctx.replace(await cleanInfo(await ctx.pdf())); return '문서 정보를 지웠어요'; } },
    flatten: { name: '양식 굳히기', button: '굳히기', hint: '칸에 적은 내용과 메모를 쪽에 붙여, 받는 사람이 고칠 수 없게 해요.', fields: [], edit: whole(flattenForm) },
  }],
  ['비교', {
    compare: { name: '두 파일 비교', open: 'compare' },
  }],
];

export const TASKS = Object.assign({}, ...GROUPS.map(([, tasks]) => tasks));

/** 첫 화면에 크게 보이는 일: [기능, 한 줄 설명, (다르게 부를 이름)]. 휴대폰 한 화면에 다 보이게 8개까지만 */
export const QUICK = [
  ['merge', '여러 파일을 하나로', 'PDF 합치기'],
  ['split', '필요한 쪽만 뽑기도', 'PDF 나누기'],
  ['compress', '메일·접수용으로 작게'],
  ['text', '빈칸 채우고 서명하기', '글자·서명 넣기'],
  ['images', 'JPG 사진으로 저장'],
  ['frompic', '사진 여러 장을 한 파일로'],
  ['excel', '표를 엑셀에서 고치기'],
  ['txt', '사진 속 글자도 읽기'],
];
