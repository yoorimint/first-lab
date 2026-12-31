#!/usr/bin/env python3
"""기타·우쿨렐레 운지표(tools/chord/js/shapes-data.js)를 공개 자료 @tombatossals/chords-db (MIT) 에서 뽑는다.
쓰는 법: npm i @tombatossals/chords-db 한 폴더에서  python3 -I make_chord_shapes.py <그 폴더>/node_modules/@tombatossals/chords-db/lib
한 칸: '시작 플랫:줄마다 누를 곳(x 안 침, 0 그냥 침):손가락:한꺼번에 누르는 플랫(없으면 0)'
공개 자료에 틀린 운지가 섞여 있어(Db aug, Bm(add9) 등) 줄마다 나는 음을 셈해, 그 코드의 음만 나는 첫 번째 운지를 쓴다.
빗금 코드(G/B)는 자료에 몇 개 없어 기타 것은 찾아서 만든다: 가장 낮은 줄이 낮은음이고 잡기 쉬운 것."""
import itertools
import json
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parent.parent / 'wordpress/themes/first-lab/tools/chord/js/shapes-data.js'
KINDS = {'': 'major', 'm': 'minor', '7': '7', 'm7': 'm7', 'maj7': 'maj7', 'mM7': 'mmaj7', 'sus4': 'sus4', 'sus2': 'sus2', '7sus4': '7sus4', '6': '6', 'm6': 'm6', '69': '69',
         '9': '9', 'm9': 'm9', 'maj9': 'maj9', 'add9': 'add9', 'madd9': 'madd9', 'dim': 'dim', 'dim7': 'dim7', 'm7b5': 'm7b5', 'aug': 'aug', 'aug7': 'aug7', '7b5': '7b5', '7b9': '7b9', '7#9': '7#9',
         '11': '11', 'm11': 'm11', '13': '13', 'maj13': 'maj13', '9b5': '9b5'}
PITCH = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}
OPEN = {'guitar': [4, 9, 2, 7, 11, 4], 'ukulele': [7, 0, 4, 9]}
# 꼬리 → (꼭 나야 하는 음, 나도 되는 음). 뿌리에서 센 반음
NOTES = {'': ({0, 4}, {7}), 'm': ({0, 3}, {7}), '7': ({4, 10}, {0, 7}), 'm7': ({3, 10}, {0, 7}), 'maj7': ({4, 11}, {0, 7}), 'mM7': ({3, 11}, {0, 7}), 'sus4': ({0, 5}, {7}), 'sus2': ({0, 2}, {7}),
         '7sus4': ({5, 10}, {0, 7}), '6': ({4, 9}, {0, 7}), 'm6': ({3, 9}, {0, 7}), '69': ({4, 9, 2}, {0, 7}), '9': ({4, 10, 2}, {0, 7}), 'm9': ({3, 10, 2}, {0, 7}), 'maj9': ({4, 11, 2}, {0, 7}),
         'add9': ({0, 4, 2}, {7}), 'madd9': ({0, 3, 2}, {7}), 'dim': ({0, 3, 6}, set()), 'dim7': ({0, 3, 6, 9}, set()), 'm7b5': ({3, 6, 10}, {0}), 'aug': ({0, 4, 8}, set()), 'aug7': ({4, 8, 10}, {0}),
         '7b5': ({4, 6, 10}, {0}), '7b9': ({4, 10, 1}, {0, 7}), '7#9': ({4, 10, 3}, {0, 7}), '11': ({10, 5}, {0, 2, 4, 7}), 'm11': ({3, 10, 5}, {0, 2, 7}), '13': ({4, 10, 9}, {0, 2, 5, 7}),
         'maj13': ({4, 11, 9}, {0, 2, 5, 6, 7}), '9b5': ({4, 6, 10, 2}, {0})}


def fits(position, strings, root, kind, bass=None):
    """줄마다 나는 음이 그 코드의 것인지. 빗금 코드는 가장 낮은 줄이 낮은음이어야 함"""
    if kind not in NOTES:
        return False
    must, may = NOTES[kind]
    heard = [(open_ + (f and f + position['baseFret'] - 1) - root) % 12 for open_, f in zip(strings, position['frets']) if f >= 0]
    low = set() if bass is None else {(bass - root) % 12}
    return must <= set(heard) | low and set(heard) <= must | may | low and (bass is None or heard[0] in low)


SLASHED = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'add9']


def hands(frets):
    """누르는 손가락 → (손가락 번호들, 한꺼번에 누르는 플랫) 또는 None. 네 손가락을 넘으면 가장 낮은 플랫을 검지로 한꺼번에"""
    pressed = sorted((f, i) for i, f in enumerate(frets) if f > 0)
    if not pressed:
        return [0] * len(frets), 0
    low = pressed[0][0]
    flat = [i for f, i in pressed if f == low]
    bar = 0
    top = max(i for i, f in enumerate(frets) if f >= 0)
    side = len(pressed) > 3 and flat[-1] == top and flat == list(range(flat[0], top + 1))  # 맨 아래 두세 줄을 검지로 (F 의 1·2번 줄)
    if len(flat) > 1 and (side or len(pressed) > 4) and all(f > 0 for f in frets[flat[0]:top + 1]):
        bar = low
    rest = [(f, i) for f, i in pressed if not (bar and f == low)]
    if len(rest) + bool(bar) > 4:
        return None
    fingers = [0] * len(frets)
    for i in flat if bar else []:
        fingers[i] = 1
    last = 1 if bar else 0
    for n, (f, i) in enumerate(rest):
        last = min(max(last + 1, f - low + 1), 4 - (len(rest) - n - 1))
        fingers[i] = last
    return fingers, bar


def effort(frets, fingers, bar):
    """잡기 어려운 정도"""
    pressed = [f for f in frets if f > 0]
    low = next(i for i, f in enumerate(frets) if f >= 0)
    inside = frets[low:].count(-1)
    span = max(pressed) - min(pressed) if pressed else 0
    wide = fingers.count(1)
    return (len(pressed) * 0.3 + (0 if not bar else 0.4 if wide < 4 else 1.6) + inside * 0.9 + (0.35 if frets[-1] < 0 else 0) + max(0, 5 - sum(f >= 0 for f in frets)) * 0.8
            + max(0, span - 1) * 0.5 + max(0, max(pressed, default=0) - 3) * 0.35 + (0.8 if 0 in frets and max(frets) > 4 else 0) + low * 0.1)


def slashed(strings, root, kind, bass):
    """가장 쉬운 빗금 코드 운지"""
    best = None
    tones = set().union(*NOTES[kind]) | {(bass - root) % 12}
    for low in range(3):
        for start in range(0, 8):
            first = [f for f in ([0] if start == 0 else range(start, start + 4)) if (strings[low] + f) % 12 == bass]
            window = range(max(1, start), max(1, start) + 4)
            choices = [[-1] + [f for f in (0, *window) if (o + f - root) % 12 in tones] for o in strings[low + 1:]]
            for f0 in first:
                for more in itertools.product(*choices):
                    frets = [-1] * low + [f0, *more]
                    pressed = [f for f in frets if f > 0]
                    if len(frets) - frets.count(-1) < 4 or frets[low:].count(-1) > 1 or len(pressed) > 6 or (pressed and max(pressed) - min(pressed) > 3):
                        continue
                    if not fits({'baseFret': 1, 'frets': frets}, strings, root, kind, bass):
                        continue
                    hand = hands(frets)
                    if hand is None:
                        continue
                    cost = effort(frets, *hand)
                    if best is None or cost < best[0] - 1e-9:
                        best = (cost, frets, *hand)
    if best is None:
        return None
    _, frets, fingers, bar = best
    base = min(f for f in frets if f > 0) if max(frets) > 4 else 1
    down = [f if f <= 0 else f - base + 1 for f in frets]
    return None if base > 1 and 0 in frets and max(down) > 5 else packed({'baseFret': base, 'frets': down, 'fingers': fingers, 'barres': [bar - base + 1] if bar else []})


def packed(position):
    bar = (position['barres'] or [0])[0]
    under = [i for i, f in enumerate(position['frets']) if bar and f >= bar]
    if under and any(0 <= f < bar for f in position['frets'][under[0]:under[-1] + 1]):
        bar = 0  # 막대 안쪽에 더 낮은 플랫이나 그냥 치는 줄이 있으면 막대가 아님 (우쿨렐레 Dm7)
    frets = ''.join('x' if f < 0 else str(f) for f in position['frets'])
    fingers = position['fingers']
    down = sorted((f, i) for i, f in enumerate(position['frets']) if f > 0)
    used = [fingers[i] for _, i in down]
    if not bar and len(set(used)) < len(used) <= 4:  # 막대가 아닌데 한 손가락이 두 번이면 낮은 칸부터 한 손가락씩
        fingers = [0] * len(fingers)
        for n, (_, i) in enumerate(down, 1):
            fingers[i] = n
    return f"{position['baseFret']}:{frets}:{''.join(map(str, fingers))}:{bar}"


def table(source, strings):
    """{ 꼬리: [C, C#, … B 의 운지] }, 기타는 빗금 코드도 { '꼬리/음 번호': {뿌리: 운지} }"""
    plain, slash = {}, {}
    for name, chords in source['chords'].items():
        root = PITCH[name.replace('sharp', '#')]
        by = {c['suffix']: c['positions'] for c in chords}
        for kind, suffix in KINDS.items():
            good = [p for p in by.get(suffix, []) if fits(p, strings, root, kind)]
            if good:
                plain.setdefault(kind, [''] * 12)[root] = packed(good[0])
    if len(strings) == 6:
        for kind, bass, root in itertools.product(SLASHED, range(12), range(12)):
            found = bass != root and slashed(strings, root, kind, bass)
            if found:
                slash.setdefault(f'{kind}/{bass}', {})[root] = found
    return {'plain': plain, 'slash': slash}


if __name__ == '__main__':
    lib = pathlib.Path(sys.argv[1])
    shapes = {name: table(json.loads((lib / f'{name}.json').read_text()), OPEN[name]) for name in ('guitar', 'ukulele')}
    OUT.write_text('// automation/make_chord_shapes.py 가 만든 파일. 손으로 고치지 않음 (자료: @tombatossals/chords-db, MIT, LICENSE-chords-db.txt)\n'
                   f'export const SHAPES = {json.dumps(shapes, separators=(",", ":"))};\n')
    for name, one in shapes.items():
        empty = [f'{k}{i}' for k, row in one['plain'].items() for i, v in enumerate(row) if not v]
        print(name, len(one['plain']), '가지,', '빗금', sum(map(len, one['slash'].values())), '빈 칸', len(empty), empty[:30])
