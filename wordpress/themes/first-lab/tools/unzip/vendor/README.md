# 남이 만든 부품 (고치지 말 것)
| 폴더 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| 7z-wasm-1.2.0 | 7Z·RAR·TAR·ISO 등 풀기, 7Z 만들기 (7-Zip 24.09) | LGPL-2.1 (`LICENSE`) + unRAR 제한 (`LICENSE-unrar`: RAR 를 **만드는** 데 쓰면 안 됨) | github.com/use-strict/7z-wasm |
| zip-js-2.31.0 | ZIP 풀기·만들기 (AES, 옛 암호) | BSD-3-Clause | github.com/gildas-lormeau/zip.js |
| alzip-0.1.0 | 알집 ALZ·EGG 풀기 | MIT | github.com/alkegi/unalz, github.com/alkegi/unegg |

`7z-wasm`·`zip-js` 는 npm 의 파일을 그대로 가져옴 (`index.min.js` → `zip.js` 로 이름만 바꿈). 판을 올릴 때는 새 버전 폴더로 넣고 `js/worker.js` 의 주소만 바꾼다.

`alzip.wasm` 은 옆의 `lib.rs`·`Cargo.toml` 로 직접 만듦 (Rust, 원본은 unalz `c6e10feae1f2`, unegg `5dd2e3bc4e87`):
```
rustup target add wasm32-unknown-unknown
cargo build --release --target wasm32-unknown-unknown   # Cargo.toml 의 두 원본 폴더 주소를 맞춘 뒤
```
