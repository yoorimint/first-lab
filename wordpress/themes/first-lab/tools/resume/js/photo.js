// 증명사진: 3 × 4 로 자르기. 끌어서 옮기고 막대로 키움
const [W, H] = [480, 640]; // 3 × 4cm 를 400dpi 로
const $ = (id) => document.getElementById(id);

export async function openPhoto(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('이 사진은 열 수 없어요. JPG 나 PNG 사진으로 넣어 주세요'); }
}

/** 자른 사진(JPG data 주소). 취소하면 null */
export function crop(picture) {
  const canvas = Object.assign($('cropView'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  const least = Math.max(W / picture.width, H / picture.height);
  let zoom = 1;
  let [x, y] = [0.5, 0.35]; // 얼굴은 대개 위쪽
  const draw = () => {
    const [w, h] = [picture.width * least * zoom, picture.height * least * zoom];
    [x, y] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(picture, (W - w) * x, (H - h) * y, w, h);
    return [w - W, h - H];
  };
  $('cropZoom').value = 1;
  $('cropZoom').oninput = () => { zoom = Number($('cropZoom').value); draw(); };
  let from = null;
  canvas.onpointerdown = (e) => { from = [e.clientX, e.clientY, x, y]; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointerup = canvas.onpointercancel = () => { from = null; };
  canvas.onpointermove = (e) => {
    if (!from) return;
    const ratio = W / canvas.getBoundingClientRect().width;
    const [overW, overH] = draw();
    x = from[2] - (overW ? ((e.clientX - from[0]) * ratio) / overW : 0);
    y = from[3] - (overH ? ((e.clientY - from[1]) * ratio) / overH : 0);
    draw();
  };
  canvas.onkeydown = (e) => { const step = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key]; if (step) { e.preventDefault(); x += step[0]; y += step[1]; draw(); } };
  draw();
  $('cropBox').returnValue = '';
  $('cropBox').showModal();
  return new Promise((ok) => { $('cropBox').addEventListener('close', () => ok($('cropBox').returnValue === 'ok' ? canvas.toDataURL('image/jpeg', 0.9) : null), { once: true }); });
}
