import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

export async function checkSlowStudent(createApp, config) {
  const model = 'slow-local:latest';
  const digest = 'b'.repeat(64);
  const idleMs = 800;
  let chats = 0;
  const fetcher = async (url, { body, signal }) => {
    assert.equal(url.origin, new URL(config.ollamaBaseUrl).origin);
    if (url.pathname === '/api/tags') {
      return Response.json({ models: [{ name: model, capabilities: ['completion'], digest }] });
    }
    assert.equal(url.pathname, '/api/chat');
    assert.equal(JSON.parse(body).stream, true);
    chats++;
    return new Response(new ReadableStream({
      async start(controller) {
        signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
        const line = (content, done) => JSON.stringify({ message: { content }, done }) + '\n';
        const first = Buffer.from(line('한글 ', false));
        const split = first.indexOf('한') + 1;
        controller.enqueue(first.subarray(0, split));
        controller.enqueue(first.subarray(split));
        if (chats === 2) return;
        if (chats === 3 || chats === 5) return controller.close();
        for (const word of ['응', '답', ' 완성']) {
          await delay(idleMs / 2);
          controller.enqueue(Buffer.from(line(word, false)));
        }
        controller.enqueue(Buffer.from(line('', true)));
        controller.close();
      },
    }));
  };
  const server = createApp(config, fetcher, async (_id, _digest, _signal, report) => {
    report?.({ stage: 'verifying', percent: 53 });
    return digest;
  }, idleMs).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const run = (accept = 'application/json') => fetch(`http://127.0.0.1:${server.address().port}/api/student/run`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: accept },
      body: JSON.stringify({ model, prompt: '긴 작업' }), signal: AbortSignal.timeout(5000),
    });
    const started = Date.now();
    const result = await run();
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { model, output: '한글 응답 완성' });
    const elapsedMs = Date.now() - started;
    assert(elapsedMs > idleMs);
    for (const [status, code] of [[504, 'UPSTREAM_TIMEOUT'], [502, 'UPSTREAM_ERROR']]) {
      const failed = await run();
      assert.equal(failed.status, status);
      assert.equal((await failed.json()).error.code, code);
    }
    for (const success of [true, false]) {
      const response = await run('application/x-ndjson');
      assert.match(response.headers.get('content-type'), /^application\/x-ndjson/);
      const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
      const final = events.pop();
      assert.deepEqual(events.slice(0, 3), [{ stage: 'checking' }, { stage: 'verifying', percent: 53 }, { stage: 'waiting' }]);
      assert.deepEqual(events[3], { stage: 'generating', characters: 3 });
      assert(events.slice(3).every(event => event.stage === 'generating' && Object.keys(event).length === 2));
      if (success) assert.deepEqual(final, { model, output: '한글 응답 완성' });
      else assert.equal(final.error.code, 'UPSTREAM_ERROR');
    }
    assert.equal(chats, 5);
    return { result: 'PASS', ollama: 'mock', idleMs, elapsedMs, stalled: 504, incomplete: 502, progress: 'PASS' };
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
