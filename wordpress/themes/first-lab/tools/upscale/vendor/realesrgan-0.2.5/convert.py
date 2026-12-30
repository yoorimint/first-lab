# Real-ESRGAN 의 작은 모델(.pth) → 브라우저용 ONNX. 가중치는 fp16 으로 담고 계산은 fp32 (fp16 을 모르는 그래픽 칩도 되게)
# 쓰는 법: python -I convert.py <받은 .pth 폴더> <넣을 폴더>   (torch, onnx, numpy 필요)
#   realesr-general-x4v3.pth, realesr-general-wdn-x4v3.pth, realesr-animevideov3.pth: github.com/xinntao/Real-ESRGAN 의 v0.2.5.0
import gzip
import io
import sys

import numpy as np
import onnx
import torch
from onnx import TensorProto, helper, numpy_helper
from torch import nn
from torch.nn import functional as F

SOURCE, TARGET = sys.argv[1:3]
SCALE = 4


class Compact(nn.Module):
    """SRVGGNetCompact: 3×3 합성곱을 여러 겹 지나 4배로 펴고, 그냥 키운 원본을 더함"""

    def __init__(self, layers, width=64):
        super().__init__()
        body = [nn.Conv2d(3, width, 3, 1, 1), nn.PReLU(width)]
        for _ in range(layers):
            body += [nn.Conv2d(width, width, 3, 1, 1), nn.PReLU(width)]
        self.body = nn.ModuleList([*body, nn.Conv2d(width, 3 * SCALE * SCALE, 3, 1, 1)])

    def forward(self, x):
        y = x
        for layer in self.body:
            y = layer(y)
        return F.pixel_shuffle(y, SCALE) + F.interpolate(x, scale_factor=SCALE, mode='nearest')


def weights(name):
    return torch.load(f'{SOURCE}/{name}.pth', weights_only=True, map_location='cpu')['params']


def halve(model):
    """가중치를 fp16 으로 담고, 쓰기 전에 fp32 로 되돌리는 마디를 붙임"""
    kept, casts = [], []
    for item in model.graph.initializer:
        if item.data_type != TensorProto.FLOAT or np.prod(item.dims) < 64:
            kept.append(item)
            continue
        kept.append(numpy_helper.from_array(numpy_helper.to_array(item).astype(np.float16), f'{item.name}_half'))
        casts.append(helper.make_node('Cast', [f'{item.name}_half'], [item.name], to=TensorProto.FLOAT))
    nodes = [*casts, *model.graph.node]
    del model.graph.initializer[:], model.graph.node[:]
    model.graph.initializer.extend(kept)
    model.graph.node.extend(nodes)
    onnx.checker.check_model(model)
    return model


def save(name, layers, params):
    net = Compact(layers)
    net.load_state_dict(params)
    raw = io.BytesIO()
    torch.onnx.export(net.eval(), torch.rand(1, 3, 64, 64), raw, input_names=['x'], output_names=['y'], opset_version=17, dynamo=False,
                      dynamic_axes={'x': {2: 'h', 3: 'w'}, 'y': {2: 'H', 3: 'W'}})
    data = halve(onnx.load_from_string(raw.getvalue())).SerializeToString()
    with open(f'{TARGET}/{name}.onnx.gz.bin', 'wb') as out:
        out.write(gzip.compress(data, 9, mtime=0))
    print(name, len(data))


strong, soft = weights('realesr-general-x4v3'), weights('realesr-general-wdn-x4v3')
save('photo', 32, {k: (strong[k] + soft[k]) / 2 for k in strong})  # 원저자가 쓰는 가운데 세기 (-dn 0.5)
save('drawing', 16, weights('realesr-animevideov3'))
