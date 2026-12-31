#!/usr/bin/env python3
"""기타·우쿨렐레 운지표(tools/chord/js/shapes-data.js)를 공개 자료 @tombatossals/chords-db (MIT) 에서 뽑는다.
쓰는 법: npm i @tombatossals/chords-db 한 폴더에서  python3 -I make_chord_shapes.py <그 폴더>/node_modules/@tombatossals/chords-db/lib
한 칸: '시작 플랫:줄마다 누를 곳(x 안 침, 0 그냥 침):손가락:한꺼번에 누르는 플랫(없으면 0)'"""
import json
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parent.parent / 'wordpress/themes/first-lab/tools/chord/js/shapes-data.js'
KINDS = {'': 'major', 'm': 'minor', '7': '7', 'm7': 'm7', 'maj7': 'maj7', 'mM7': 'mmaj7', 'sus4': 'sus4', 'sus2': 'sus2', '7sus4': '7sus4', '6': '6', 'm6': 'm6', '69': '69',
         '9': '9', 'm9': 'm9', 'maj9': 'maj9', 'add9': 'add9', 'madd9': 'madd9', 'dim': 'dim', 'dim7': 'dim7', 'm7b5': 'm7b5', 'aug': 'aug', 'aug7': 'aug7', '7b5': '7b5', '7b9': '7b9', '7#9': '7#9',
         '11': '11', 'm11': 'm11', '13': '13', 'maj13': 'maj13', '9b5': '9b5'}
PITCH = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def packed(position):
    frets = ''.join('x' if f < 0 else str(f) for f in position['frets'])
    return f"{position['baseFret']}:{frets}:{''.join(map(str, position['fingers']))}:{(position['barres'] or [0])[0]}"


def table(source):
    """{ 꼬리: [C, C#, … B 의 운지] }, 기타는 '/낮은음' 도 { '꼬리/음 번호': {뿌리: 운지} }"""
    plain, slash = {}, {}
    for name, chords in source['chords'].items():
        root = PITCH[name.replace('sharp', '#')]
        by = {c['suffix']: c['positions'] for c in chords}
        for kind, suffix in KINDS.items():
            if by.get(suffix):
                plain.setdefault(kind, [''] * 12)[root] = packed(by[suffix][0])
        for suffix, positions in by.items():
            if '/' in suffix and positions:
                tail, bass = suffix.split('/')
                slash.setdefault(f'{tail}/{PITCH[bass]}', {})[root] = packed(positions[0])
    return {'plain': plain, 'slash': slash}


if __name__ == '__main__':
    lib = pathlib.Path(sys.argv[1])
    shapes = {name: table(json.loads((lib / f'{name}.json').read_text())) for name in ('guitar', 'ukulele')}
    OUT.write_text('// automation/make_chord_shapes.py 가 만든 파일. 손으로 고치지 않음 (자료: @tombatossals/chords-db, MIT, LICENSE-chords-db.txt)\n'
                   f'export const SHAPES = {json.dumps(shapes, separators=(",", ":"))};\n')
    for name, one in shapes.items():
        empty = [f'{k}{i}' for k, row in one['plain'].items() for i, v in enumerate(row) if not v]
        print(name, len(one['plain']), '가지,', '빗금', sum(map(len, one['slash'].values())), '빈 칸', empty[:10])
