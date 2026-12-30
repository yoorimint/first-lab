// 클립보드의 웹 글(HTML) → 마크다운. 대화 화면을 끌어서 복사하면 별표와 세로줄 없이 모양만 들어 있음
import { toBlocks } from '../../book/js/blocks.js';
import { fromPlain, toMarkdown } from '../../markdown/js/md.js';

const MARKED = /^#{1,6} |\*\*[^*]+\*\*|^\s*\|.*\|\s*$|^\s*[-*] \S|^```|\\\(|\\\[/m;
const HOLD = '⁂'; // 코드가 있던 자리
const RICH = 'table,h1,h2,h3,h4,h5,h6,ul,ol,strong,b,.katex,[data-math],pre';

export function fromHtml(html) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const { body } = page;
  if (!body.querySelector(RICH)) return '';
  body.querySelectorAll('button,svg,style,script,nav').forEach((el) => el.remove());
  for (const el of body.querySelectorAll('.katex-display,.math-block,.katex,[data-math]')) {
    if (!el.isConnected) continue;
    const tex = el.getAttribute('data-math') ?? (el.querySelector('[data-math]')?.getAttribute('data-math') || el.querySelector('annotation[encoding="application/x-tex"]')?.textContent);
    if (!tex) continue;
    const big = el.matches('.katex-display,.math-block') || el.querySelector('.katex-display');
    el.replaceWith(big ? Object.assign(page.createElement('p'), { textContent: `\\[${tex.trim()}\\]` }) : `\\(${tex.trim()}\\)`);
  }
  const codes = []; // 줄바꿈을 살려야 하는 글
  for (const el of body.querySelectorAll('pre')) { codes.push((el.querySelector('code') ?? el).textContent.replace(/\n+$/, '')); el.replaceWith(Object.assign(page.createElement('p'), { textContent: `${HOLD}${codes.length - 1}${HOLD}` })); }
  return toMarkdown(toBlocks(body)).replace(new RegExp(`${HOLD}(\\d+)${HOLD}`, 'g'), (_, i) => `\`\`\`\n${codes[i]}\n\`\`\``).trim();
}

/** 붙여 넣은 것에서 가장 나은 것: 표시가 살아 있는 글 > 웹 글 > 보통 글 */
export function best({ text = '', html = '' }) {
  if (MARKED.test(text) || !html) return tabbed(text);
  let rich = '';
  try { rich = fromHtml(html); } catch (e) { console.warn(e); }
  return rich.length > text.trim().length * 0.5 ? rich : tabbed(text);
}
const tabbed = (text) => (/\t/.test(text) ? fromPlain(text) : text.replace(/\r\n?/g, '\n').trim());
