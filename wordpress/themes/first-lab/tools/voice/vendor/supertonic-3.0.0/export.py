"""Supertonic 3 원본(398MB)을 브라우저용으로 줄여 이 폴더에 담는다.
쓰임: python export.py <원본 폴더(onnx/, voice_styles/, LICENSE.txt)> <둘 폴더>   (onnx, numpy 필요)

고친 점 (OpenRAIL-M 4조 c 에 따라 적음)
  1. 큰 행렬을 4비트·7비트로 줄이고, 줄인 채로 계산하는 연산(MatMulNBits)으로 바꿈. 계산 순서와 구조는 그대로.
  2. 글자표에서 한국어·영어·숫자·문장부호만 남김 (다른 언어는 읽지 못함).
  3. gzip 으로 줄이고 8MB 씩 나눔 (받다가 끊겨도 그 조각만 다시 받게).
"""
import gzip
import json
import shutil
import sys
import unicodedata
from pathlib import Path

import numpy as np
import onnx
from onnx import helper, numpy_helper

BLOCK = 32          # 이만큼씩 눈금을 따로 둠
BIG = 20000         # 이보다 큰 무게만 줄임
PART = 8_000_000    # 내려받는 조각 크기
MODELS = {          # 이름: (원본, 비트). 파형을 만드는 wave 가 가장 예민함 (6비트면 바탕 잡음이 16dB 올라감)
    "length": ("duration_predictor", 0),
    "letters": ("text_encoder", 7),
    "voice": ("vector_estimator", 4),
    "wave": ("vocoder", 7),
}


def alphabet() -> list[str]:
    """한글은 첫소리·가운뎃소리·끝소리로 풀어 넣는다 (NFKD)."""
    jamo = {j for code in range(0xAC00, 0xD7A4) for j in unicodedata.normalize("NFKD", chr(code))}
    return sorted(jamo | {chr(c) for c in range(32, 127)})


def codes(weight: np.ndarray, bits: int) -> tuple[np.ndarray, np.ndarray]:
    """[내보내는 수, 받는 수] 무게 → 32개씩 눈금 하나로 줄인 정수와 눈금 (오차가 가장 작은 눈금을 고름)."""
    half = 2 ** (bits - 1)
    blocks = np.pad(weight, ((0, 0), (0, -weight.shape[1] % BLOCK))).reshape(-1, BLOCK).astype(np.float32)
    peak = np.abs(blocks).max(1, keepdims=True) + 1e-12
    best, whole, scale = np.full_like(peak, np.inf), np.zeros_like(blocks), np.zeros_like(peak)
    for shrink in (1, .93, .86, .8, .74, .68, .62) if bits == 4 else (1,):
        for top in (half - 1, -half):   # 음수 쪽이 한 칸 넓어서 뒤집어도 봄
            step = peak * shrink / top
            q = np.clip(np.rint(blocks / step), -half, half - 1)
            error = ((q * step - blocks) ** 2).sum(1, keepdims=True)
            better = error < best
            best, whole, scale = (np.where(better, a, b) for a, b in ((error, best), (q, whole), (step, scale)))
    q = (whole + (8 if bits == 4 else 128)).astype(np.uint8)
    if bits == 4:
        q = q[:, 0::2] | (q[:, 1::2] << 4)
    return q.reshape(len(weight), -(-weight.shape[1] // BLOCK), -1), scale.reshape(len(weight), -1).astype(np.float32)


def shrink(model: onnx.ModelProto, bits: int) -> None:
    graph = model.graph
    weights = {t.name: t for t in graph.initializer}
    uses = [i for node in graph.node for i in node.input]
    nodes, added, gone = [], [], set()

    def small(weight, source, target, name, bias=""):
        q, scale = codes(weight, bits)
        added.extend([numpy_helper.from_array(q, f"{name}_q"), numpy_helper.from_array(scale, f"{name}_s")])
        inputs = [source, f"{name}_q", f"{name}_s"] + (["", "", bias] if bias else [])
        return helper.make_node("MatMulNBits", inputs, [target], name, domain="com.microsoft", K=weight.shape[1], N=weight.shape[0],
                                bits=4 if bits == 4 else 8, block_size=BLOCK, accuracy_level=4)

    for i, node in enumerate(graph.node):
        t = weights.get(node.input[1]) if len(node.input) > 1 else None
        if t is None or uses.count(t.name) > 1 or np.prod(t.dims) <= BIG:
            nodes.append(node)
            continue
        weight, name, group = numpy_helper.to_array(t), f"small{i}", next((a.i for a in node.attribute if a.name == "group"), 1)
        if node.op_type == "Conv" and weight.ndim == 3 and weight.shape[2] == 1 and group == 1:   # 폭 1 합성곱 = 행렬 곱
            nodes += [helper.make_node("Transpose", [node.input[0]], [f"{name}_in"], perm=[0, 2, 1]),
                      small(weight[:, :, 0], f"{name}_in", f"{name}_out", name, node.input[2] if len(node.input) > 2 else ""),
                      helper.make_node("Transpose", [f"{name}_out"], [node.output[0]], perm=[0, 2, 1])]
        elif node.op_type == "MatMul" and weight.ndim == 2:
            nodes.append(small(weight.T, node.input[0], node.output[0], name))
        else:
            nodes.append(node)
            continue
        gone.add(t.name)
    for t in graph.initializer:
        if t.name in gone:
            continue
        if t.data_type == onnx.TensorProto.FLOAT and np.prod(t.dims) > BIG:   # 나머지 큰 합성곱은 8비트로 담고 열 때 풂
            weight = numpy_helper.to_array(t)
            step = (np.abs(weight).reshape(len(weight), -1).max(1) / 127 + 1e-12).astype(np.float32)
            q = np.rint(weight / step.reshape(-1, *[1] * (weight.ndim - 1))).astype(np.int8)
            added.extend([numpy_helper.from_array(q, f"{t.name}_q"), numpy_helper.from_array(step, f"{t.name}_s")])
            nodes.insert(0, helper.make_node("DequantizeLinear", [f"{t.name}_q", f"{t.name}_s"], [t.name], axis=0))
        else:
            added.append(t)
    del graph.node[:], graph.initializer[:]
    graph.node.extend(nodes)
    graph.initializer.extend(added)
    model.opset_import.append(helper.make_opsetid("com.microsoft", 1))


def keep_letters(model: onnx.ModelProto, ids: list[int]) -> None:
    for t in model.graph.initializer:
        if t.name.endswith("char_embedder.weight"):
            t.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(t)[ids], t.name))


def main(source: Path, target: Path) -> None:
    index = json.loads((source / "onnx/unicode_indexer.json").read_text())
    letters = [c for c in alphabet() if index[ord(c)] >= 0]
    sizes = {}
    for name, (origin, bits) in MODELS.items():
        model = onnx.load(source / f"onnx/{origin}.onnx")
        keep_letters(model, [index[ord(c)] for c in letters])
        if bits:
            shrink(model, bits)
        packed = gzip.compress(model.SerializeToString(), 9, mtime=0)
        parts = [packed[i:i + PART] for i in range(0, len(packed), PART)]
        for i, part in enumerate(parts):
            (target / f"{name}-{i}.gz.bin").write_bytes(part)
        sizes[name] = [len(p) for p in parts]
        print(name, f"{len(packed) / 1e6:.1f}MB", flush=True)
    voices = sorted(p.stem for p in (source / "voice_styles").glob("*.json"))
    styles = [np.concatenate([np.array(json.loads((source / f"voice_styles/{v}.json").read_text())[k]["data"], np.float32).ravel() for k in ("style_ttl", "style_dp")]) for v in voices]
    (target / "voices.bin").write_bytes(np.stack(styles).astype("<f2").tobytes())
    (target / "model.json").write_text(json.dumps({"parts": sizes, "voices": voices, "letters": "".join(letters)}, ensure_ascii=False))
    shutil.copy(source / "LICENSE.txt", target / "LICENSE.txt")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
