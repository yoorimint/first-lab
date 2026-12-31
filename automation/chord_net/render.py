# 코드의 뿌리 글자와 그 옆 ♯·♭ 을 가려 보는 판별기의 배울 거리 만들기. 글꼴은 모두 공개 글꼴(OFL 등)
import glob,random,sys,os,io
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from fontTools.ttLib import TTFont
FROM = os.environ.get('CHORD_FONTS', 'fonts/')  # npm i @fontsource/... 한 폴더 (README 참고)
F=FROM
for w in glob.glob(F+'node_modules/@fontsource/*/files/*-latin-[4-9]00-*.woff2')+glob.glob(F+'node_modules/@fontsource/noto-music/files/*music-400*.woff2'):
    o=F+'ttf/'+os.path.basename(w)[:-6]+'.ttf'
    if not os.path.exists(o): t=TTFont(w); t.flavor=None; t.save(o)
SYS=[p for d in('liberation','freefont','dejavu','crosextra') for p in glob.glob(f'/usr/share/fonts/truetype/{d}/*.ttf')]+glob.glob('/usr/share/fonts/opentype/urw-base35/*.otf')+random.Random(1).sample(glob.glob('/usr/share/fonts/opentype/inter/*.otf'),6)
def cmap(p):
    try:return set(TTFont(p,lazy=True).getBestCmap())
    except Exception:return set()
ALL=[(p,cmap(p)) for p in SYS+glob.glob(F+'ttf/*.ttf') if 'noto-music' not in p]
FONTS=[(p,c) for p,c in ALL if all(ord(x) in c for x in 'ABCDEFGm7#b/') and not any(k in p for k in('Dingbats','Symbol','Z003','D050000L','StandardSymbols'))]
SIGN=[p for p,c in ALL if 0x266f in c and 0x266d in c]+glob.glob(F+'ttf/noto-music*.ttf')
EMM='/usr/share/lilypond/2.24.3/fonts/otf/emmentaler-20.otf'
print(len(FONTS),'글꼴',len(SIGN),'기호 글꼴',file=sys.stderr)
cache={}
def font(p,s):
    k=(p,s)
    if k not in cache: cache[k]=ImageFont.truetype(p,s)
    return cache[k]
TAILS=['']*8+['m']*5+['7']*3+['m7']*4+['maj7','M7','sus4','sus4','dim','dim7','m7b5','aug','6','9','add9','2','7sus4','m6','4','°','+','(b9)','△7','M','sus']
SIZE=64
def sample():
    p,c=random.choice(FONTS); s=SIZE; f=font(p,s); root=random.choice('ABCDEFG'); acc=random.choice(['','#','b']); tail=random.choice(TAILS)
    bass=random.random()<.35  # 빗금 뒤의 낮은음 자리
    im=Image.new('L',(460,200),255); d=ImageDraw.Draw(im); base=130
    capb=d.textbbox((0,0),'E',font=f,anchor='ls'); cap=-capb[1]
    x=90; x0=x+d.textbbox((0,0),root,font=f,anchor='ls')[0]
    if bass:
        w=d.textlength('/',font=f); d.text((x-w*random.uniform(.9,1.1),base+random.choice([0,0,0,-cap*random.uniform(.1,.35)])),'/',font=f,fill=0,anchor='ls')
        if random.random()<.6: tail=''
    else:
        if random.random()<.12: d.text((x-random.uniform(.6,1.2)*cap,base),random.choice('m7)4sF'),font=f,fill=0,anchor='rs')
    d.text((x,base),root,font=f,fill=0,anchor='ls'); x+=d.textlength(root,font=f)
    if acc:
        kind=random.random()
        if kind<.62 or acc=='#' and ord('#') not in c:
            q=random.choice(SIGN) if random.random()<.75 or 0x266f not in c else p
            g=font(q,int(s*random.choice([.7,.85,1,1,1,1.15]))) ; t={'#':'♯','b':'♭'}[acc]
            bb=d.textbbox((0,0),t,font=g,anchor='ls'); want=cap*random.uniform(.75,1.35); k=want/max(1,bb[3]-bb[1]); g=font(q,max(8,int(g.size*k))); bb=d.textbbox((0,0),t,font=g,anchor='ls')
            mid=base-cap*random.uniform(.38,.85)
            gx=x+random.uniform(-.06,.1)*cap-bb[0]; d.text((gx,mid-(bb[1]+bb[3])/2),t,font=g,fill=0,anchor='ls'); x+=random.uniform(-.06,.1)*cap+(bb[2]-bb[0])
        else:
            k=random.choice([1,1,.8,.65]); g=font(p,int(s*k)); d.text((x,base-(cap*random.uniform(.2,.45) if k<1 else 0)),acc,font=g,fill=0,anchor='ls'); x+=d.textlength(acc,font=g)
    if tail:
        k=random.choice([1,1,1,.8,.65]); g=font(p,int(s*k)); tail=''.join(ch if ord(ch) in c else '7' for ch in tail)
        d.text((x+random.uniform(0,.08)*cap,base-(cap*random.uniform(.1,.45) if k<1 else 0)),tail,font=g,fill=0,anchor='ls'); x+=d.textlength(tail,font=g)
    if not bass and random.random()<.25: d.text((x,base),'/'+random.choice('ABCDEFG'),font=f,fill=0,anchor='ls')
    elif random.random()<.3: d.text((x+random.uniform(.35,1.5)*cap,base),random.choice('ABCDEFG')+random.choice(['','m','7']),font=f,fill=0,anchor='ls')
    if random.random()<.2: y=base+cap*random.uniform(.25,.8); d.line((0,y,460,y),fill=0,width=random.choice([1,2,3]))
    if random.random()<.5: im=im.rotate(random.uniform(-2.5,2.5),Image.BICUBIC,center=(x0,base),fillcolor=255)
    if random.random()<.3: k=random.uniform(-.2,.2); im=im.transform(im.size,Image.AFFINE,(1,k,-k*base,0,1,0),Image.BICUBIC,fillcolor=255)
    # 실제 크기로 줄였다가 창 크기로
    real=random.choice([9,10,11,12,14,16,20,26,36])/cap*random.uniform(.93,1.07)
    small=im.resize((max(1,round(460*real)),max(1,round(200*real))),random.choice([Image.BICUBIC,Image.LANCZOS,Image.BOX,Image.BILINEAR]))
    if random.random()<.55: small=small.filter(ImageFilter.GaussianBlur(random.uniform(.2,.09*cap*real)))
    if random.random()<.4: b=io.BytesIO(); small.save(b,'JPEG',quality=random.randint(30,85)); small=Image.open(b).convert('L')
    a=np.asarray(small).astype(np.float32); lo=random.uniform(0,110); hi=random.uniform(max(lo+60,150),255); a=lo+(hi-lo)*(a/255)
    a+=np.linspace(0,random.uniform(-25,25),a.shape[1])[None]+np.random.normal(0,random.choice([0,2,5,9]),a.shape); small=Image.fromarray(a.clip(0,255).astype(np.uint8))
    # 창: 뿌리 글자 왼쪽 끝에서 조금 앞부터, 큰 글자 높이의 2.1배 폭 · 1.5배 높이
    c2=cap*real*random.uniform(.85,1.2); left=x0*real-c2*(.15+random.uniform(-.15,.15)); mid=(base-cap/2)*real+c2*random.uniform(-.16,.16)
    box=(left,mid-.75*c2,left+2.1*c2,mid+.75*c2); win=small.resize((42,30),random.choice([Image.BICUBIC,Image.BILINEAR]),box=(max(0,box[0]),max(0,box[1]),min(small.width,box[2]),min(small.height,box[3])))
    a=np.asarray(win).astype(np.float32); hi=np.percentile(a,85); lo=np.percentile(a,2); return ((hi-a)/max(12,hi-lo)).clip(0,1), 'ABCDEFG'.index(root), ['','#','b'].index(acc)
if __name__=='__main__':
    n=int(sys.argv[1]); seed=int(sys.argv[2]); random.seed(seed); np.random.seed(seed)
    X=np.zeros((n,30,42),np.uint8);R=np.zeros(n,np.uint8);A=np.zeros(n,np.uint8)
    for i in range(n):
        x,R[i],A[i]=sample(); X[i]=(x*255).astype(np.uint8)
    np.savez_compressed(f'set{seed}.npz',X=X,R=R,A=A)
