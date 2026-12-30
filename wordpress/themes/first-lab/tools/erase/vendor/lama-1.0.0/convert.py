"""LaMa(ONNX, Apache-2.0) 를 웹에서 돌리기 좋게 바꿈. 가중치는 한 파일(weights.bin)에 모으고, 그림 크기마다 작은 설계도(graph-<크기>.onnx)를 둠

  python3 convert.py inpainting_lama_2025jan.onnx <나올 폴더>
  원본: https://github.com/opencv/opencv_zoo/tree/main/models/inpainting_lama
"""
import collections
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper, numpy_helper as nh

SIZES = (256, 512)
KEEP = (0, 1, -3, -2, -1)  # 처음과 끝의 층은 8비트로 줄이면 색이 틀어짐
BIG = 1024  # 이보다 큰 표만 가중치 파일로


def plain(model):
    """토막마다 8비트로 줄여 둔 가중치를 풂"""
    init = {t.name: t for t in model.graph.initializer}
    nodes = []
    for node in model.graph.node:
        if node.op_type != 'DequantizeLinear' or node.input[0] not in init:
            nodes.append(node)
            continue
        q, scale, zero = (nh.to_array(init[name]).astype(np.float32) for name in node.input)
        option = {a.name: helper.get_attribute_value(a) for a in node.attribute}
        axis, block = option['axis'], option['block_size']
        scale, zero = (np.take(np.repeat(x, block, axis), range(q.shape[axis]), axis) for x in (scale, zero))
        model.graph.initializer.append(nh.from_array((q - zero) * scale, node.output[0]))
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    used = {name for node in nodes for name in node.input}
    left = [t for t in model.graph.initializer if t.name in used]
    del model.graph.initializer[:]
    model.graph.initializer.extend(left)
    return model


def fold(model, side, folder):
    """그림 크기를 못박아 모양 계산을 미리 해 둠"""
    fixed = onnx.ModelProto()
    fixed.CopyFrom(model)
    for value in fixed.graph.input:
        shape = value.type.tensor_type.shape.dim
        for dim, size in zip(shape, (1, shape[1].dim_value, side, side)):
            dim.Clear()
            dim.dim_value = size
    del fixed.graph.value_info[:]
    for value in fixed.graph.output:
        value.type.tensor_type.ClearField('shape')
    option = ort.SessionOptions()
    option.log_severity_level = 3
    option.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    option.optimized_model_filepath = str(folder / f'fold-{side}.onnx')
    (folder / f'fixed-{side}.onnx').write_bytes(fixed.SerializeToString())
    ort.InferenceSession(str(folder / f'fixed-{side}.onnx'), option, providers=['CPUExecutionProvider'])
    return onnx.load(option.optimized_model_filepath)


def pack(model, blob, seen):
    """합성곱 가중치는 채널마다 8비트로. 큰 표는 blob 에 한 번만 담고 자리만 적음"""
    graph = model.graph
    convs = [node for node in graph.node if node.op_type in ('Conv', 'ConvTranspose')]
    kind = {node.input[1]: node.op_type for node in convs}
    keep = {convs[i].input[1] for i in KEEP}
    first, same, left, extra = {}, {}, [], []

    def store(array, name):
        raw = array.tobytes()
        key = (array.dtype.str, array.shape, raw)
        if key in first:
            return first[key]
        first[key] = name
        tensor = nh.from_array(array, name)
        if len(raw) >= BIG:
            if raw not in seen:
                blob.extend(b'\0' * (-len(blob) % 16))
                seen[raw] = len(blob)
                blob.extend(raw)
            tensor.ClearField('raw_data')
            tensor.data_location = TensorProto.EXTERNAL
            for k, v in (('location', 'weights.bin'), ('offset', seen[raw]), ('length', len(raw))):
                tensor.external_data.add(key=k, value=str(v))
        left.append(tensor)
        return name

    for tensor in graph.initializer:
        w = nh.to_array(tensor)
        if tensor.name not in kind or tensor.name in keep:
            same[tensor.name] = store(w, tensor.name)
            continue
        axis = 1 if kind[tensor.name] == 'ConvTranspose' else 0
        others = tuple(i for i in range(w.ndim) if i != axis)
        scale = np.maximum(np.abs(w).max(others) / 127, 1e-12).astype(np.float32)
        q = np.round(w / np.expand_dims(scale, others)).astype(np.int8)
        extra.append(helper.make_node('DequantizeLinear', [store(q, f'{tensor.name}_q'), store(scale, f'{tensor.name}_s')], [tensor.name], axis=axis))
    nodes = list(graph.node)
    for node in nodes:
        for i, name in enumerate(node.input):
            node.input[i] = same.get(name, name)
    del graph.initializer[:], graph.node[:]
    graph.initializer.extend(left)
    graph.node.extend(extra + nodes)
    # 이름을 짧게
    short = collections.defaultdict(lambda: f'v{len(short)}')
    known = {v.name for v in (*graph.input, *graph.output)}
    name_of = lambda name: name if not name or name in known else short[name]
    for tensor in graph.initializer:
        tensor.name = name_of(tensor.name)
    for node in graph.node:
        node.name = ''
        node.input[:], node.output[:] = map(name_of, list(node.input)), map(name_of, list(node.output))
    del graph.value_info[:]
    return model


def main(source, target):
    out = Path(target)
    work = out / 'work'
    work.mkdir(parents=True, exist_ok=True)
    model = plain(onnx.load(source))
    blob, seen = bytearray(), {}
    for side in SIZES:
        graph = pack(fold(model, side, work), blob, seen).SerializeToString()
        (out / f'graph-{side}.onnx').write_bytes(graph)
        print(side, f'{len(graph) / 1e6:.2f}MB')
    (out / 'weights.bin').write_bytes(blob)
    print('weights', f'{len(blob) / 1e6:.1f}MB')


main(*sys.argv[1:3])
