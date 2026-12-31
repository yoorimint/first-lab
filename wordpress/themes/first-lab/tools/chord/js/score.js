// 곡 → 화면에 놓을 그림들. 악보 그림은 코드 자리만 바꿔 쓰고, 가사 글은 새로 앉힘
import { FAMILY } from '../../chat/js/paper.js';
import { lift, looksBold, putBack, writeAll } from './paint.js';
import { isMoved, nowOf } from './song.js';
import { placeWords } from './words.js';

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.round(width), height: Math.round(height) });
const ruler = canvasOf(1, 1).getContext('2d');
const fontOf = (size, isBold) => `${isBold ? 700 : 400} ${size}px ${FAMILY}`;
const measure = (text, size, isBold) => { ruler.font = fontOf(size, isBold); return ruler.measureText(text).width; };

export const PAPERS = { page: { width: 1240, height: 1754, margin: 96, sizes: [52, 46, 41, 36, 33, 30, 27, 24], plain: 36 }, phone: { width: 780, height: 2200, margin: 34, sizes: [38], plain: 38 } };
// sizes 의 plain 보다 큰 글씨는 줄이 안 넘어갈 때만 (짧은 곡을 종이에 꽉 차게)

/** → { pages: [{ canvas, spots: [{ chord, x, y, w, h }] }], repaint(), refresh(): 코드 목록이 바뀐 뒤, showWas(): 원래 그림으로 } */
export async function openScore(song, paper = 'page') {
  return song.kind === 'sheet' ? sheetScore(song) : wordScore(song, PAPERS[paper]);
}

async function sheetScore(song) {
  const pages = [];
  for (const { blob } of song.pages) {
    const picture = await createImageBitmap(blob);
    const canvas = canvasOf(picture.width, picture.height);
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(picture, 0, 0);
    picture.close();
    pages.push({ canvas, lifts: new Map(), isBold: false, spots: [] });
  }
  const mineOn = (p) => song.chords.filter((c) => c.page === p);
  const placeOf = (c) => `${c.id}:${Math.round(c.x)}`;
  /** 코드가 늘거나 줄면: 원래 그림으로 돌려놓고 다시 뜸. 이름만 바뀌었으면 목록만 맞춤 */
  function refresh() { pages.forEach((page, p) => { if (mineOn(p).map(placeOf).join() === page.places) spot(page, p); else relift(page, p); }); }
  const spot = (page, p) => { page.spots = mineOn(p).map((chord) => ({ chord, x: chord.x, y: chord.y, w: chord.w, h: chord.h })); };
  function relift(page, p) {
    for (const one of page.lifts.values()) putBack(page.canvas, one);
    const mine = mineOn(p);
    page.lifts = new Map(mine.map((c) => [c.id, lift(page.canvas, c, mine)]));
    page.isBold = looksBold([...page.lifts.values()]);
    page.places = mine.map(placeOf).join();
    spot(page, p);
  }
  function repaint() {
    const isPlain = !isMoved(song) && song.look.size === 1 && song.look.color === 'ink';
    pages.forEach((page, p) => {
      const mine = mineOn(p).map((chord) => ({ chord, lifted: page.lifts.get(chord.id), text: nowOf(song, chord) }));
      for (const { lifted } of mine) putBack(page.canvas, lifted);
      writeAll(page.canvas, isPlain ? mine.filter(({ chord }) => chord.isBlank || chord.isFixed) : mine, song.look, page.isBold);
    });
  }
  pages.forEach(relift);
  repaint();
  return { pages, repaint, refresh, showWas() { for (const page of pages) for (const one of page.lifts.values()) putBack(page.canvas, one); } };
}

function wordScore(song, { width, height, margin, sizes, plain }) {
  const pages = [];
  function repaint() {
    const nameAt = (i) => (song.chords[i] ? nowOf(song, song.chords[i]) : '');
    let placed;
    for (const size of sizes) { placed = placeWords(song, nameAt, measure, { width, height, margin, size: size * (song.look.size > 1 ? 1.12 : 1) }); if (placed.length === 1 && (size <= plain || !placed[0].isWrapped)) break; } // 한 장에 들어가는 가장 큰 글씨
    pages.length = 0;
    for (const { items } of placed) {
      const isLast = pages.length === placed.length - 1;
      const canvas = canvasOf(width, sizes.length > 1 ? height : isLast ? Math.max(...items.map((i) => i.y), 200) + margin : height);
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      const spots = [];
      for (const { x, y, text, kind, size, i } of items) {
        pen.font = fontOf(size, kind !== 'words');
        pen.fillStyle = kind === 'chord' ? (song.look.color === 'ink' ? '#1746b8' : song.look.color) : kind === 'label' ? '#5b606b' : '#17191e';
        pen.fillText(text, x, y);
        if (kind === 'chord') spots.push({ chord: song.chords[i], x, y: y - size, w: pen.measureText(text).width, h: size * 1.1 });
      }
      pages.push({ canvas, spots });
    }
  }
  repaint();
  return { pages, repaint, refresh() {}, showWas() {} };
}
