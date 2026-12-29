// 그림판(Excalidraw)을 감쌈. 그쪽 단추는 모두 감추고, 우리 화면은 여기 있는 함수로만 그림판을 움직임
const at = (path) => new URL(`../${path}`, import.meta.url).href;
const HOME = 'vendor/excalidraw-0.18.1/'; // 판을 올리면 여기만 바꿈 (묶는 법: automation/draw_vendor/build.mjs)
const INK = '#1e1e1e';

/** plan.js 의 자리 → 그림판 요소의 뼈대 */
function bones({ boxes = [], links = [] }) {
  const shapes = boxes.map((b) => (b.shape === 'text'
    ? { type: 'text', id: b.id, x: b.x, y: b.y, text: b.text, fontSize: b.size ?? 20, strokeColor: b.line ?? INK }
    : { type: b.shape, id: b.id, x: b.x, y: b.y, width: b.w, height: b.h, angle: b.angle ?? 0, backgroundColor: b.fill ?? 'transparent', strokeColor: b.line ?? INK, fillStyle: 'solid', strokeWidth: b.thick ?? 2, roughness: 1, roundness: b.shape === 'rectangle' && !b.sharp ? { type: 3 } : null, groupIds: b.group ? [b.group] : [], ...(b.text ? { label: { text: b.text, fontSize: b.size ?? 20, strokeColor: INK } } : {}) }));
  const lines = links.map(({ from, to, points, text, arrow, color, curve, thick }) => {
    const [[x, y]] = points;
    const moved = points.map(([a, b]) => [a - x, b - y]);
    const [xs, ys] = [moved.map((p) => p[0]), moved.map((p) => p[1])];
    return { type: 'arrow', x, y, points: moved, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), strokeColor: color ?? INK, strokeWidth: thick ?? 2, roughness: 1, startArrowhead: null, endArrowhead: arrow ? 'arrow' : null, roundness: curve ? { type: 2 } : null, ...(from ? { start: { id: from } } : {}), ...(to ? { end: { id: to } } : {}), ...(text ? { label: { text, fontSize: 18 } } : {}) };
  });
  return [...shapes, ...lines]; // 화살표가 길·칸 밑에 깔리지 않게 나중에
}

/** 그림판을 놓음. onChange({ picked, tool, count }) 는 고른 것·도구가 바뀔 때마다 */
export async function makeBoard(host, { onChange }) {
  globalThis.EXCALIDRAW_ASSET_PATH = at(HOME);
  const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: at(`${HOME}excalidraw.css`) });
  const styled = new Promise((ok, no) => { style.onload = ok; style.onerror = () => no(new Error('그림판을 받지 못했어요. 인터넷을 확인하고 다시 눌러 주세요')); });
  document.head.append(style);
  const [E] = await Promise.all([import(at(`${HOME}excalidraw.js`)), styled]);
  const api = await new Promise((ok) => {
    E.createRoot(host).render(E.createElement(E.Excalidraw, {
      langCode: 'ko-KR', excalidrawAPI: ok, theme: 'light', handleKeyboardGlobally: true, aiEnabled: false, validateEmbeddable: false,
      UIOptions: { welcomeScreen: false, canvasActions: { loadScene: false, saveToActiveFile: false, saveAsImage: false, export: false, toggleTheme: false }, tools: { image: true } },
      onChange: (elements, state) => tell(elements, state),
    }));
  });
  const alive = () => api.getSceneElements();
  const picked = () => { const ids = api.getAppState().selectedElementIds; return alive().filter((e) => ids[e.id]); };
  let last = '';
  let opened = null; // 글씨를 고치려고 연 것
  function tell(elements, state) {
    const now = elements.filter((e) => !e.isDeleted);
    const mine = now.filter((e) => state.selectedElementIds[e.id]);
    const mark = [state.activeTool.type, state.editingTextElement?.id, mine.map((e) => e.id + e.version), E.getSceneVersion(elements), state.currentItemBackgroundColor, state.currentItemStrokeColor, state.currentItemFontSize, thick].join();
    if (mark === last) return;
    last = mark;
    const writing = state.editingTextElement;
    if (writing && writing.id !== opened) { opened = writing.id; if (writing.originalText) setTimeout(() => host.querySelector('textarea')?.select(), 60); } // 두 번 누르면 낱말 하나가 아니라 글 전체를 골라 바로 바꿔 적게
    if (!writing) opened = null;
    const [first] = mine;
    const text = mine.find((e) => e.type === 'text') ?? now.find((e) => e.type === 'text' && mine.some((m) => m.id === e.containerId));
    const next = { backgroundColor: state.currentItemBackgroundColor, strokeColor: state.currentItemStrokeColor, strokeWidth: thick, fontSize: state.currentItemFontSize };
    onChange({ picked: mine, tool: state.activeTool.type, count: now.length, writing: Boolean(writing), style: { ...look(first ?? next), size: (text ?? next).fontSize } });
  }
  /** 요소들을 patch 대로 바꾼 새 목록. 글씨 크기·글꼴이 바뀌면 폭을 다시 재고 칸도 넓힘 (안 재면 뒷글자가 잘림) */
  const change = (elements, patch) => {
    const touched = [];
    const out = elements.map((e) => { const to = patch(e); if (!to) return { ...e }; const made = { ...E.newElementWith(e, to) }; if (e.type === 'text' && ('fontSize' in to || 'fontFamily' in to)) touched.push(made); return made; });
    const byId = new Map(out.map((e) => [e.id, e]));
    for (const text of touched) E.redrawTextBoundingBox(text, byId.get(text.containerId) ?? null, byId, false);
    return out;
  };
  /** 고른 것과 그 안의 글씨를 바꿈. 고른 것이 없으면 다음에 그릴 것의 모양만 */
  const paint = (patch, defaults) => {
    const mine = picked();
    const ids = new Set(mine.flatMap((e) => [e.id, ...(e.boundElements ?? []).filter((b) => b.type === 'text').map((b) => b.id)]));
    api.updateScene({ ...(mine.length ? { elements: change(alive(), (e) => ids.has(e.id) && patch(e)) } : {}), appState: defaults, captureUpdate: E.CaptureUpdateAction.IMMEDIATELY });
  };
  const PEN = 0.3; // 펜은 같은 굵기라도 도형 선보다 몇 배 굵게 나와서 맞춰 줌
  let thick = 2;
  const thickOf = (type) => (type === 'freedraw' ? thick * PEN : thick);
  const look = (e) => ({ fill: e.backgroundColor, line: e.strokeColor, thick: e.type === 'freedraw' ? e.strokeWidth / PEN : e.strokeWidth, size: e.fontSize });
  /** 그림판이 아는 단축키를 대신 눌러 줌 (그쪽 단추는 감춰 두어서). ctrl 은 맥에서 command */
  const key = (name, code, { ctrl = false, shift = false } = {}) => { document.activeElement?.blur(); document.dispatchEvent(new KeyboardEvent('keydown', { key: name, code, ctrlKey: ctrl, metaKey: ctrl && /Mac|iP/.test(navigator.platform), shiftKey: shift, bubbles: true, cancelable: true })); };
  const fonts = (elements) => Promise.all([document.fonts.load('20px Excalifont', 'A가'), ...[...new Set(elements.filter((e) => e.type === 'text').map((e) => e.text))].map((t) => document.fonts.load('20px Xiaolai', t))]).catch(() => {});

  /** 감췄다 켠 뒤에는 그림판이 제 크기를 다시 알 때까지 기다림. 안 기다리면 그림이 구석에 점처럼 나옴 */
  const settled = async () => {
    for (let i = 0; i < 60; i += 1) {
      const { width, height } = api.getAppState();
      if (host.clientWidth && Math.abs(width - host.clientWidth) < 2 && Math.abs(height - host.clientHeight) < 2) return;
      await new Promise((ok) => { setTimeout(ok, 16); });
    }
  };

  const moved = async (act) => { const before = E.getSceneVersion(alive()); act(); await new Promise((ok) => { setTimeout(ok, 60); }); return E.getSceneVersion(alive()) !== before; };

  /* 손을 뗄 때: 자리표에서 칸을 다른 칸 위에 놓으면 둘이 자리를 바꾸고, 펜으로 콕 찍은 것은 동그란 점이 됨 */
  let from = new Map(); // 누르기 전 자리
  host.addEventListener('pointerdown', () => { from = new Map(alive().map((e) => [e.id, [e.x, e.y]])); }, true);
  window.addEventListener('pointerup', () => { if (board.swaps) swap(); if (api.getAppState().activeTool.type === 'freedraw') setTimeout(dot, 0); }, true);
  function swap() {
    const mine = picked().filter((e) => e.type === 'rectangle');
    const [a] = mine;
    if (mine.length !== 1 || !from.has(a.id)) return;
    const [x, y] = from.get(a.id);
    if (Math.hypot(a.x - x, a.y - y) < 5) return;
    const [cx, cy] = [a.x + a.width / 2, a.y + a.height / 2];
    const b = alive().find((e) => e.type === 'rectangle' && e.id !== a.id && e.width === a.width && cx > e.x && cx < e.x + e.width && cy > e.y && cy < e.y + e.height);
    if (!b) return;
    const shift = new Map([[a.id, [b.x - a.x, b.y - a.y]], [b.id, [x - b.x, y - b.y]]]);
    api.updateScene({ elements: alive().map((e) => { const by = shift.get(e.id) ?? shift.get(e.containerId); return by ? E.newElementWith(e, { x: e.x + by[0], y: e.y + by[1] }) : e; }), captureUpdate: E.CaptureUpdateAction.EVENTUALLY }); // 끈 것과 한 번에 되돌아감
  }
  function dot() {
    const e = alive().at(-1);
    if (e?.type !== 'freedraw' || from.has(e.id) || e.points.length < 2 || Math.max(e.width, e.height) * api.getAppState().zoom.value > 5) return;
    api.updateScene({ elements: alive().map((o) => (o === e ? E.newElementWith(e, { points: [[0, 0], [0.0001, 0.0001]], pressures: [], simulatePressure: true, width: 0.0001, height: 0.0001 }) : o)), captureUpdate: E.CaptureUpdateAction.NEVER });
  }

  const board = {
    swaps: false, // 자리표: 칸끼리 자리 바꾸기
    /** 그림을 통째로 바꿈. scene 은 저장해 둔 { elements, files } */
    async show(scene, { fresh = true, neat = false } = {}) {
      const elements = E.restoreElements(scene.elements ?? [], null, { refreshDimensions: false, repairBindings: true });
      if (fresh) { api.resetScene(); thick = 2; }
      if (scene.files) api.addFiles(Object.values(scene.files));
      api.updateScene({ elements, appState: { selectedElementIds: {}, viewBackgroundColor: '#ffffff', currentItemRoughness: neat ? 0 : 1, currentItemFontFamily: neat ? E.FONT_FAMILY.Nunito : E.FONT_FAMILY.Excalifont, ...(fresh ? { currentItemStrokeColor: INK, currentItemBackgroundColor: 'transparent', currentItemFillStyle: 'solid', currentItemFontSize: 20, currentItemStrokeWidth: 2 } : {}) }, captureUpdate: fresh ? E.CaptureUpdateAction.NEVER : E.CaptureUpdateAction.IMMEDIATELY });
      if (fresh) api.history.clear();
      board.pick('selection');
      await Promise.all([fonts(elements), settled()]);
      board.fit();
    },
    /** 글에서 셈한 자리를 그림으로 → 저장해 둘 수 있는 요소들. 글꼴을 받은 뒤에 해야 글자 폭이 맞음 */
    async build(plan, neat = false) {
      await fonts([...plan.boxes, ...plan.links].filter((b) => b.text).map((b) => ({ type: 'text', text: b.text })));
      const font = neat ? { fontFamily: E.FONT_FAMILY.Nunito } : { fontFamily: E.FONT_FAMILY.Excalifont };
      return E.convertToExcalidrawElements(bones(plan).map((b) => ({ ...b, ...(b.type === 'text' ? font : {}), roughness: neat ? 0 : 1, ...(b.label ? { label: { ...b.label, ...font } } : {}) })), { regenerateIds: true });
    },
    /** 사진 (canvas) 을 화면 가운데에 */
    async addPhoto(canvas) {
      const id = `f${Date.now()}`;
      const type = 'image/png';
      api.addFiles([{ id, dataURL: canvas.toDataURL(type), mimeType: type, created: Date.now() }]);
      const s = api.getAppState();
      const scale = Math.min(1, (s.width * 0.6) / s.zoom.value / canvas.width, (s.height * 0.6) / s.zoom.value / canvas.height);
      board.drop(E.convertToExcalidrawElements([{ type: 'image', fileId: id, status: 'saved', x: 0, y: 0, width: canvas.width * scale, height: canvas.height * scale }]));
    },
    /** 작은 그림을 화면 가운데에 */
    add: async (plan) => board.drop(await board.build(plan, api.getAppState().currentItemRoughness === 0)),
    /** 보고 있는 화면 가운데에 더하고 골라 둠 */
    drop(made) {
      const [x1, y1, x2, y2] = E.getCommonBounds(made);
      const s = api.getAppState();
      const [dx, dy] = [s.width / 2 / s.zoom.value - s.scrollX - (x1 + x2) / 2, s.height / 2 / s.zoom.value - s.scrollY - (y1 + y2) / 2];
      const placed = made.map((e) => E.newElementWith(e, { x: e.x + dx, y: e.y + dy }));
      api.updateScene({ elements: [...api.getSceneElementsIncludingDeleted(), ...placed], appState: { selectedElementIds: Object.fromEntries(placed.filter((e) => !e.containerId).map((e) => [e.id, true])) }, captureUpdate: E.CaptureUpdateAction.IMMEDIATELY });
      board.pick('selection');
    },
    pick(type) { api.updateScene({ appState: { currentItemStrokeWidth: thickOf(type) } }); api.setActiveTool({ type }); },
    scene: () => ({ elements: alive(), files: api.getFiles() }),
    fit() { // 그림판의 scrollToContent 는 0.1 씩 끊어 작게 맞추고, 빈 종이에서는 멈춤
      const { width, height } = api.getAppState();
      const [x1, y1, x2, y2] = alive().length ? E.getCommonBounds(alive()) : [0, 0, width, height];
      const value = alive().length ? Math.max(0.05, Math.min(1.2, (width * 0.9) / (x2 - x1 || 1), (height * 0.86) / (y2 - y1 || 1))) : 1;
      api.updateScene({ appState: { zoom: { value }, scrollX: width / 2 / value - (x1 + x2) / 2, scrollY: height / 2 / value - (y1 + y2) / 2 } });
    },
    zoom(by) { const s = api.getAppState(); const value = Math.min(4, Math.max(0.1, s.zoom.value * by)); const [cx, cy] = [s.width / 2, s.height / 2]; api.updateScene({ appState: { zoom: { value }, scrollX: s.scrollX + cx / value - cx / s.zoom.value, scrollY: s.scrollY + cy / value - cy / s.zoom.value } }); },
    /** 되돌렸으면 true, 되돌릴 것이 없으면 false */
    undo: () => moved(() => key('z', 'KeyZ', { ctrl: true })),
    redo: () => moved(() => key('Z', 'KeyZ', { ctrl: true, shift: true })),
    /** 다른 쪽에서 본 그림: 칸의 자리만 옮기고 글씨는 바로 둠. both 면 앞뒤까지 (맞은편에 선 사람), 아니면 좌우만 */
    flip(both) {
      const elements = alive();
      const [x1, y1, x2, y2] = E.getCommonBounds(elements);
      const turn = both ? -1 : 1;
      api.updateScene({ elements: elements.map((e) => { const line = Boolean(e.points); const to = { x: x1 + x2 - e.x - (line ? 0 : e.width) }; if (both) to.y = y1 + y2 - e.y - (line ? 0 : e.height); if (line) to.points = e.points.map(([x, y]) => [-x, y * turn]); else if (!both) to.angle = -e.angle; to.customData = { ...e.customData, back: !e.customData?.back }; return E.newElementWith(e, to); }), captureUpdate: E.CaptureUpdateAction.IMMEDIATELY });
      board.fit();
    },
    /** 뒤집어 놓은 그림인지 (그림에 적어 둬서 되돌리기를 해도 맞음) */
    flipped: () => alive().some((e) => e.customData?.back),
    /** 손그림 ↔ 반듯한 모양 */
    neat(on) { api.updateScene({ elements: change(alive(), (e) => ({ roughness: on ? 0 : 1, ...(e.type === 'text' ? { fontFamily: on ? E.FONT_FAMILY.Nunito : E.FONT_FAMILY.Excalifont } : {}) })), appState: { currentItemRoughness: on ? 0 : 1, currentItemFontFamily: on ? E.FONT_FAMILY.Nunito : E.FONT_FAMILY.Excalifont }, captureUpdate: E.CaptureUpdateAction.IMMEDIATELY }); },
    remove: () => key('Delete', 'Delete'),
    copy: () => key('d', 'KeyD', { ctrl: true }),
    front: () => key(']', 'BracketRight', { ctrl: true, shift: true }),
    back: () => key('[', 'BracketLeft', { ctrl: true, shift: true }),
    line: (color) => paint((e) => ({ strokeColor: color }), { currentItemStrokeColor: color }),
    fill: (color) => paint((e) => (e.type === 'text' ? null : { backgroundColor: color, fillStyle: 'solid' }), { currentItemBackgroundColor: color, currentItemFillStyle: 'solid' }),
    thick(n) { thick = n; paint((e) => (e.type === 'text' ? null : { strokeWidth: e.type === 'freedraw' ? n * PEN : n }), { currentItemStrokeWidth: thickOf(api.getAppState().activeTool.type) }); },
    size: (n) => paint((e) => (e.type === 'text' ? { fontSize: n } : null), { currentItemFontSize: n }),
    grow(by) { const now = picked().flatMap((e) => (e.type === 'text' ? [e] : alive().filter((t) => t.containerId === e.id))); if (now.length) paint((e) => (e.type === 'text' ? { fontSize: Math.max(8, Math.round(e.fontSize * by)) } : null)); else board.size(Math.max(8, Math.round(api.getAppState().currentItemFontSize * by))); },
    /** 고른 칸이나 글씨를 고쳐 적기 시작 */
    write: () => key('Enter', 'Enter'),
    /** 그림 파일. kind: png · svg · json */
    async file(kind, { clear = false } = {}) {
      const { elements, files } = board.scene();
      const appState = { ...api.getAppState(), exportBackground: !clear, viewBackgroundColor: '#ffffff', exportWithDarkMode: false };
      if (kind === 'json') return new Blob([E.serializeAsJSON(elements, appState, files, 'local')], { type: 'application/json' });
      if (kind === 'svg') return new Blob([new XMLSerializer().serializeToString(await E.exportToSvg({ elements, appState, files, exportPadding: 24 }))], { type: 'image/svg+xml' });
      const [x1, y1, x2, y2] = E.getCommonBounds(elements);
      const scale = Math.min(3, Math.max(1, 2400 / Math.max(x2 - x1, y2 - y1)), 8000 / Math.max(x2 - x1, y2 - y1)); // 아이폰은 너무 큰 그림을 못 만듦
      return E.exportToBlob({ elements, appState, files, exportPadding: 24, mimeType: 'image/png', getDimensions: (w, h) => ({ width: w * scale, height: h * scale, scale }) });
    },
    async load(blob) { const { elements, files } = await E.loadFromBlob(blob, null, null); return { elements, files }; },
  };
  return board;
}
