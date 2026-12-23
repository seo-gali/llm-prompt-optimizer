import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function checkGuide(browser, file) {
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.request().url().startsWith('file:') ? route.continue() : route.abort());
  try {
    await page.goto(pathToFileURL(file).href);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'top', '소개 페이지 본문 바로가기');
    const images = new Set();
    for (let i = 0; i < 4; i++) {
      if (i === 0 || i === 2) {
        await page.locator('.flow a').nth(i).focus();
        await page.keyboard.press('Enter');
      } else {
        await page.keyboard.press('Tab');
        await page.keyboard.press('Space');
      }
      const active = page.locator('.step button:focus[aria-expanded=true]');
      assert.equal(await active.getAttribute('data-step'), String(i + 1));
      assert.equal(await page.locator('.step p:visible').count(), 1);
      await page.locator('#screen').evaluate(el => el.decode());
      const alt = await page.locator('#screen').getAttribute('alt');
      assert(alt && alt === await active.getAttribute('data-alt'));
      images.add(alt);
    }
    assert.equal(images.size, 4);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: '두 답변 비교와 저장' }).waitFor();
    await page.waitForFunction(() => [...document.images].every(el => el.alt && el.naturalWidth));
    assert.equal(await page.locator('dialog img').getAttribute('alt'), await page.locator('#screen').getAttribute('alt'));
    await page.keyboard.press('Escape');
    await page.locator('.preview:focus').waitFor();
    const widths = [320, 375, 768, 1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '소개 페이지 가로 넘침 ' + width);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => { document.documentElement.style.zoom = '200%'; });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '소개 페이지 200% 확대 시 가로 넘침');
    assert.deepEqual(errors, []);
    return { result: 'PASS', widths, checks: ['본문 바로가기', '4단계 키보드 탐색과 이미지 대체 텍스트', '확대 창 이름과 Escape 포커스 복귀', 'CSS 200% 확대'] };
  } finally {
    await page.close();
  }
}
