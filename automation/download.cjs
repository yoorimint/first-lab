// 저장 단추를 누르고 받은 파일을 기다림 (화면 검사들이 함께 씀)
// 휴대폰에서는 사진 묶음(zip)을 저절로 내려받지 않고 '하나씩·묶어서'를 고르게 하므로, 그때는 묶어서 저장을 누름
async function download(page, press, timeout = 60000) {
  const wait = page.waitForEvent('download', { timeout });
  wait.catch(() => {}); // 창이 안 떠서 먼저 실패하면 그 오류를 보여 줌
  await press();
  await page.waitForSelector('#done[open]', { timeout });
  if ((await page.innerText('#doneTitle')) !== '저장했어요') await page.click('#doneSave');
  return wait;
}
module.exports = { download };
