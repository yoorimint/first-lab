"""창 72×48 → 조표 15가지 (b 7개 ~ # 7개)"""
import numpy as np,torch,torch.nn as nn,base64,json,sys
torch.manual_seed(0); torch.set_num_threads(4); D=sys.argv[1]+'/'; E=int(sys.argv[2]); hold=sys.argv[3] if len(sys.argv)>3 else ''
z=np.load(D+'set.npz'); X=torch.tensor(z['X'])[:,None]; Y=torch.tensor(z['Y']).long(); F=z['F']; m=torch.tensor(F==hold) if hold else torch.tensor(np.random.default_rng(0).random(len(Y))<.04)
VX,VY,X,Y=X[m][:4000].float()/255,Y[m][:4000],X[~m],Y[~m]
class Net(nn.Module):
    def __init__(s):
        super().__init__(); s.a=nn.Conv2d(1,12,3,2,1); s.b=nn.Conv2d(12,24,3,2,1); s.c=nn.Conv2d(24,24,3,2,1); s.d=nn.Linear(24*6*9,40); s.r=nn.Linear(40,15); s.dp=nn.Dropout(.2)
    def forward(s,x):
        x=torch.relu(s.a(x));x=torch.relu(s.b(x));x=torch.relu(s.c(x)).flatten(1);return s.r(s.dp(torch.relu(s.d(x))))
net=Net(); B=256; opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=1e-3); sch=torch.optim.lr_scheduler.OneCycleLR(opt,5e-3,total_steps=E*(len(X)//B)); ce=nn.CrossEntropyLoss(label_smoothing=.03)
for e in range(E):
    net.train(); p=torch.randperm(len(X))
    for i in range(len(X)//B):
        k=p[i*B:(i+1)*B]; l=ce(net(X[k].float()/255),Y[k]); opt.zero_grad(); l.backward(); opt.step(); sch.step()
    net.eval()
    with torch.no_grad(): print(e,round(l.item(),3),round((net(VX).argmax(1)==VY).float().mean().item(),4),flush=True)
out=b'';shape=[]
for n,t in net.state_dict().items():
    t=t.numpy().ravel(); k=float(abs(t).max()/127); out+=np.round(t/k).astype(np.int8).tobytes(); shape.append([n,len(t),float(f'{k:.6g}')])
if not hold: json.dump({'shape':shape,'data':base64.b64encode(out).decode()},open(D+'net.json','w')); print(len(out))
