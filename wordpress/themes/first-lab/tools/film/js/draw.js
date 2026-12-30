// 한 순간의 화면 그리기. 미리보기와 저장이 같이 씀 (그래서 본 대로 저장됨)
import { drawCaption } from '../../dictation/js/burn.js';
import { facing, placeIn, zoomOf } from './plan.js';

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
const [tiny, small] = [canvasOf(24, 24), canvasOf(96, 96)]; // 흐린 배경: 아주 작게 그렸다 키움 (사파리는 blur 필터가 없음)

function turned(ctx, picture, turn, { x, y, width, height }) {
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  const [w, h] = turn % 180 ? [height, width] : [width, height];
  ctx.drawImage(picture, -w / 2, -h / 2, w, h);
  ctx.restore();
}
function blurred(ctx, picture, own, turn, box) {
  const shape = { width: 24, height: 24 };
  const cover = placeIn(own, box, true, 1.1);
  const [kx, ky] = [shape.width / box.width, shape.height / box.height];
  const a = tiny.getContext('2d', { alpha: false });
  a.imageSmoothingQuality = 'high';
  a.save();
  a.scale(kx, ky);
  turned(a, picture, turn, cover);
  a.restore();
  const b = small.getContext('2d', { alpha: false });
  b.drawImage(tiny, 0, 0, 96, 96);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, box.width, box.height);
  ctx.fillStyle = 'rgb(0 0 0 / .28)';
  ctx.fillRect(0, 0, box.width, box.height);
}

/** scenes: showing() 이 준 것. pictureOf(scene) → { picture, width, height } 또는 null(아직 없음) */
export function paint(ctx, box, scenes, film, pictureOf) {
  scenes.forEach((scene, i) => {
    const { clip, alpha } = scene;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = clip.kind === 'card' ? clip.color : '#000';
    if (clip.kind === 'card' || !i || film.fill === 'black') ctx.fillRect(0, 0, box.width, box.height);
    const got = clip.kind === 'card' ? null : pictureOf(scene);
    if (got) {
      const own = facing(got, clip.turn);
      const zoom = clip.kind === 'photo' && film.motion ? zoomOf(scene, film.clips.findIndex((c) => c.id === clip.id)) : 1;
      if (film.fill === 'blur' && Math.abs(own.width / own.height - box.width / box.height) > 0.02) blurred(ctx, got.picture, own, clip.turn, box);
      ctx.imageSmoothingQuality = 'high';
      turned(ctx, got.picture, clip.turn, placeIn(own, box, film.fill === 'crop', zoom));
    }
    drawCaption(ctx, clip.words.text, box, clip.words);
    ctx.globalAlpha = 1;
  });
}
