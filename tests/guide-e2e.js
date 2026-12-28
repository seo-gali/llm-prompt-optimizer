import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
    await page.evaluate(() => { document.documentElement.style.zoom = ''; });
    await page.setViewportSize({ width: 375, height: 800 });
    const menu = page.getByRole('button', { name: '메뉴', exact: true });
    const nav = page.getByRole('navigation', { name: '페이지 메뉴' });
    assert(!await nav.isVisible(), '모바일 메뉴 초기 접힘');
    await menu.click();
    await nav.waitFor();
    await page.keyboard.press('Escape');
    await nav.waitFor({ state: 'hidden' });
    await menu.click();
    await nav.getByRole('link', { name: '설치 및 실행' }).click();
    await nav.waitFor({ state: 'hidden' });
    await page.getByRole('link', { name: 'LLM Prompt Optimizer' }).first().click();
    const root = new URL('./', pathToFileURL(file));
    for (const name of ['index.html', '404.html']) {
      await page.goto(new URL(name, root).href);
      const links = await page.evaluate(() => [...document.querySelectorAll('a[href], link[href], img[src]')]
        .map(el => el.getAttribute('href') ?? el.getAttribute('src')).filter(Boolean));
      for (const link of links) {
        if (/^https?:/.test(link)) continue;
        const target = new URL(link, new URL(name, root));
        await access(fileURLToPath(target));
        if (target.hash && target.pathname.endsWith(name)) assert(await page.evaluate(id => !!document.getElementById(id), target.hash.slice(1)), name + ' 앵커 ' + link);
      }
      assert((await page.title()).includes('LLM Prompt Optimizer'));
      assert(await page.locator('meta[name=description]').getAttribute('content'));
      assert((await page.locator('footer').innerText()).includes(String(new Date().getFullYear())), name + ' 저작권 연도');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' 모바일 가로 넘침');
    }
    for (const image of ['input', 'feedback', 'editor', 'comparison']) {
      await page.goto(new URL(`assets/prompt-${image}.webp`, root).href);
      assert(await page.evaluate(() => document.images[0].naturalWidth > 0), image);
    }
    assert.deepEqual(errors, []);
    return { result: 'PASS', widths, checks: ['본문 바로가기', '4단계 키보드 탐색과 이미지 대체 텍스트', '확대 창 이름과 Escape 포커스 복귀', 'CSS 200% 확대', '모바일 메뉴', '로컬 링크와 앵커, 제목, 설명, 저작권, 404'] };
  } finally {
    await page.close();
  }
}
