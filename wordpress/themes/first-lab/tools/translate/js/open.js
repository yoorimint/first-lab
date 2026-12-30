// 파일 → 옮길 토막이 든 문서. 종류마다 고를 수 있는 저장 방법도 여기서 정함
import { openSheets, openSlides, openWord } from './office.js';
import { openPaper } from './paper.js';
import { decode } from '../../pdf/js/decode.js';
import { read, write } from '../../subs/js/formats.js';
import { openSubtitles, openText } from './plain.js';

const text = (blob) => (typeof blob === 'string' ? new Blob(['\ufeff', blob], { type: 'text/plain' }) : blob);
const SAME = (label) => ({ id: 'same', label });
const BOTH = (label) => ({ id: 'both', label, both: true, tag: '한국어+원문' });
/** SMI·ASS 자막은 SRT 로 바꿔서 옮김. 한국어도 같이 들어 있으면 (맨 앞) 다른 말을 */
const openOther = (raw) => openSubtitles(write('srt', read(raw).tracks.at(-1).cues));
const TABLE = { id: 'table', tag: '원문과_번역', label: '원문과 번역을 두 칸으로 (엑셀)' };

/** ways: 저장 방법. 첫 번째가 기본 */
const KINDS = [
  { match: /\.pdf$/i, kind: 'pdf', open: openPaper, ways: [SAME('원래 모양 그대로 PDF'), { id: 'word', label: '원문 아래 번역을 단 워드', as: 'word', ext: 'docx', tag: '한국어+원문' }, TABLE] },
  { match: /\.(docx|docm|dotx)$/i, kind: 'docx', open: openWord, zip: true, ways: [SAME('원래 모양 그대로 워드'), BOTH('원문 아래 번역을 단 워드'), TABLE] },
  { match: /\.(pptx|ppsx|potx|pptm)$/i, kind: 'pptx', open: openSlides, zip: true, ways: [SAME('원래 모양 그대로 파워포인트'), TABLE] },
  { match: /\.(xlsx|xlsm|xltx)$/i, kind: 'xlsx', open: openSheets, zip: true, ways: [SAME('원래 모양 그대로 엑셀'), TABLE] },
  { match: /\.(srt|vtt)$/i, kind: 'srt', open: openSubtitles, ways: [SAME('한글 자막'), BOTH('한글과 원문을 같이 띄우는 자막'), TABLE] },
  { match: /\.(smi|ass|ssa)$/i, kind: 'srt', open: openOther, ways: [{ ...SAME('한글 자막 (SRT)'), ext: 'srt' }, { ...BOTH('한글과 원문을 같이 띄우는 자막 (SRT)'), ext: 'srt' }, TABLE] },
  { match: /\.(txt|md|text|log)$/i, kind: 'txt', open: openText, ways: [SAME('번역한 글 (TXT)'), BOTH('원문 아래 번역을 단 글 (TXT)'), TABLE] },
];
const OLD = /\.(doc|ppt|xls|hwp|hwpx|pages|key|numbers|odt|odp|ods|rtf|epub|csv|tsv)$/i;
const SAVE_AS = { doc: '워드에서 .docx', ppt: '파워포인트에서 .pptx', xls: '엑셀에서 .xlsx', csv: '엑셀에서 .xlsx', rtf: '워드에서 .docx', hwp: '한글에서 PDF', hwpx: '한글에서 PDF' };
export const ACCEPT = { pdf: '.pdf,application/pdf', office: '.docx,.docm,.dotx,.pptx,.ppsx,.potx,.pptm,.xlsx,.xlsm,.xltx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', subtitle: '.srt,.vtt,.smi,.ass,.ssa,.txt,.md' };

/** → { units, save(put, way), ways, kind, … } */
export async function openFile(file, more) {
  const old = file.name.match(OLD)?.[1].toLowerCase();
  if (old) throw new Error(`.${old} 파일은 바로 못 열어요. ${SAVE_AS[old] ?? '원래 프로그램에서 PDF'} 형식으로 저장한 뒤 넣어 주세요`);
  if (/^(image|audio|video)\//.test(file.type)) throw new Error(/^image/.test(file.type) ? '사진은 바로 못 옮겨요. PDF 도구에서 사진을 PDF로 만들어 넣으면 옮겨요. 사진 속 글자는 영어만 읽어요' : '소리와 영상은 못 열어요. 자막 파일(SRT)이나 문서를 넣어 주세요');
  const type = KINDS.find((k) => k.match.test(file.name)) ?? (file.type === 'application/pdf' ? KINDS[0] : null);
  if (!type) throw new Error('PDF, 워드(docx), 파워포인트(pptx), 엑셀(xlsx), 자막(srt·vtt·smi), 글(txt) 파일을 넣어 주세요');
  if (!file.size) throw new Error('속이 빈 파일이에요. 다른 파일을 골라 주세요');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let doc;
  if (type.kind === 'srt' || type.kind === 'txt') {
    const raw = decode(bytes);
    if (raw === null) throw new Error('글이 든 파일이 아니에요. 다른 파일을 골라 주세요');
    doc = type.kind === 'txt' && /^\s*(?:\d+\s*\n)?\s*[\d:.,]+\s*-->/m.test(raw.slice(0, 2000)) ? openSubtitles(raw) : type.open(raw);
  } else {
    if (type.zip && bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('암호가 걸린 파일이거나 옛 형식이에요. 원래 프로그램에서 암호를 풀고 새 이름으로 저장한 뒤 넣어 주세요');
    if (type.zip && !(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new Error('파일이 깨졌거나 이름만 바뀐 파일이에요. 원래 프로그램에서 다시 저장한 뒤 넣어 주세요');
    try { doc = await type.open(bytes, { name: file.name, ...more }); } catch (e) {
      throw /[가-힣]/.test(e.message) ? e : Object.assign(new Error('파일 속을 읽지 못했어요. 원래 프로그램에서 다시 저장한 뒤 넣어 주세요'), { cause: e });
    }
  }
  return dress(doc, type, file.name);
}
export const openPaste = (raw) => dress(openText(raw), KINDS.at(-1), '붙여 넣은 글.txt');

function dress(doc, type, name) {
  if (!doc.units.length) throw new Error('옮길 글을 찾지 못했어요. 글이 그림으로만 들어 있는 파일일 수 있어요');
  const { save } = doc;
  return Object.assign(doc, {
    kind: type.kind, ways: type.ways, name,
    save: async (put, way, progress) => text(await save(put, { ...way, progress })),
    extension: (way) => way.ext ?? name.match(/\.(\w+)$/)?.[1].toLowerCase() ?? type.kind,
  });
}
