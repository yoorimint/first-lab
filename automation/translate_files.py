"""문서 번역 검사에 쓰는 드문 파일을 만듦: python3 automation/translate_files.py <폴더> (python-docx·openpyxl·python-pptx·pypdf·reportlab·soffice 필요)"""
import sys
import docx, pptx, openpyxl, subprocess, os, random
from docx.shared import Pt, Cm
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import PatternFill
from pypdf import PdfWriter
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas

os.makedirs(sys.argv[1], exist_ok=True)
os.chdir(sys.argv[1])
d=docx.Document(); s=d.sections[0]; s.page_width=Cm(21); s.page_height=Cm(29.7); d.styles['Normal'].font.name='Liberation Sans'; d.styles['Normal'].font.size=Pt(11)
t=d.add_heading('MistAir 200 Humidifier',0); d.add_paragraph('Quick Start Guide')
d.add_heading('Before you begin',1); d.add_paragraph('Thank you for choosing the MistAir 200. Please read this guide carefully and keep it for future reference. The humidifier adds moisture to dry indoor air and works best in rooms of up to 20 square meters.')
d.add_heading('Safety instructions',1)
for x in ['Do not immerse the product in water. Water inside the product may cause electric shock.','Unplug the power cord before you clean or refill the tank.','Keep the product out of reach of children and pets.','Use only clean tap water. Do not add oils or detergents to the tank.']: d.add_paragraph(x,style='List Bullet')
d.add_heading('Specifications',1); r=[['Item','Details'],['Tank capacity','2.5 liters'],['Running time','Up to 12 hours on the low setting'],['Power consumption','25 W'],['Weight','1.8 kg (without water)']]
t=d.add_table(len(r),2); t.style='Light Grid Accent 1'
for i,a in enumerate(r):
    for j,v in enumerate(a): t.cell(i,j).text=v
d.add_heading('Warranty',1); p=d.add_paragraph('This product is covered by a '); q=p.add_run('one-year limited warranty'); q.bold=True; p.add_run(' from the date of purchase. The warranty does not cover damage caused by misuse, accidents, or unauthorized repairs.')
d.save('manual.docx')
EN='Please check the package before you sign the delivery note.'
# 워드: 글상자·각주·합친 칸·표 속 표·링크·탭·변경 추적·빈 문단·굵은 낱말
d=docx.Document(); d.add_heading('Delivery instructions',1); p=d.add_paragraph('Call the '); p.add_run('warehouse manager').bold=True; p.add_run(' at least '); r=p.add_run('two hours'); r.italic=True; r.bold=True; p.add_run(' before arrival.')
t=d.add_table(3,3); t.style='Table Grid'; a=t.cell(0,0).merge(t.cell(0,2)); a.text='Contact list for all branches'; t.cell(1,0).text='Seoul office'; t.cell(1,1).text='02-123-4567'; t.cell(1,2).text='Open every day'; inner=t.cell(2,0).add_table(1,2); inner.cell(0,0).text='Nested cell text'; inner.cell(0,1).text='Second nested cell'
p=d.add_paragraph('Name:\tJohn Smith\tDate:\tJanuary 5, 2027'); d.add_paragraph(''); d.add_paragraph('Line one is short.').add_run().add_break(); d.paragraphs[-1].add_run('Line two follows it.')
p=d.add_paragraph('The price was '); ins=OxmlElement('w:ins'); ins.set(qn('w:id'),'9'); ins.set(qn('w:author'),'A'); r=OxmlElement('w:r'); tx=OxmlElement('w:t'); tx.text='recently changed'; r.append(tx); ins.append(r); p._p.append(ins); p.add_run(' by the seller.')
de=OxmlElement('w:del'); de.set(qn('w:id'),'10'); de.set(qn('w:author'),'A'); r=OxmlElement('w:r'); tx=OxmlElement('w:delText'); tx.text='deleted words'; r.append(tx); de.append(r); p._p.append(de)
s=d.sections[0]; s.different_first_page_header_footer=True; s.first_page_header.paragraphs[0].text='First page header text'; s.header.paragraphs[0].text='Other page header text'; s.footer.paragraphs[0].text='Thank you for your business'
d.add_page_break(); d.add_paragraph(EN,style='List Number'); d.add_paragraph('ALL SALES ARE FINAL. NO REFUNDS WITHOUT A RECEIPT.',style='Quote'); d.save('rare.docx')
d=docx.Document(); d.add_paragraph('안내문입니다.'); d.save('korean.docx'); docx.Document().save('blank.docx')
d=docx.Document(); [d.add_paragraph(f'Paragraph {i}: '+' '.join(random.Random(i).choices('the customer may return any product within thirty days after purchase if it is damaged or does not work as described'.split(),k=30))+'.') for i in range(400)]; d.save('long.docx')
d=docx.Document(); d.add_paragraph('ご使用の前に、この説明書をよくお読みください。'); d.add_paragraph('水に濡らさないでください。故障の原因になります。'); t=d.add_table(2,2); t.cell(0,0).text='品名'; t.cell(0,1).text='数量'; t.cell(1,0).text='加湿器'; t.cell(1,1).text='2'; d.save('ja.docx')
d=docx.Document(); d.add_paragraph('請在使用前仔細閱讀本說明書。'); d.add_paragraph('產品如有損壞，請聯繫客服。'); d.save('tw.docx')
d=docx.Document(); d.add_paragraph('使用前请仔细阅读本说明书。请勿将本产品放在潮湿的地方。'); d.save('cn.docx')
# 엑셀: 합친 칸·수식이 찾는 말·목록·조건부 서식·여러 장·긴 글·날짜
w=openpyxl.Workbook(); s=w.active; s.title='Order List'; s.merge_cells('A1:D1'); s['A1']='Purchase order for spring season'; s.append(['Item','Status','Qty','Price'])
for i in range(3,9): s.append([['Leather bag','Cotton shirt','Running shoes'][i%3],['Done','Pending'][i%2],i,i*10.5])
s['C10']='=SUM(C3:C8)'; s['D10']='=SUMIF(B3:B8,"Done",D3:D8)'; s['A12']='="Total: "&C10'; s['A13']=EN; s['A13'].hyperlink='https://example.com'
v=DataValidation(type='list',formula1='"Done,Pending"'); s.add_data_validation(v); v.add('B3:B8'); s.conditional_formatting.add('B3:B8',CellIsRule(operator='equal',formula=['"Done"'],fill=PatternFill(bgColor='FFC7CE',fill_type='solid')))
s2=w.create_sheet('Notes & Terms'); s2['A1']='Payment terms'; s2['A2']="='Order List'!C10"; s2['A3']='The goods must be shipped within ten days.'; w.save('rare.xlsx')
w=openpyxl.Workbook(); w.active['A1']=5; w.save('numbers.xlsx')
# PPT: 묶은 도형·메모·합친 칸·세로글·빈 장
from pptx.util import Inches
q=pptx.Presentation(); s=q.slides.add_slide(q.slide_layouts[6]); g=s.shapes.add_group_shape(); b=g.shapes.add_textbox(Inches(1),Inches(1),Inches(4),Inches(1)); b.text_frame.text='Text inside a group'; b=s.shapes.add_textbox(Inches(1),Inches(3),Inches(2),Inches(.4)); b.text_frame.text='A small box with quite a long sentence inside it that already fills the space'; s.notes_slide.notes_text_frame.text='Remember to thank the audience.'
t=s.shapes.add_table(2,2,Inches(5),Inches(3),Inches(4),Inches(1)).table; t.cell(0,0).merge(t.cell(0,1)); t.cell(0,0).text='Merged header'; t.cell(1,0).text='Left side'; t.cell(1,1).text='Right side'; q.slides.add_slide(q.slide_layouts[6]); q.save('rare.pptx')
# 자막·글
open('bom.srt','w',encoding='utf-16').write('1\n00:00:01,000 --> 00:00:03,000\n- Where are you going?\n- I am going home.\n\n2\n00:00:03,500 --> 00:00:05,000\n<font color="#ffff00">Wait for me!</font>\n\n3\n00:00:06,000 --> 00:00:07,000\n♪ music ♪\n')
open('web.vtt','w').write('WEBVTT\n\nNOTE made by hand\n\nintro\n00:01.000 --> 00:03.000 align:start position:10%\n<v Roger>We are ready to start the lesson.\n\n00:04.000 --> 00:05.000\nOpen your books, please.\n')
open('latin.txt','wb').write('The café opens at nine o’clock.\r\n\r\nPlease bring your own cup.'.encode('cp1252')); open('empty.txt','w').write(''); open('spaces.txt','w').write('  \n\n '); open('ko.txt','w').write('이미 한국어로 된 글입니다.'); open('sjis.txt','wb').write('明日は雨が降るでしょう。傘を持ってきてください。'.encode('shift_jis')); open('de.txt','w').write('Bitte lesen Sie diese Anleitung vor dem Gebrauch sorgfältig durch und bewahren Sie sie auf. '*8)
open('film.smi','w',encoding='cp949').write('<SAMI><BODY>\n<SYNC Start=1000><P Class=KRCC>안녕하세요<P Class=ENCC>Where are we going?\n<SYNC Start=3000><P Class=ENCC>&nbsp;\n<SYNC Start=4000><P Class=ENCC>We are <i>almost</i> there.<br>Please wait.\n</BODY></SAMI>')
open('fake.docx','wb').write(b'hello'); open('fake.pdf','wb').write(b'hello world'); open('old.hwp','wb').write(b'x'); open('movie.smi','w').write('x'); open('photo.jpg','wb').write(b'x')
so=lambda f:subprocess.run(['soffice',f'-env:UserInstallation=file:///tmp/soffice-{os.getpid()}','--headless','--convert-to','pdf',f],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
for f in ['rare.docx','ja.docx','cn.docx','rare.xlsx','rare.pptx','korean.docx','long.docx','manual.docx']:
    so(f); b=f.split('.')[0]; os.replace(b+'.pdf',f"p-{f.replace('.','-')}.pdf")
S='p-manual-docx.pdf'
def w(name, f, **k):
    o=PdfWriter(clone_from=S); f(o); o.write(name)
w('rot90.pdf', lambda o: o.pages[0].rotate(90)); w('rot180.pdf', lambda o:o.pages[0].rotate(180)); w('locked.pdf', lambda o:o.encrypt('1234')); w('owner.pdf', lambda o:o.encrypt('', 'boss', permissions_flag=0))
def crop(o): o.pages[0].cropbox.lower_left=(40,300); o.pages[0].cropbox.upper_right=(560,800)
w('crop.pdf', crop)
subprocess.run('pdftoppm -r 130 -png -singlefile p-manual-docx.pdf scan && python3 -c "from PIL import Image; Image.open(\'scan.png\').convert(\'L\').save(\'scan.pdf\',resolution=130)" && rm scan.png',shell=True)
c=canvas.Canvas('two.pdf',pagesize=A4); c.setFont('Times-Roman',10); words=('The committee reviewed the annual report and asked the finance team to explain why travel costs had grown so quickly during the second half of the year. '*6).split()
def col(x,y,ws):
    line=''
    for q in ws:
        if c.stringWidth(line+' '+q)>220: c.drawString(x,y,line); y-=12; line=q
        else: line=(line+' '+q).strip()
    c.drawString(x,y,line); return y
c.setFont('Times-Bold',16); c.drawCentredString(297,790,'Annual Report of the Committee'); c.setFont('Times-Roman',10); col(60,750,words); col(315,750,words[:80]); c.showPage(); c.showPage()
c.setPageSize(landscape(A4)); c.beginForm('f'); c.setFont('Helvetica',14); c.drawString(0,0,'Text drawn inside a reusable form object.'); c.endForm(); c.saveState(); c.translate(100,300); c.doForm('f'); c.restoreState(); c.setFillColorRGB(.1,.2,.5); c.rect(90,190,400,40,fill=1,stroke=0); c.setFillColorRGB(1,1,1); c.setFont('Helvetica-Bold',14); c.drawString(100,205,'White letters on a dark blue band'); c.setFillColorRGB(0,0,0); c.saveState(); c.translate(600,100); c.rotate(90); c.drawString(0,0,'Vertical side note text'); c.restoreState()
c.acroForm.textfield(name='n',x=100,y=100,width=200,height=20,value='Typed answer'); c.drawString(100,125,'Your full name'); c.linkURL('https://example.com',(100,195,300,225)); c.save()
c=canvas.Canvas('empty.pdf'); c.showPage(); c.save()
