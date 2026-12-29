# 가중치만 반정밀도로 저장하고 쓸 때 되돌림 (계산은 그대로 32비트라 결과가 거의 같음)
import onnx,sys,numpy as np
from onnx import helper,numpy_helper,TensorProto
src,dst=sys.argv[1:3]; m=onnx.load(src); g=m.graph; keep=[]; casts=[]
for t in g.initializer:
    if t.data_type==TensorProto.FLOAT and np.prod(t.dims)>256:
        a=numpy_helper.to_array(t).astype(np.float16); n=numpy_helper.from_array(a,t.name+'_h'); keep.append(n); casts.append(helper.make_node('Cast',[t.name+'_h'],[t.name],to=TensorProto.FLOAT,name=t.name+'_cast'))
    else: keep.append(t)
for n in g.node: # Constant 노드 속 가중치
    if n.op_type=='Constant':
        for at in n.attribute:
            if at.name=='value' and at.t.data_type==TensorProto.FLOAT and np.prod(at.t.dims)>256:
                a=numpy_helper.to_array(at.t).astype(np.float16); o=n.output[0]; keep.append(numpy_helper.from_array(a,o+'_h')); casts.append(helper.make_node('Cast',[o+'_h'],[o],to=TensorProto.FLOAT)); n.op_type='DROP'
nodes=[n for n in g.node if n.op_type!='DROP']; del g.node[:]; g.node.extend(casts+nodes); del g.initializer[:]; g.initializer.extend(keep)
del m.metadata_props[:]; onnx.checker.check_model(m); onnx.save(m,dst)
