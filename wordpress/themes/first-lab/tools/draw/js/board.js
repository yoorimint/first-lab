// 그림판(Excalidraw)을 감쌈. 그쪽 단추는 모두 감추고, 우리 화면은 여기 있는 함수로만 그림판을 움직임
const at = (path) => new URL(`../${path}`, import.meta.url).href;
const HOME = 'vendor/excalidraw-0.18.1/'; // 판을 올리면 여기만 바꿈 (묶는 법: automation/draw_vendor/build.mjs)
const INK = '#1e1e1e';

/** plan.js 의 자리 → 그림판 요소의 뼈대 */
function bones({ boxes = [], links = [] }) {
  const shapes = boxes.map((b) => (b.shape === 'text'
    ? { type: 'text', id: b.id, x: b.x, y: b.y, text: b.text, fontSize: b.size ?? 20, strokeColor: b.line ?? INK }
    : { type: b.shape, id: b.id, x: b.x, y: b.y, width: b.w, height: b.h, angle: b.angle ?? 0, backgroundColor: b.fill ?? 'transparent', strokeColor: b.line ?? INK, fillStyle: 'solid', strokeWidth: b.thick ?? 2, roughness: 1, roundness: b.shape === 'rectangle' && !b.sharp ? { type: 3 } : null, groupIds: b.group ? [b.group] : [], ...(b.text ? { label: { text: b.text, fontSize: b.size ?? 20, strokeColor: INK } } : {}) }));
  const lines = links.map(({ from, to, points, text, arrow, color, curve }) => {
    const [[x, y]] = points;
    const moved = points.map(([a, b]) => [a - x, b - y]);
    const [xs, ys] = [moved.map((p) => p[0]), moved.map((p) => p[1])];
    return { type: 'arrow', x, y, points: moved, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), strokeColor: color ?? INK, strokeWidth: 2, roughness: 1, startArrowhead: null, endArrowhead: arrow ? 'arrow' : null, roundness: curve ? { type: 2 } : null, ...(from ? { start: { id: from } } : {}), ...(to ? { end: { id: to } } : {}), ...(text ? { label: { text, fontSize: 18 } } : {}) };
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
  function tell(elements, state) {
    const now = elements.filter((e) => !e.isDeleted);
    const mine = now.filter((e) => state.selectedElementIds[e.id]);
    const mark = [state.activeTool.type, state.editingTextElement?.id, mine.map((e) => e.id + e.version), E.getSceneVersion(elements)].join();
    if (mark === last) return;
    last = mark;
    onChange({ picked: mine, tool: state.activeTool.type, count: now.length, writing: Boolean(state.editingTextElement) });
  }
  /** 고른 것과 그 안의 글씨를 바꿈. 고른 것이 없으면 다음에 그릴 것의 모양만 */
  const paint = (patch, defaults) => {
    const mine = picked();
    const ids = new Set(mine.flatMap((e) => [e.id, ...(e.boundElements ?? []).filter((b) => b.type === 'text').map((b) => b.id)]));
    const elements = alive().map((e) => { const change = ids.has(e.id) && patch(e); return change ? E.newElementWith(e, change) : e; });
    api.updateScene({ ...(mine.length ? { elements } : {}), appState: defaults, captureUpdate: E.CaptureUpdateAction.IMMEDIATELY });
  };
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

  const board = {
    /** 그림을 통째로 바꿈. scene 은 저장해 둔 { elements, files } */
    async show(scene, { fresh = true } = {}) {
      const elements = E.restoreElements(scene.elements ?? [], null, { refreshDimensions: false, repairBindings: true });
      if (fresh) api.resetScene();
      if (scene.files) api.addFiles(Object.values(scene.files));
      api.updateScene({ elements, appState: { selectedElementIds: {}, viewBackgroundColor: '#ffffff' }, captureUpdate: fresh ? E.CaptureUpdateAction.NEVER : E.CaptureUpdateAction.IMMEDIATELY });
      if (fresh) api.history.clear();
      board.pick('selection');
      await Promise.all([fonts(elements), settled()]);
      board.fit();
    },
    /** 글에서 셈한 자리를 그림으로 → 저장해 둘 수 있는 요소들. 글꼴을 받은 뒤에 해야 글자 폭이 맞음 */
    async build(plan) {
      await fonts([...plan.boxes, ...plan.links].filter((b) => b.text).map((b) => ({ type: 'text', text: b.text })));
      return E.convertToExcalidrawElements(bones(plan), { regenerateIds: true });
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
    add: async (plan) => board.drop(await board.build(plan)),
    /** 보고 있는 화면 가운데에 더하고 골라 둠 */
    drop(made) {
      const [x1, y1, x2, y2] = E.getCommonBounds(made);
      const s = api.getAppState();
      const [dx, dy] = [s.width / 2 / s.zoom.value - s.scrollX - (x1 + x2) / 2, s.height / 2 / s.zoom.value - s.scrollY - (y1 + y2) / 2];
      const placed = made.map((e) => E.newElementWith(e, { x: e.x + dx, y: e.y + dy }));
      api.updateScene({ elements: [...api.getSceneElementsIncludingDeleted(), ...placed], appState: { selectedElementIds: Object.fromEntries(placed.filter((e) => !e.containerId).map((e) => [e.id, true])) }, captureUpdate: E.CaptureUpdateAction.IMMEDIATELY });
      board.pick('selection');
    },
    pick: (type) => api.setActiveTool({ type }),
    scene: () => ({ elements: alive(), files: api.getFiles() }),
    fit() { // 빈 종이에 맞추라고 하면 그림판이 멈춤
      if (alive().length) api.scrollToContent(alive(), { fitToViewport: true, viewportZoomFactor: 0.86, maxZoom: 1.2, animate: false });
      else api.updateScene({ appState: { zoom: { value: 1 }, scrollX: 0, scrollY: 0 } });
    },
    zoom(by) { const s = api.getAppState(); const value = Math.min(4, Math.max(0.1, s.zoom.value * by)); const [cx, cy] = [s.width / 2, s.height / 2]; api.updateScene({ appState: { zoom: { value }, scrollX: s.scrollX + cx / value - cx / s.zoom.value, scrollY: s.scrollY + cy / value - cy / s.zoom.value } }); },
    undo: () => key('z', 'KeyZ', { ctrl: true }),
    redo: () => key('Z', 'KeyZ', { ctrl: true, shift: true }),
    remove: () => key('Delete', 'Delete'),
    copy: () => key('d', 'KeyD', { ctrl: true }),
    front: () => key(']', 'BracketRight', { ctrl: true, shift: true }),
    back: () => key('[', 'BracketLeft', { ctrl: true, shift: true }),
    line: (color) => paint((e) => ({ strokeColor: color }), { currentItemStrokeColor: color }),
    fill: (color) => paint((e) => (e.type === 'text' ? null : { backgroundColor: color, fillStyle: 'solid' }), { currentItemBackgroundColor: color, currentItemFillStyle: 'solid' }),
    thick: (n) => paint((e) => (e.type === 'text' ? null : { strokeWidth: n }), { currentItemStrokeWidth: n }),
    size(n) { paint((e) => (e.type === 'text' ? { fontSize: n } : null), { currentItemFontSize: n }); const s = E.restoreElements(alive(), null, { refreshDimensions: true, repairBindings: false }); if (picked().length) api.updateScene({ elements: s, captureUpdate: E.CaptureUpdateAction.IMMEDIATELY }); },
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
