# 작은 판별기: 창(30×42) → 뿌리 글자 7 × 표시 3. 앱에서는 vendor 없이 js 로 셈하게 정수로 줄여 저장
import numpy as np,torch,torch.nn as nn,base64,json,sys
D='./'; torch.manual_seed(0); torch.set_num_threads(3)
z=[np.load(D+f'set{s}.npz') for s in(1,2,3)]; X=torch.tensor(np.concatenate([a['X'] for a in z])).float()[:,None]/255; R=torch.tensor(np.concatenate([a['R'] for a in z])).long(); A=torch.tensor(np.concatenate([a['A'] for a in z])).long()
v=np.load(D+'set99.npz'); VX=torch.tensor(v['X']).float()[:,None]/255; VR=torch.tensor(v['R']).long(); VA=torch.tensor(v['A']).long()
class Net(nn.Module):
    def __init__(s):
        super().__init__(); s.a=nn.Conv2d(1,16,3,2,1); s.b=nn.Conv2d(16,32,3,2,1); s.c=nn.Conv2d(32,32,3,2,1); s.d=nn.Linear(32*4*6,48); s.r=nn.Linear(48,7); s.q=nn.Linear(48,3); s.dp=nn.Dropout(.15)
    def forward(s,x):
        x=torch.relu(s.a(x));x=torch.relu(s.b(x));x=torch.relu(s.c(x)).flatten(1);x=s.dp(torch.relu(s.d(x)));return s.r(x),s.q(x)
net=Net(); E=int(sys.argv[1]) if len(sys.argv)>1 else 24; B=256; opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=1e-3); sch=torch.optim.lr_scheduler.OneCycleLR(opt,4e-3,total_steps=E*(len(X)//B)); ce=nn.CrossEntropyLoss(label_smoothing=.03)
for e in range(E):
    net.train(); p=torch.randperm(len(X))
    for i in range(len(X)//B):
        k=p[i*B:(i+1)*B]; r,q=net(X[k]); l=.6*ce(r,R[k])+ce(q,A[k]); opt.zero_grad(); l.backward(); opt.step(); sch.step()
    net.eval()
    with torch.no_grad(): r,q=net(VX); print(e,round(l.item(),3),'글자',(r.argmax(1)==VR).float().mean().item(),'표시',(q.argmax(1)==VA).float().mean().item(),flush=True)
out=b'';shape=[]
for n,t in net.state_dict().items():
    t=t.numpy().ravel(); k=float(abs(t).max()/127); out+=np.round(t/k).astype(np.int8).tobytes(); shape.append([n,len(t),k])
json.dump({'shape':shape,'data':base64.b64encode(out).decode()},open(D+'net.json','w')); torch.save(net.state_dict(),D+'net.pt'); print(len(out))
