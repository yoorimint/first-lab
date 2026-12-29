// 큰 결과 파일을 조각(Blob)으로 모음 — 몇백 MB 를 한 덩어리로 메모리에 들고 있으면 휴대폰 브라우저가 꺼진다
export function pieces() {
  let parts = []; // 앞에서부터 이어진 조각 { at, blob }
  let end = 0;
  const cut = (from, to) => parts.flatMap(({ at, blob }) => {
    const [a, b] = [Math.max(from, at), Math.min(to, at + blob.size)];
    return a < b ? [{ at: a, blob: blob.slice(a - at, b - at) }] : [];
  });
  /** 맨 뒤에 잇거나, 이미 쓴 곳을 덮어씀 (파일 머리의 길이 칸은 마지막에 고쳐 적음) */
  function write({ data, position }) {
    if (position > end) write({ data: new Uint8Array(position - end), position: end });
    const stop = position + data.byteLength;
    parts = [...cut(0, position), { at: position, blob: new Blob([data]) }, ...cut(stop, end)];
    end = Math.max(end, stop);
  }
  return { get size() { return end; }, writable: new WritableStream({ write }), blob: (type) => new Blob(parts.map((p) => p.blob), { type }) };
}
