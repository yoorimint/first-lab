"""SenseVoiceSmall(FunASR, Alibaba Group) 을 브라우저용으로 줄여 이 폴더에 담는다.
쓰임: python export.py <원본 폴더(model.onnx, tokens.txt)> <둘 폴더>   (onnx, numpy 필요)
원본: huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17 (iic/SenseVoiceSmall 을 onnx 로 바꾼 것)

고친 점
  1. 글자표에서 한국어·영어·숫자·문장부호만 남김 (중국어·일본어는 적지 못함).
  2. 큰 행렬을 8비트로 계산하게 하되(4비트보다 브라우저에서 2.4배 빠름), 숫자를 층마다 다르게 성기게 적어 gzip 이 잘 줄이게 함.
  3. 글자마다 점수 대신 '가장 그럴듯한 글자'와 '확실한 정도'만 내놓게 함.
  4. gzip 으로 줄이고 10MB 씩 나눔 (받다가 끊겨도 그 조각만 다시 받게).
"""
import json
import re
import sys
import zlib
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

PART = 10_000_000   # 내려받는 조각 크기
KEEP = re.compile(r"<.*>|[▁가-힣a-zA-Z0-9.,?!%'\-:/&+$~()]+")


# 눈금 = 무게가 퍼진 정도의 몇 배. 층마다 '이만큼 성기게 적으면 답이 얼마나 달라지나'를 재서 예민한 곳은 촘촘히 (README 의 표)
STEPS = {"w_1/tp": 0.1, "q_k_v/early": 0.27, "q_k_v/late": 0.33, "q_k_v/tp": 0.48, "w_2/early": 0.45, "w_2/middle": 0.45, "w_2/late": 0.45, "w_2/tp": 0.49, "w_1/late": 0.48}
LOOSE = 0.55


def place(name: str) -> str:
    kind = next((k for k in ("w_1", "w_2", "q_k_v") if k in name), "")
    number = re.search(r"encoders\.(\d+)/", name)
    if "/tp_encoders" in name:
        return f"{kind}/tp"
    if not number:
        return "first"
    return f"{kind}/{'early' if int(number[1]) < 17 else 'middle' if int(number[1]) < 33 else 'late'}"


def coarse(weight: np.ndarray, step: float) -> tuple[np.ndarray, np.ndarray]:
    """[받는 수, 내보내는 수] 무게 → 8비트 정수와 눈금 (내보내는 줄마다 눈금 하나)."""
    unit = np.maximum(weight.std(0) * step, np.abs(weight).max(0) / 127).astype(np.float32)
    return np.round(weight / unit).astype(np.int8), unit


def main(source: Path, target: Path) -> None:
    model = onnx.load(source / "model.onnx")
    graph = model.graph
    names = [line.rsplit(" ", 1)[0] for line in (source / "tokens.txt").read_text("utf-8").splitlines()]
    kept = [i for i, name in enumerate(names) if KEEP.fullmatch(name)]
    weights = {w.name: w for w in graph.initializer}
    for w in weights.values():
        if len(names) in w.dims:
            w.CopyFrom(numpy_helper.from_array(np.take(numpy_helper.to_array(w), kept, axis=list(w.dims).index(len(names))), w.name))

    nodes = []
    for node in graph.node:
        w = weights.get(node.input[1]) if node.op_type == "MatMul" else None
        if w is None or len(w.dims) != 2:
            nodes.append(node)
            continue
        parts = [f"{w.name}_{part}" for part in ("code", "unit")]
        graph.initializer.extend(numpy_helper.from_array(a, n) for a, n in zip(coarse(numpy_helper.to_array(w), STEPS.get(place(node.name), LOOSE)), parts))
        graph.initializer.remove(w)
        nodes.append(helper.make_node("DynamicQuantizeMatMul", [node.input[0], *parts], list(node.output), name=node.name, domain="com.microsoft"))
    score = graph.output[0].name
    nodes += [
        helper.make_node("ArgMax", [score], ["letter"], axis=2, keepdims=0),
        helper.make_node("Softmax", [score], ["chance"], axis=2),
        helper.make_node("ReduceMax", ["chance"], ["sure"], axes=[2], keepdims=0),
    ]
    del graph.node[:], graph.output[:], graph.value_info[:]
    graph.node.extend(nodes)
    graph.output.extend([helper.make_tensor_value_info("letter", TensorProto.INT64, ["N", "S"]), helper.make_tensor_value_info("sure", TensorProto.FLOAT, ["N", "S"])])
    model.opset_import.append(helper.make_opsetid("com.microsoft", 1))

    info = {p.key: p.value for p in model.metadata_props}
    numbers = lambda key: [round(float(v), 6) for v in info[key].split(",")]
    target.mkdir(parents=True, exist_ok=True)
    (target / "model.json").write_text(json.dumps({
        "shift": numbers("neg_mean"), "scale": numbers("inv_stddev"),
        "language": {"ko": int(info["lang_ko"]), "en": int(info["lang_en"])}, "marks": int(info["with_itn"]),
        "letters": [names[i] for i in kept],
    }, ensure_ascii=False, separators=(",", ":")), "utf-8")
    packer = zlib.compressobj(9, zlib.DEFLATED, 31, 9, zlib.Z_HUFFMAN_ONLY)  # 되풀이를 찾지 않는 쪽이 이 숫자들에는 더 작음
    packed = packer.compress(model.SerializeToString()) + packer.flush()
    for old in target.glob("ear-*.gz.bin"):
        old.unlink()
    for n, start in enumerate(range(0, len(packed), PART)):
        (target / f"ear-{n:02}.gz.bin").write_bytes(packed[start:start + PART])
    print(len(kept), "글자,", len(packed) // 10**6, "MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
