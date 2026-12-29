// 도구 화면을 처음 온 사람 눈으로 확인: node automation/tool_walk.cjs <주소> [사진 둘 폴더]
// 휴대폰·PC 첫 화면 사진과 함께 넘침, 누르기 작은 단추, 처음 보이는 칸·단추 수를 적는다
const { chromium, devices } = require('playwright');

const [url, dir = require('node:os').tmpdir()] = process.argv.slice(2); // 사진이 저장소에 섞여 올라가지 않게
const SCREENS = { phone: devices['iPhone 13'], small: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 800 } } };

const look = () => {
  const root = document.querySelector('.alignfull') ?? document.body;
  const seen = (el) => el.checkVisibility() && el.getBoundingClientRect().width > 1;
  const buttons = [...root.querySelectorAll('button,.pt-button,.dt-button,summary')].filter(seen);
  const small = buttons.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 40 || r.height < 40; });
  const first = buttons.filter((el) => el.getBoundingClientRect().bottom <= innerHeight);
  return {
    // innerWidth 와 견주면 안 됨: 넘친 만큼 같이 넓어져 늘 0 이 나옴 (12/29 카드뉴스 글의 표를 놓쳤음)
    '옆으로 넘침': document.documentElement.scrollWidth - document.documentElement.clientWidth,
    '처음 보이는 칸': [...root.querySelectorAll('input,textarea,select')].filter((el) => seen(el) && !['radio', 'file'].includes(el.type)).length,
    '첫 화면 단추': first.map((el) => el.innerText.split('\n')[0]),
    '작은 단추': small.map((el) => el.innerText || el.getAttribute('aria-label')),
  };
};

(async () => {
  const browser = await chromium.launch();
  await Promise.all(Object.entries(SCREENS).map(async ([name, { defaultBrowserType, ...device }]) => {
    const page = await (await browser.newContext(device)).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${dir}/walk-${name}.png` });
    console.log(name, JSON.stringify({ ...(await page.evaluate(look)), 오류: errors }, null, 1));
  }));
  await browser.close();
})();
