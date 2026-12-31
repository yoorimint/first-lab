"""조표 시험지: 뮤즈스코어로 음악 글꼴 4 × 조표 15 × 음자리표를 찍음"""
import os,random,re,subprocess,sys
from concurrent.futures import ThreadPoolExecutor
O=sys.argv[1]+'/'; os.makedirs(O,exist_ok=True); random.seed(5); env={**os.environ,'QT_QPA_PLATFORM':'offscreen'}
STEPS='CDEFGAB'
def page(name,fifths,font,k):
    r=random.Random(name); x=''
    clef=r.choice(['G','G','G','G','F']); per=r.choice([2,3,4]); time=r.choice(['4 4','4 4','3 4','6 8','2 4','C','cut']); staves=9
    for m in range(per*staves):
        x+=f'<measure number="{m+1}">'
        if m==0:
            sym={'C':' symbol="common"','cut':' symbol="cut"'}.get(time,''); b,t=(time.split() if ' ' in time else ('4','4') if time=='C' else ('2','2'))
            x+=f'<attributes><divisions>2</divisions><key><fifths>{fifths}</fifths></key><time{sym}><beats>{b}</beats><beat-type>{t}</beat-type></time><clef><sign>{clef}</sign><line>{2 if clef=="G" else 4}</line></clef></attributes>'
        elif m%per==0: x+='<print new-system="yes"/>'
        left=int(int(b)*8/int(t))
        while left:
            d=r.choice([z for z in(1,1,2,2,2,3,4,6) if z<=left]); left-=d; ty,dot={1:('eighth',0),2:('quarter',0),3:('quarter',1),4:('half',0),6:('half',1)}[d]
            if r.random()<.12: x+=f'<note><rest/><duration>{d}</duration><type>{ty}</type>{"<dot/>"*dot}</note>'; continue
            o=r.choice([4,4,5] if clef=='G' else [2,3,3]); s=r.choice(STEPS); al=r.choice([None]*8+[1,-1,0]); acc='' if al is None else '<accidental>'+{1:'sharp',-1:'flat',0:'natural'}[al]+'</accidental>'
            ly=f'<lyric><syllabic>single</syllabic><text>{r.choice("가나다라마바사아자차카하")}</text></lyric>' if k%2 else ''
            x+=f'<note><pitch><step>{s}</step>{"" if al is None else f"<alter>{al}</alter>"}<octave>{o}</octave></pitch><duration>{d}</duration><type>{ty}</type>{"<dot/>"*dot}{acc}{ly}</note>'
        x+='</measure>'
    f=O+name; open(f+'.musicxml','w').write('<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list><part id="P1">'+x+'</part></score-partwise>')
    subprocess.run(['mscore3','-o',f+'.mscx',f+'.musicxml'],env=env,capture_output=True)
    s=open(f+'.mscx').read(); s=re.sub('<musicalSymbolFont>.*?</musicalSymbolFont>','',s); s=s.replace('<Style>',f'<Style><musicalSymbolFont>{font}</musicalSymbolFont><staffLineWidth>{r.choice([.06,.08,.1,.13])}</staffLineWidth><timesigLeftMargin>{r.choice([.4,.5,.9])}</timesigLeftMargin>',1); open(f+'.mscx','w').write(s)
    subprocess.run(['mscore3','-r','200','-o',f+'.png',f+'.mscx'],env=env,capture_output=True); return name
jobs=[(f'{font[:3]}_{q}_{k}',q,font,k) for font in('Bravura','Emmentaler','Gonville','MuseJazz') for q in range(-7,8) for k in range(3)]
with ThreadPoolExecutor(3) as ex: done=list(ex.map(lambda j:page(*j),jobs))
print(len(done))
