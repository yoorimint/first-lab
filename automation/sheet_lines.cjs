// 악보의 모든 줄이 정말 보이는지. 화면에 그린 것과, 저장할 때 쓰는 여러 너비로 다시 그린 것 (music_walk·sing_walk 가 같이 씀)
// 12/31 방문자 4명: 둘째 줄부터 그림 자리가 0 으로 돌아가 한 줄이 통째로 비었는데, 음표는 자료에 있어서 검사가 못 봤음
module.exports = (page, widths = [296, 480, 640, 760, 900]) => page.evaluate(async (all) => {
  const load = (name) => import(performance.getEntriesByType('resource').find((r) => r.name.includes(`/music/js/${name}`)).name);
  const [{ sheet }, { draw }] = await Promise.all([load('sheet.js'), load('draw.js')]);
  const outside = (box) => [...box.querySelectorAll('svg')].flatMap((svg, i) => {
    const [ink, view] = [svg.getBBox(), svg.viewBox.baseVal];
    const ok = ink.width > 0 && ink.x >= view.x && ink.y >= view.y && ink.x + ink.width <= view.x + view.width + 1 && ink.y + ink.height <= view.y + view.height + 1;
    return ok ? [] : [`${i + 1}째 줄`];
  });
  const bad = outside(document.querySelector('#sheet')).map((s) => `화면 ${s}`);
  const { score } = sheet();
  for (const width of all) {
    for (const names of [false, true]) {
      const box = Object.assign(document.createElement('div'), { style: `position:absolute;left:-9999px;width:${width + 8}px` });
      document.body.append(box);
      const marks = await draw(score, box, { width, names, words: names });
      bad.push(...outside(box).map((s) => `너비 ${width} ${s}`));
      if (marks.length !== score.staves.reduce((n, s) => n + s.bars.flat().length, 0)) bad.push(`너비 ${width} 음표 수`);
      box.remove();
    }
  }
  return bad;
}, widths);
