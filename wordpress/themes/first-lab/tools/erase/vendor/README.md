# 남이 만든 부품 (고치지 말 것)
- LaMa 1.0.0 (Apache-2.0, github.com/advimman/lama, ONNX 판은 github.com/opencv/opencv_zoo 의 inpainting_lama): 지운 자리를 그리는 모델. **고친 점**: 가중치를 8비트로 줄이고(처음 둘·끝 셋은 그대로) 설계도 두 벌(256칸·512칸)이 한 가중치 파일을 함께 쓰게 나눠서 gzip 했다 (`convert.py`).
돌리는 부품(onnxruntime-web)은 `photo/vendor` 의 것을 함께 쓴다.
