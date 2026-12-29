# 가중치만 8비트로 (채널마다 배율을 따로), 쓸 때 32비트로 되돌림. 계산은 그대로라 결과가 거의 같음
import onnx,sys,numpy as np
from onnx import helper,numpy_helper as nh,TensorProto as T
src,dst=sys.argv[1:3];m=onnx.load(src);g=m.graph;ini=[];nodes=[];how={}
for n in g.node:
    for i,x in enumerate(n.input): how.setdefault(x,(n.op_type,i))
def pack(name,a):
    op=how.get(name,('',0))[0]; ax=1 if op=='ConvTranspose' else 0
    if a.ndim<2: ini.append(nh.from_array(a.astype(np.float16),name+'_h'));nodes.append(helper.make_node('Cast',[name+'_h'],[name],to=T.FLOAT));return
    top=np.abs(a).max(axis=tuple(i for i in range(a.ndim) if i!=ax));s=np.maximum(top/127,1e-12).astype(np.float32);sh=[1]*a.ndim;sh[ax]=-1
    ini.extend([nh.from_array(np.clip(np.rint(a/s.reshape(sh)),-127,127).astype(np.int8),name+'_q'),nh.from_array(s,name+'_s'),nh.from_array(np.zeros(len(s),np.int8),name+'_z')])
    nodes.append(helper.make_node('DequantizeLinear',[name+'_q',name+'_s',name+'_z'],[name],axis=ax))
for t in g.initializer:
    if t.data_type==T.FLOAT and np.prod(t.dims)>256: pack(t.name,nh.to_array(t))
    else: ini.append(t)
rest=[]
for n in g.node:
    v=next((at.t for at in n.attribute if n.op_type=='Constant' and at.name=='value'),None)
    if v is not None and v.data_type==T.FLOAT and np.prod(v.dims)>256: pack(n.output[0],nh.to_array(v))
    else: rest.append(n)
del g.node[:];g.node.extend(nodes+rest);del g.initializer[:];g.initializer.extend(ini);del m.metadata_props[:]
from collections import Counter;print(Counter(n.op_type for n in rest),m.opset_import[0].version)
if m.opset_import[0].version<13: m=onnx.version_converter.convert_version(m,13)
onnx.checker.check_model(m);onnx.save(m,dst)
