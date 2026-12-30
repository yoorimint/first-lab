// 한글 입력기 흉내: 자모를 하나씩 조합해 한 글자를 만듦 (typing_walk.cjs 와 visitors.cjs 가 같이 씀)
const path = require('node:path');

const HANGUL = path.join(__dirname, '../wordpress/themes/first-lab/tools/typing/js/hangul.js');

/** 글을 친다. wait() 는 글쇠 하나마다 부름 (진짜로 기다리거나 가짜 시계를 돌림) */
exports.typeKorean = async (cdp, text, wait) => {
  const { strokes } = await import(HANGUL);
  for (const char of text) {
    const insert = () => cdp.send('Input.insertText', { text: char });
    if (!/[가-힣]/.test(char)) { await wait(); await insert(); continue; }
    const all = strokes(char);
    const block = char.codePointAt(0) - ((char.codePointAt(0) - 0xac00) % 588); // 같은 첫 자음을 쓰는 588자
    for (let i = 0; i < all.length; i += 1) { // 갔 → ㄱ 가 갓 갔
      const made = all.slice(0, i + 1).join('');
      const shown = i ? Array.from({ length: 588 }, (_, k) => String.fromCharCode(block + k)).find((c) => strokes(c).join('') === made) : all[0];
      if (!shown) continue;
      await wait();
      await cdp.send('Input.imeSetComposition', { text: shown, selectionStart: 1, selectionEnd: 1 });
    }
    await insert();
  }
};
