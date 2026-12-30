"""문서 비교 도구의 시험 파일: python3 -I automation/diff_files.py <폴더>

<이름>_old.txt, <이름>_new.txt 를 워드·PDF·파워포인트로도 만들고, 드문 파일(암호, 변경 추적, 자동 번호, 사진 PDF …)도 만듦.
python-docx, python-pptx, pypdf, Pillow, libreoffice, pdftoppm 이 있어야 함. 한글 파일은 diff_walk.cjs 가 도구의 부품으로 만듦.
"""
import subprocess
import sys
import zipfile
from itertools import groupby
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Pt
from PIL import Image
from pptx import Presentation
from pypdf import PdfWriter

HERE = Path(sys.argv[1])
FONT = 'NanumMyeongjo'


def run(*args):
    if args[0] == 'soffice':  # 다른 시험과 함께 돌아도 서로 일을 넘기지 않게
        args = ('soffice', f'-env:UserInstallation={(HERE / ".soffice").resolve().as_uri()}', *args[1:])
    subprocess.run(args, check=True, cwd=HERE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def blank():
    doc = Document()
    style = doc.styles['Normal']
    style.font.name, style.font.size = FONT, Pt(10.5)
    style.element.rPr.rFonts.set(qn('w:eastAsia'), FONT)
    return doc


def blocks(lines):
    """줄 → (표인지, [줄, …]). 탭이 든 줄이 이어지면 표"""
    return [(is_table, list(group)) for is_table, group in groupby(lines, lambda line: '\t' in line)]


def fill(table, lines):
    for row, line in enumerate(lines):
        for col, text in enumerate(line.split('\t')):
            table.cell(row, col).text = text


def page_number(paragraph):
    for kind, text in (('begin', None), (None, 'PAGE'), ('end', None)):
        element = OxmlElement('w:fldChar' if kind else 'w:instrText')
        if kind:
            element.set(qn('w:fldCharType'), kind)
        else:
            element.text = text
        paragraph.add_run()._r.append(element)


def word(lines, path):
    doc = blank()
    if len(lines) > 60:  # 쪽마다 되풀이되는 머리말·쪽번호
        doc.sections[0].header.paragraphs[0].text = '사내 규정집 2026'
    page_number(doc.sections[0].footer.paragraphs[0])
    for is_table, group in blocks(lines):
        if is_table:
            table = doc.add_table(len(group), group[0].count('\t') + 1)
            table.style = 'Table Grid'
            fill(table, group)
            continue
        for line in group:
            paragraph = doc.add_paragraph()
            cut = len(line) // 2
            paragraph.add_run(line[:cut]).bold = True  # 서식이 다른 조각으로 나뉜 문단
            paragraph.add_run(line[cut:])
    doc.save(path)


def slides(lines, path):
    deck = Presentation()
    pages = [[]]
    for line in lines:  # 여섯 줄마다, 또 표가 끝나면 다음 장 (표가 두 장으로 갈리거나 글보다 뒤로 가지 않게)
        table = bool(pages[-1]) and '\t' in pages[-1][-1]
        if (table and '\t' not in line) or (len(pages[-1]) >= 6 and '\t' not in line):
            pages.append([])
        pages[-1].append(line)
    for title, *rest in pages:
        slide = deck.slides.add_slide(deck.slide_layouts[1])
        slide.shapes.title.text = title
        slide.placeholders[1].text = '\n'.join(line for line in rest if '\t' not in line)
        rows = [line for line in rest if '\t' in line]
        if rows:
            fill(slide.shapes.add_table(len(rows), rows[0].count('\t') + 1, Pt(40), Pt(300), Pt(600), Pt(150)).table, rows)
    deck.save(path)


def numbered(path):
    """번호를 손으로 안 적고 워드의 자동 번호로 매긴 계약서"""
    doc = blank()
    numbering = doc.part.numbering_part.element
    levels = [('decimal', '제%1조'), ('decimalEnclosedCircle', '%2'), ('ganada', '%3.')]
    body = ''.join(f'<w:lvl w:ilvl="{i}"><w:start w:val="1"/><w:numFmt w:val="{kind}"/><w:lvlText w:val="{text}"/></w:lvl>' for i, (kind, text) in enumerate(levels))
    numbering.insert(0, parse_xml(f'<w:abstractNum {nsdecls("w")} w:abstractNumId="77">{body}</w:abstractNum>'))
    numbering.append(parse_xml(f'<w:num {nsdecls("w")} w:numId="77"><w:abstractNumId w:val="77"/></w:num>'))
    for level, text in ((0, '(목적) 청소 일을 정한다.'), (0, '(횟수) 다음과 같이 한다.'), (1, '일주일에 세 번'), (1, '창문은 다음 때에'), (2, '봄'), (2, '가을'), (0, '(대금) 매월 85만 원')):
        props = doc.add_paragraph(text)._p.get_or_add_pPr()
        props.append(parse_xml(f'<w:numPr {nsdecls("w")}><w:ilvl w:val="{level}"/><w:numId w:val="77"/></w:numPr>'))
    doc.save(path)


def tracked(path):
    """변경 내용 추적이 남은 계약서와 글상자·표"""
    doc = blank()
    p = doc.add_paragraph('대금은 매월 ')._p
    mark = 'w:id="1" w:author="a" w:date="2026-01-01T00:00:00Z"'
    p.append(parse_xml(f'<w:del {nsdecls("w")} {mark}><w:r><w:delText>85만 원</w:delText></w:r></w:del>'))
    p.append(parse_xml(f'<w:ins {nsdecls("w")} {mark}><w:r><w:t>88만 원</w:t></w:r></w:ins>'))
    p.append(parse_xml(f'<w:r {nsdecls("w")}><w:t>이다.</w:t></w:r>'))
    table = doc.add_table(2, 2)
    for i, text in enumerate(('이름', '금액', '청소', '880,000원')):
        table.cell(i // 2, i % 2).text = text
    doc.save(path)


for path in sorted(HERE.glob('*_*.txt')):
    lines = path.read_text().split('\n')
    word(lines, path.with_suffix('.docx'))
    if len(lines) <= 60:
        slides(lines, path.with_suffix('.pptx'))
made = [str(p) for p in sorted(HERE.glob('*_*.docx'))]
run('soffice', '--headless', '--convert-to', 'pdf', '--outdir', '.', *made)
numbered(HERE / '자동번호.docx')
tracked(HERE / '변경추적.docx')

short = HERE / '계약_new.pdf'
for name, password in (('암호', '1234'), ('제한', '')):
    locked = PdfWriter(clone_from=short)
    locked.encrypt(password, 'owner', algorithm='AES-256')
    locked.write(HERE / f'{name}.pdf')
run('pdftoppm', '-r', '200', '-png', '-singlefile', str(short), '쪽')
Image.open(HERE / '쪽.png').convert('RGB').save(HERE / '스캔.pdf', resolution=200)
run('soffice', '--headless', '--convert-to', 'doc', '--outdir', '.', '계약_new.docx')
run('soffice', '--headless', '--convert-to', 'ppt', '--outdir', '.', '계약_new.pptx')
(HERE / '엑셀.csv').write_text('가,나\n1,2\n')
run('soffice', '--headless', '--convert-to', 'xlsx', '--outdir', '.', '엑셀.csv')
(HERE / '옛글자.txt').write_bytes((HERE / '계약_new.txt').read_text().encode('cp949'))
(HERE / '유니코드.txt').write_bytes((HERE / '계약_new.txt').read_text().encode('utf-16'))
(HERE / '빈파일.docx').write_bytes(b'')
(HERE / '깨짐.docx').write_bytes((HERE / '계약_new.docx').read_bytes()[:9000])
(HERE / '깨짐.pdf').write_bytes(short.read_bytes()[:3000])
(HERE / '글없음.txt').write_text('\n \n')
(HERE / '이름만.hwp').write_bytes((HERE / '계약_new.docx').read_bytes())
(HERE / '확장자없음').write_bytes(short.read_bytes())
with zipfile.ZipFile(HERE / '묶음.zip', 'w') as pack:
    pack.write(HERE / '계약_new.txt', 'a.txt')
