"""SCNet 가중치 → scnet.c 가 읽는 순서의 8비트 파일 (weights.gz.bin). 필요한 것: torch, numpy
python export.py <scnet_checkpoint_musdb18.ckpt>  (github.com/ZFTurbo/Music-Source-Separation-Training 의 v1.0.6 배포 파일)
"""
import gzip
import sys
from pathlib import Path

import numpy as np
import torch

VOICE = slice(12, 16)  # 모델은 북·베이스·나머지·목소리를 내놓음. 목소리만 씀
state = torch.load(sys.argv[1], map_location="cpu", weights_only=True)
for key in ("state", "state_dict", "best_state"):
    state = state.get(key, state)
out = bytearray()


def numbers(x):
    out.extend(x.contiguous().numpy().astype("<f4").tobytes())


def matrix(x, bias=None):
    """x: [넣는 채널][나오는 채널]. 나오는 채널마다 크기 하나 + 8비트 정수"""
    x = x.numpy()
    scale = np.abs(x).max(0) / 127 + 1e-12
    whole = np.round(x / scale).astype(np.int8)
    out.extend(scale.astype("<f4").tobytes() + whole.tobytes() + b"\0" * (-whole.size % 4))
    if bias is not None:
        numbers(bias)


def norm(name):
    numbers(state[f"{name}.weight"])
    numbers(state[f"{name}.bias"])


def linear(name):
    matrix(state[f"{name}.weight"].flatten(2).permute(2, 1, 0).flatten(0, 1), state[f"{name}.bias"])


def square(weight, bias):
    """3x3: 주파수 세 줄로 나눔"""
    for f in range(3):
        matrix(weight[:, :, f].permute(2, 1, 0).flatten(0, 1), bias if f == 2 else None)


def comb(weight, bias):
    """주파수로만 보는 합성곱: [넣는][나오는][칸]"""
    for i in range(weight.shape[2]):
        matrix(weight[:, :, i], bias if i == weight.shape[2] - 1 else None)


for d in range(3):
    at = f"encoder.{d}"
    for b in range(3):
        name = f"{at}.SDlayer.convs.{b}"
        comb(state[f"{name}.weight"][..., 0].permute(1, 0, 2), state[f"{name}.bias"])
    for b, depth in enumerate((3, 2, 1)):
        for i in range(depth):
            name = f"{at}.conv_modules.{b}.layers.{i}"
            norm(f"{name}.0")
            linear(f"{name}.1")
            numbers(state[f"{name}.3.weight"][:, 0].T)
            numbers(state[f"{name}.3.bias"])
            norm(f"{name}.4")
            linear(f"{name}.6")
    square(state[f"{at}.globalconv.weight"], state[f"{at}.globalconv.bias"])

for layer in range(6):
    for way in range(2):  # 주파수로, 시간으로
        at = f"separation_net.dp_modules.{layer}"
        norm(f"{at}.norm_layers.{way}")
        for back in ("", "_reverse"):
            part = {k: state[f"{at}.lstm_layers.{way}.{k}_l0{back}"] for k in ("weight_ih", "weight_hh", "bias_ih", "bias_hh")}
            matrix(part["weight_ih"].T, part["bias_ih"] + part["bias_hh"])
            matrix(part["weight_hh"].T)
        weight, bias = state[f"{at}.linear_layers.{way}.weight"].T, state[f"{at}.linear_layers.{way}.bias"]
        half = weight.shape[0] // 2
        matrix(weight[:half])
        matrix(weight[half:], bias)

for d in range(3):
    weight = state[f"decoder.{d}.0.conv.weight"]
    half = weight.shape[1] // 2  # 같은 그림을 두 번 넣는 층이라 합쳐도 같음
    square(weight[:, :half] + weight[:, half:], state[f"decoder.{d}.0.conv.bias"])
    for b in range(3):
        name = f"decoder.{d}.1.convtrs.{b}"
        weight, bias = state[f"{name}.weight"][..., 0], state[f"{name}.bias"]
        comb(*((weight[:, VOICE], bias[VOICE]) if d == 2 else (weight, bias)))

to = Path(__file__).with_name("weights.gz.bin")
to.write_bytes(gzip.compress(bytes(out), 9, mtime=0))
print(len(out), to.stat().st_size)
