import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { listenLocal } from '../server/dist/local-server.js';

export async function checkDisconnect(browser, createApp, config, model) {
  const digest = 'a'.repeat(64);
  const calls = [];
  let hold;
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname;
    calls.push(path);
    if (path === hold?.path) {
      const signal = options.signal;
      hold.started.resolve(signal);
      return new Promise((_, reject) => {
        signal.throwIfAborted();
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }
    if (path === '/api/tags') return Response.json({ models: [{ name: model, digest }, { name: 'other:latest', digest }] });
    if (path === '/api/show') return Response.json({ capabilities: ['completion'] });
    assert.equal(path, '/api/chat');
    return Response.json({ message: { content: '첫 답변' }, done: true });
  };
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const app = createApp(config, fetcher, async () => digest);
  const server = listenLocal(app, 0);
  try {
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    context.setDefaultTimeout(8000);
    const button = (page, name) => page.getByRole('button', { name, exact: true }).click();
    async function open() {
      const page = await context.newPage();
      await page.goto(origin);
      await page.locator('#student-model').selectOption(model);
      await page.locator('#prompt').fill('간단히 답하세요.');
      return page;
    }
    const cancelled = [];
    async function disconnect(page, path, action) {
      hold = { path, started: Promise.withResolvers() };
      await button(page, action);
      const signal = await Promise.race([hold.started.promise, new Promise((_, reject) => {
        AbortSignal.timeout(5000).addEventListener('abort', () => reject(new Error('요청 대기 시간 초과 ' + path)));
      })]);
      const count = calls.length;
      assert(!signal.aborted);
      await page.close();
      if (!signal.aborted) await once(signal, 'abort', { signal: AbortSignal.timeout(3000) });
      hold = undefined;
      assert.equal(calls.length, count, '연결 종료 후 추가 요청 ' + path);
      cancelled.push(path);
    }
    const tracking = () => context.waitForEvent('response', response =>
      response.url() === origin + '/api/window' && response.status() === 200);
    const first = tracking();
    const original = await open();
    await first;
    const other = await open();
    const transferred = tracking();
    await original.close();
    await transferred;
    const reloaded = tracking();
    await other.reload();
    await reloaded;
    await other.locator('#student-model').selectOption(model);
    await other.locator('#prompt').fill('간단히 답하세요.');
    await disconnect(await open(), '/api/tags', '모델 새로고침');
    await disconnect(await open(), '/api/show', '모델 새로고침');
    await disconnect(await open(), '/api/chat', '하위 모델 실행');
    // 끊긴 요청 뒤에도 다른 탭은 바로 실행
    await button(other, '하위 모델 실행');
    await other.locator('.result').waitFor();
    await other.close();
    const connected = tracking();
    const reopened = await open();
    await connected;
    await delay(5300);
    assert(server.listening, '재접속한 탭이 있는데 서버가 종료됨');
    const closed = once(server, 'close', { signal: AbortSignal.timeout(9000) });
    const started = performance.now();
    await reopened.close();
    await closed;
    const shutdownMs = Math.round(performance.now() - started);
    assert(shutdownMs >= 4900 && !server.listening, '마지막 탭 종료 유예 시간');
    return { result: 'PASS', upstream: 'mock', cancelled, nextRun: 'PASS', reopen: 'PASS',
      tabHandoff: 'PASS', reload: 'PASS', shutdownMs };
  } finally {
    await context.close();
    if (server.listening) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  }
}
