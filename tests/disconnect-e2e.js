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
    if (path === '/api/chat') return Response.json({ message: { content: '첫 답변' }, done: true });
    assert.equal(path, '/v1/responses');
    return Response.json({
      id: 'resp_test', object: 'response', status: 'completed',
      output: [{ type: 'message', id: 'msg_test', status: 'completed', role: 'assistant',
        content: [{ type: 'output_text', text: '다시 요청한 결과', annotations: [] }] }],
    });
  };
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const app = createApp({ ...config, openaiApiKey: 'test-only-key', openaiModel: 'test-teacher' },
    fetcher, async () => digest);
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
    async function edit(page) {
      await button(page, '하위 모델 실행');
      await button(page, '프롬프트 수정');
      await page.locator('#feedback').fill('더 짧게 답하세요.');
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
    const page = await open();
    await edit(page);
    await edit(other);
    assert(!calls.includes('/v1/responses'));
    await disconnect(page, '/v1/responses', '상위 모델에 수정 요청');
    // 아쉬운 점을 비워도 실제 서버가 요청을 받음
    await other.locator('#feedback').fill('');
    await button(other, '상위 모델에 수정 요청');
    // 수정 칸은 늘 있으므로 수정안이 채워질 때까지 대기
    await other.waitForFunction(() => document.querySelector('#prompt')?.value === '다시 요청한 결과');
    assert.equal(await other.locator('#prompt').inputValue(), '다시 요청한 결과');
    assert.equal(calls.filter(path => path === '/v1/responses').length, 2);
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
    return { result: 'PASS', upstream: 'mock', cancelled, nextTeacher: 'PASS', reopen: 'PASS',
      tabHandoff: 'PASS', reload: 'PASS', shutdownMs };
  } finally {
    await context.close();
    if (server.listening) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  }
}
