"""시험지에서 오선 앞머리를 떠서 흐림·기울기·그늘·낮은 해상도를 섞음 → 72×48 창"""
import glob,io,os,sys,numpy as np
from multiprocessing import Pool
from PIL import Image,ImageFilter
D,N,OUT=sys.argv[1],int(sys.argv[2]),sys.argv[3]; W,H,PER=72,48,4.8
def staves(a):
    ink=a<140; h,w=ink.shape; full=ink[:,int(w*.07):int(w*.3)].mean(1)>.62; ys=[];y=0
    while y<h:
        if full[y]:
            s=y
            while y<h and full[y]: y+=1
            ys.append((s+y-1)/2)
        y+=1
    out=[];i=0
    while i+4<len(ys):
        f=ys[i:i+5]; g=(f[4]-f[0])/4
        if 5<g<40 and all(abs(v-f[0]-k*g)<2 for k,v in enumerate(f)):
            x=int(w*.1); r=[int(round(v)) for v in f]
            while x>0 and sum(ink[max(0,q-1):q+2,x].any() for q in r)>=4: x-=1
            out.append((x+1,f[0],g)); i+=5
        else: i+=1
    return out
def one(path):
    n=os.path.basename(path).split('_'); q=int(n[1]); r=np.random.default_rng(abs(hash(path))%2**32); im=Image.open(path).convert('RGBA'); b=Image.new('RGBA',im.size,'white'); b.alpha_composite(im); im=b.convert('L'); X=[]
    for x0,y0,g in staves(np.asarray(im)):
        for _ in range(N):
            k=r.choice([r.uniform(4.6,8),r.uniform(8,15)]); W2,H2=int(15*k),int(10*k)  # 찍힌 해상도: 칸 하나가 k 점
            s=g/k*r.uniform(.95,1.05); sy=s*r.uniform(.96,1.04); a=np.radians(r.normal(0,.5)); shear=r.normal(0,.012)
            ox=x0-g*.5+r.normal(0,.3)*g; oy=y0-3*g+r.normal(0,.12)*g
            t=im.filter(ImageFilter.GaussianBlur(float(max(0,s*.45)))) if 0 else im
            box=(int(ox-3*g),int(oy-3*g),int(ox+20*g),int(oy+15*g)); c=im.crop(box)
            if box[0]<0 or box[1]<0 or box[2]>im.width or box[3]>im.height:
                c=Image.new('L',(box[2]-box[0],box[3]-box[1]),255); c.paste(im.crop((max(0,box[0]),max(0,box[1]),min(im.width,box[2]),min(im.height,box[3]))),(max(0,-box[0]),max(0,-box[1])))
            c=c.filter(ImageFilter.GaussianBlur(float(max(.1,s*.4+abs(r.normal(0,.12))*g*(r.random()<.6)))))
            lx,ly=ox-box[0],oy-box[1]
            p=c.transform((W2,H2),Image.AFFINE,(s*np.cos(a),-sy*np.sin(a)+shear*s,lx,s*np.sin(a),sy*np.cos(a),ly),Image.BICUBIC,fillcolor=255)
            z=np.asarray(p).astype(float); lo=r.uniform(0,90); hi=r.uniform(170,255); z=lo+(z/255)**r.uniform(.6,1.8)*(hi-lo)
            yy,xx=np.mgrid[0:H2,0:W2]; z*=1-r.uniform(0,.25)*xx/W2-r.uniform(0,.12)*yy/H2; z+=r.normal(0,r.uniform(0,7),z.shape); p=Image.fromarray(z.clip(0,255).astype('uint8'))
            if r.random()<.6: f=io.BytesIO(); p.save(f,'JPEG',quality=int(r.integers(35,92))); p=Image.open(f).convert('L')
            z=np.asarray(p.resize((W,H),Image.BOX if k>9 else Image.BILINEAR)).astype(float); L,U=np.percentile(z,[2,85]); X.append((np.clip((U-z)/max(12,U-L),0,1)*255).astype('uint8'))
    return np.array(X,dtype='uint8').reshape(-1,H,W),np.full(len(X),q+7,'uint8'),[n[0]]*len(X)
if __name__=='__main__':
    with Pool(4) as p: o=p.map(one,sorted(glob.glob(D+'/*.png')))
    X=np.concatenate([a for a,_,_ in o]); Y=np.concatenate([b for _,b,_ in o]); F=np.array(sum([c for *_,c in o],[])); np.savez_compressed(OUT,X=X,Y=Y,F=F); print(X.shape,np.bincount(Y))
    g=np.concatenate([np.concatenate(list(X[r]),1) for r in np.random.default_rng(1).integers(0,len(X),(10,14))]); Image.fromarray(255-g).save(OUT+'.png')
