# 가중치만 채널별 8비트로(계산은 그대로 실수) 바꿈
import onnx,numpy as np,sys
from onnx import numpy_helper as nh, helper as h, TensorProto as T
m=onnx.load(sys.argv[1]); g=m.graph; how=sys.argv[3]; print('opset',m.opset_import[0].version,len(g.initializer))
use={}; [use.setdefault(i,[]).append((n.op_type,k)) for n in g.node for k,i in enumerate(n.input)]
new=[];pre=[]
for t in g.initializer:
    a=nh.to_array(t)
    if a.dtype!=np.float32 or a.size<256: new.append(t); continue
    if how=='16' or a.ndim<2:
        new.append(nh.from_array(a.astype(np.float16),t.name+'_h')); pre.append(h.make_node('Cast',[t.name+'_h'],[t.name],to=T.FLOAT)); continue
    ax=0; s=np.abs(a).reshape(a.shape[0],-1).max(1)/127; s[s==0]=1
    q=np.clip(np.round(a/s.reshape(-1,*[1]*(a.ndim-1))),-127,127).astype(np.int8)
    new+=[nh.from_array(q,t.name+'_q'),nh.from_array(s.astype(np.float32),t.name+'_s'),nh.from_array(np.zeros(len(s),np.int8),t.name+'_z')]
    pre.append(h.make_node('DequantizeLinear',[t.name+'_q',t.name+'_s',t.name+'_z'],[t.name],axis=0))
del g.initializer[:]; g.initializer.extend(new); nodes=list(g.node); del g.node[:]; g.node.extend(pre+nodes)
if m.opset_import[0].version<13: m=onnx.version_converter.convert_version(m,13)
onnx.save(m,sys.argv[2])
