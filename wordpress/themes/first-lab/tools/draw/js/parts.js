// '그림 넣기'의 작은 그림들과 첫 화면의 약도. 자리는 plan.js 와 같은 꼴 { boxes, links }
const ROAD = '#dee2e6';
const road = (x, y, w, h, text = '') => ({ shape: 'rectangle', x, y, w, h, fill: ROAD, line: '#ced4da', sharp: true, thick: 1, text });
const place = (x, y, text, fill = '#ffffff', w = 130, h = 80) => ({ shape: 'rectangle', x, y, w, h, fill, text });
const round = (x, y, text, fill, line, w = 100, h = 64) => ({ shape: 'ellipse', x, y, w, h, fill, line, text });
const one = (...boxes) => ({ boxes: boxes.map((b, i) => ({ id: `p${i}`, ...b })), links: [] });

export const PIECES = {
  '가로 길': one(road(0, 0, 420, 46)),
  '세로 길': one(road(0, 0, 46, 320)),
  '횡단보도': one(...[0, 1, 2, 3, 4].map((i) => ({ shape: 'rectangle', x: 0, y: i * 16, w: 46, h: 8, fill: '#ffffff', line: '#868e96', sharp: true, thick: 1, group: 'g' }))),
  '건물': one(place(0, 0, '건물')),
  '지하철역': one(round(0, 0, '○○역', '#d0ebff', '#1971c2', 120, 70)),
  '버스정류장': one(place(0, 0, '버스정류장', '#d3f9d8', 130, 48)),
  '주차장': one(place(0, 0, '주차장', '#e5dbff', 120, 60)),
  '여기 표시': one(round(0, 0, '★ 여기', '#ffc9c9', '#e03131', 120, 70)),
  '메모지': one({ shape: 'rectangle', x: 0, y: 0, w: 170, h: 130, fill: '#fff3bf', line: '#f08c00', sharp: true, thick: 1, text: '메모' }),
  '사람': one({ shape: 'ellipse', x: 22, y: 0, w: 36, h: 36, fill: '#ffffff', group: 'g' }, { shape: 'rectangle', x: 10, y: 42, w: 60, h: 56, fill: '#a5d8ff', group: 'g' }),
  '표': one(...[0, 1, 2, 3].flatMap((r) => [0, 1, 2].map((c) => ({ shape: 'rectangle', x: c * 130, y: r * 46, w: 130, h: 46, sharp: true, thick: 1, fill: r ? '#ffffff' : '#e9ecef', text: r ? '' : `제목 ${c + 1}` })))),
};

/** 약도 밑그림: 큰길 하나와 골목, 역에서 가게까지. 휴대폰에서도 글씨가 읽히게 좁고 큼직하게 */
export const MAP = {
  boxes: [
    { id: 'r1', ...road(0, 330, 560, 60) }, { id: 'r2', ...road(310, 70, 50, 260) }, { id: 'r3', ...road(150, 390, 50, 150) },
    { id: 's', ...round(-60, 410, '○○역\n○번 출구', '#d0ebff', '#1971c2', 190, 110), size: 24 },
    { id: 'b1', ...place(110, 200, '은행', '#ffffff', 150, 90), size: 24 }, { id: 'b2', ...place(410, 420, '편의점', '#ffffff', 150, 90), size: 24 }, { id: 'b3', ...place(230, 420, '약국', '#ffffff', 140, 90), size: 24 },
    { id: 'p', ...place(420, 230, '주차장', '#e5dbff', 130, 60), size: 24 }, { id: 'h', ...round(400, 70, '★ 우리 가게', '#ffc9c9', '#e03131', 220, 110), size: 26 },
    { id: 'rt', shape: 'text', x: 480, y: 345, text: '큰길', size: 24 }, { id: 't', shape: 'text', x: -40, y: -10, text: '오시는 길', size: 34 },
  ],
  links: [{ points: [[136, 465], [175, 465], [175, 360], [335, 360], [335, 125], [396, 125]], arrow: true, color: '#e03131', thick: 4 }],
};
