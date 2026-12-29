"""견적서·거래명세서 엑셀 양식 만들기 → wordpress/themes/first-lab/tools/documents/files/*.xlsx

양식을 고칠 때만 손으로 돌린다: python3 automation/make_document_forms.py
계산 방식은 화면 도구(tools/documents/js/calc.js)와 같다: 줄마다 계산, 세액 1원 미만 버림, 포함 단가는 11분의 10 이 공급가액.
"""
from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(__file__).resolve().parent.parent / "wordpress/themes/first-lab/tools/documents/files"
ROWS = 15                                   # 품목 줄 수
FIRST = 12                                  # 품목 첫 줄
LAST = FIRST + ROWS - 1
VAT_CELL = "$G$9"
WON = '#,##0;[Red]-#,##0'
DATE = 'yyyy"년" m"월" d"일"'
WIDTHS = {"A": 11, "B": 24, "C": 12, "D": 9, "E": 13, "F": 14, "G": 13, "H": 14}
COLORS = {"black": "1B1B1D", "blue": "1746B8", "red": "C4281C"}


class Sheet:
    """한 장짜리 A4 양식. label·value 로 칸을 채우고 테두리는 한꺼번에."""

    def __init__(self, ws, ink: str):
        self.ws, self.ink = ws, COLORS[ink]
        side = Side(style="thin", color=self.ink)
        self.border = Border(left=side, right=side, top=side, bottom=side)
        self.tint = PatternFill("solid", fgColor={"black": "EFEFF1", "blue": "E8EDF8", "red": "FAEAE8"}[ink])
        for col, width in WIDTHS.items():
            ws.column_dimensions[col].width = width
        for row in range(1, LAST + 8):
            ws.row_dimensions[row].height = 27
        ws.sheet_view.showGridLines = False
        ws.page_setup.paperSize, ws.page_setup.orientation = ws.PAPERSIZE_A4, "portrait"
        ws.page_setup.fitToWidth = ws.page_setup.fitToHeight = 1
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.print_options.horizontalCentered = True
        ws.page_margins.left = ws.page_margins.right = 0.4
        ws.page_margins.top = ws.page_margins.bottom = 0.5

    def put(self, area: str, value=None, *, align="left", bold=False, size=10, fmt=None, box=True, tint=False, color=None):
        first = area.split(":")[0]
        if ":" in area:
            self.ws.merge_cells(area)
        cells = [c for row in self.ws[area] for c in row] if ":" in area else [self.ws[area]]
        for cell in cells:
            if box:
                cell.border = self.border
            if tint:
                cell.fill = self.tint
        cell = self.ws[first]
        cell.value = value
        cell.font = Font(name="맑은 고딕", size=size, bold=bold, color=color or (self.ink if tint else "1B1B1D"))
        cell.alignment = Alignment(horizontal=align, vertical="center", wrap_text=True, indent=0 if align == "center" or tint else 1)
        if fmt:
            cell.number_format = fmt
        return cell

    def label(self, area: str, text: str):
        self.put(area, text, align="center", tint=True, bold=True)


def supply_formula(r: int) -> str:
    gross = f"ROUND(D{r}*E{r},0)"
    return f'=IF(OR(D{r}="",E{r}=""),"",IF({VAT_CELL}="부가세 포함",ROUND({gross}*10/11,0),{gross}))'


def tax_formula(r: int) -> str:
    return (f'=IF(F{r}="","",IF({VAT_CELL}="부가세 별도",ROUNDDOWN(F{r}/10,0),'
            f'IF({VAT_CELL}="부가세 포함",ROUND(D{r}*E{r},0)-F{r},0)))')


def hangul_formula(cell: str) -> str:
    """187000 → '일금 일십팔만칠천원정'. 표시 형식([DBNum4])은 엑셀에서만 되어 어디서나 되는 수식으로 (천억 단위까지)."""
    digits = f'TEXT({cell},"{"0" * 12}")'
    parts = []
    for i in range(12):
        one = f"MID({digits},{i + 1},1)"
        unit = ("천", "백", "십", "")[i % 4]
        parts.append(f'IF({one}="0","",MID("일이삼사오육칠팔구",VALUE({one}),1)&"{unit}")')
        if i in (3, 7):
            parts.append(f'IF(MID({digits},{i - 2},4)="0000","","{"억" if i == 3 else "만"}")')
    return f'=IF({cell}<=0,"","일금 "&{"&".join(parts)}&"원정")'


def fill(ws, *, kind: str, ink: str, copy_label: str = "", source: str = "") -> None:
    """kind: quote|statement. source 가 있으면 그 시트의 값을 그대로 옮겨 보여 주는 시트 (공급자용)."""
    s = Sheet(ws, ink)
    quote = kind == "quote"

    def value(cell: str, default=None):
        return f"=IF('{source}'!{cell}=\"\",\"\",'{source}'!{cell})" if source else default

    s.put("A1:H2", "견 적 서" if quote else "거 래 명 세 서", align="center", bold=True, size=24, box=False, color=s.ink)
    s.put("A3:H3", copy_label, align="center", box=False, color=s.ink)

    # 왼쪽: 받는 곳
    s.label("A4", "받는 곳"); s.put("B4:C4", value("B4"), bold=True, size=12)
    s.label("A5", "견적일" if quote else "거래일"); s.put("B5:C5", value("B5"), fmt=DATE)
    s.label("A6", "번호"); s.put("B6:C6", value("B6"))
    s.label("A7", "유효기간" if quote else "연락처"); s.put("B7:C7", value("B7", '=IF(B5="","",B5+14)' if quote else None), fmt=DATE + '"까지"' if quote else None)
    s.label("A8", "담당자" if quote else "주소"); s.put("B8:C8", value("B8"))

    # 오른쪽: 공급자
    rows = [("등록번호", "E4:H4"), ("상호", "E5:F5"), ("주소", "E6:H6"), ("업태", "E7:F7"), ("전화", "E8:H8")]
    for text, area in rows:
        first = area.split(":")[0]
        s.label(f"D{first[1:]}", text)
        s.put(area, value(first), bold=text in ("등록번호", "상호"), align="center" if text == "등록번호" else "left")
    s.label("G5", "대표자"); s.put("H5", value("H5"))
    s.label("G7", "종목"); s.put("H7", value("H7"))

    # 합계 금액
    s.label("A9", "합계금액")
    s.put("B9:D9", hangul_formula("$E$9"), bold=True, size=11)
    s.put("E9:F9", f"=F{LAST + 1}+G{LAST + 1}", bold=True, size=13, fmt='"₩"#,##0', align="right")
    s.put("G9:H9", value("G9", "부가세 별도"), align="center", bold=True)
    if not source:
        modes = DataValidation(type="list", formula1='"부가세 별도,부가세 포함,부가세 없음"', allow_blank=False)
        ws.add_data_validation(modes)
        modes.add("G9")
        s.put("A10:H10", "G9 칸을 눌러 부가세 별도·포함·없음을 고르세요. 할인은 단가를 마이너스로 적으면 돼요. (이 줄은 지워도 돼요)", box=False, size=9, color="6B7280")

    # 품목
    heads = ["번호" if quote else "월일", "품목", "규격", "수량", "단가", "공급가액", "세액", "비고"]
    for col, text in zip("ABCDEFGH", heads):
        s.label(f"{col}{FIRST - 1}", text)
    for r in range(FIRST, LAST + 1):
        s.put(f"A{r}", f'=IF(B{r}="","",ROW()-{FIRST - 1})' if quote else value(f"A{r}"), align="center", fmt=None if quote else 'm"/"d')
        for col, align, fmt in (("B", "left", None), ("C", "center", None), ("D", "right", None), ("E", "right", WON)):
            s.put(f"{col}{r}", value(f"{col}{r}"), align=align, fmt=fmt)
        s.put(f"F{r}", supply_formula(r), align="right", fmt=WON)
        s.put(f"G{r}", tax_formula(r), align="right", fmt=WON)
        s.put(f"H{r}", value(f"H{r}"))
    total = LAST + 1
    s.label(f"A{total}:E{total}", "합 계")
    for col in "FG":
        s.put(f"{col}{total}", f"=SUM({col}{FIRST}:{col}{LAST})", bold=True, align="right", fmt=WON)
    s.put(f"H{total}")

    # 아래 조건
    if quote:
        for i, text in enumerate(("납기", "결제조건", "입금계좌", "비고")):
            r = total + 1 + i
            s.label(f"A{r}", text); s.put(f"B{r}:H{r}", value(f"B{r}"))
    else:
        r = total + 1
        s.label(f"A{r}", "전미수금"); s.put(f"B{r}", value(f"B{r}"), align="right", fmt=WON)
        s.label(f"C{r}", "입금액"); s.put(f"D{r}:E{r}", value(f"D{r}"), align="right", fmt=WON)
        s.label(f"F{r}", "미수잔액"); s.put(f"G{r}:H{r}", f'=IF(AND(B{r}="",D{r}=""),"",F{total}+G{total}+N(B{r})-N(D{r}))', bold=True, align="right", fmt=WON)
        s.label(f"A{r + 1}", "입금계좌"); s.put(f"B{r + 1}:E{r + 1}", value(f"B{r + 1}"))
        s.label(f"F{r + 1}", "인수자"); s.put(f"G{r + 1}:H{r + 1}", "(인)", align="right")
        s.label(f"A{r + 2}", "비고"); s.put(f"B{r + 2}:H{r + 2}", value(f"B{r + 2}"))
    ws.print_area = f"A1:H{total + 4}"


def build() -> dict[str, Workbook]:
    quote = Workbook()
    quote.active.title = "견적서"
    fill(quote.active, kind="quote", ink="black")

    statement = Workbook()
    first = statement.active
    first.title = "공급받는자용"
    fill(first, kind="statement", ink="blue", copy_label="(공급받는자 보관용)")
    fill(statement.create_sheet("공급자용"), kind="statement", ink="red", copy_label="(공급자 보관용)", source="공급받는자용")
    for book in (quote, statement):
        book.properties.creator = "퍼스트랩"
    return {"estimate-form.xlsx": quote, "statement-form.xlsx": statement}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, book in build().items():
        book.save(OUT / name)
        print(OUT / name)
