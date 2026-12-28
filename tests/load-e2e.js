import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, open } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { listenLocal } from '../server/dist/local-server.js';
import { verifyModelFiles } from '../server/dist/resource-integrity.js';

// 빌드 서버의 동시 요청, 연결 중단, 비정상 응답 시험
export async function checkLoad(createApp, config, output) {
  const started = performance.now();
  const digest = 'a'.repeat(64);
  const names = Array.from({ length: 200 }, (_, i) => `load:m${i}`);
  let chat = () => new Response(JSON.stringify({ message: { content: '완료' }, done: true }) + '\n');
  let showing = 0;
  let showPeak = 0;
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname;
    if (path === '/api/tags') return Response.json({ models: names.map(name => ({ name, digest })) });
    if (path === '/api/show') {
      showPeak = Math.max(showPeak, ++showing);
      await delay(1);
      showing--;
      return Response.json({ capabilities: ['completion'] });
    }
    assert.equal(path, '/api/chat');
    return chat(options.signal);
  };
  const server = listenLocal(createApp(config, fetcher, async () => digest), 0);
  const log = console.info;
  console.info = () => {};
  try {
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const run = (body = { model: names[0], prompt: '부하' }, signal = AbortSignal.timeout(20_000)) => fetch(origin + '/api/student/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body), signal,
    });
    const status = async response => { await response.arrayBuffer(); return response.status; };

    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const normal = chat;
    chat = async () => { await gate; return normal(); };
    const burst = [run().then(status)];
    await delay(100);
    // Windows 접속 대기열 한도 안에서 100건씩 전송
    for (let wave = 0; wave < 5; wave++) {
      const sent = Array.from({ length: wave ? 100 : 99 }, () => run().then(status));
      burst.push(...sent);
      await Promise.all(sent);
    }
    release();
    const statuses = await Promise.all(burst);
    assert.equal(statuses.filter(code => code === 200).length, 1, '동시 실행은 1건만 허용');
    assert.equal(statuses.filter(code => code === 429).length, 499);
    chat = normal;

    for (let batch = 0; batch < 10; batch++) {
      const results = await Promise.all(Array.from({ length: 20 }, async () => {
        const response = await fetch(origin + '/api/models');
        return [response.status, (await response.json()).models.length];
      }));
      assert(results.every(([code, count]) => code === 200 && count === names.length), '모델 목록 동시 조회');
    }
    assert(showPeak <= 8 * 20, '요청당 기능 조회 동시 수 8 이하');

    const timers = () => process.getActiveResourcesInfo().filter(kind => kind === 'Timeout').length;
    const baseline = timers();
    const aborts = 200;
    for (let i = 0; i < aborts; i++) {
      const reached = Promise.withResolvers();
      chat = signal => {
        reached.resolve(signal);
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      };
      const controller = new AbortController();
      const pending = run(undefined, controller.signal).catch(() => {});
      const upstream = await reached.promise;
      const cancelled = once(upstream, 'abort', { signal: AbortSignal.timeout(5000) });
      controller.abort();
      await Promise.all([pending, cancelled]);
    }
    chat = normal;
    await delay(50);
    assert.equal(await status(await run()), 200, '중단 반복 후 정상 실행');
    assert(timers() <= baseline + 2, `타이머 누적 ${baseline} -> ${timers()}`);

    const stream = chunks => () => new Response(new ReadableStream({
      start(controller) { for (const chunk of chunks) controller.enqueue(Buffer.from(chunk)); controller.close(); },
    }));
    const line = content => JSON.stringify({ message: { content }, done: false }) + '\n';
    const upstreamCases = {
      '깨진 UTF-8': [stream([[0xff, 0xfe, 0x0a]]), 502],
      '잘린 응답': [stream([line('일부')]), 502],
      '빈 응답': [stream([]), 502],
      'JSON 아님': [stream(['oops\n']), 502],
      '한도 초과 답변': [stream([line('x'.repeat(2 ** 19)), line('x'.repeat(2 ** 19)), line('x')]), 502],
      '개행 없는 대용량': [stream(['x'.repeat(2 ** 20), 'x'.repeat(2 ** 20), 'x']), 502],
      'HTTP 500': [() => new Response('fail', { status: 500 }), 502],
      '연결 거부': [() => { throw new TypeError('fetch failed'); }, 503],
    };
    for (const [name, [reply, expected]] of Object.entries(upstreamCases)) {
      chat = reply;
      assert.equal(await status(await run()), expected, name);
    }
    chat = normal;

    const invalid = ['', '{', '[]', 'null', '"text"', {}, { model: names[0] }, { model: '../x:1', prompt: 'a' },
      { model: names[0], prompt: '   ' }, { model: names[0], prompt: 'x'.repeat(8001) }, { model: names[0], prompt: 1 },
      { model: names[0], prompt: 'a', extra: true }, { model: 'x:cloud', prompt: 'a' }, 'x'.repeat(300_000)];
    for (const body of invalid) assert.equal(await status(await run(body)), 400, JSON.stringify(body).slice(0, 60));
    const escaped = await fetch(origin + '/api/prompts/revise', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: names[0], prompt: 'a' + '\u0001'.repeat(7999), studentOutput: 'a' + '\u0001'.repeat(15999), feedback: 'a' + '\u0001'.repeat(3999) }),
    });
    assert.match((await escaped.json()).error.message, /먼저 로컬 Student/, '길이 제한 안의 입력은 본문 크기로 거절하지 않음');

    for (const path of ['/nope', '/%2e%2e/%2e%2e/.env', '/..%5c..%5cpackage.json']) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 404, path);
      assert.match(await response.text(), /페이지를 찾을 수 없습니다/);
    }
    const missing = await fetch(origin + '/api/nope');
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'NOT_FOUND');

    // 대용량 검증 중단 반복 후 파일 핸들 누수 확인
    const directory = await mkdtemp(join(output, 'load-'));
    const warnings = [];
    const onWarning = warning => warnings.push(warning.message);
    process.on('warning', onWarning);
    try {
      const file = await open(join(directory, 'weights'), 'wx');
      await file.truncate(80 * 1024 ** 2);
      await file.close();
      for (let i = 0; i < 10; i++) {
        const controller = new AbortController();
        await assert.rejects(verifyModelFiles({ weights: '0'.repeat(64) }, directory, controller.signal,
          progress => { if (progress.percent >= 5) controller.abort(); }), { name: 'AbortError' });
      }
      setFlagsFromString('--expose-gc');
      runInNewContext('gc')();
      await delay(100);
      assert.deepEqual(warnings.filter(text => /garbage collection/i.test(text)), [], '닫지 않은 파일 핸들');
    } finally {
      process.off('warning', onWarning);
      await rm(directory, { recursive: true, force: true });
    }
    return { result: 'PASS', concurrentRuns: 500, modelListRequests: 200, installedModels: names.length, aborts,
      upstreamCases: Object.keys(upstreamCases).length, invalidBodies: invalid.length, hashAborts: 10, ms: Math.round(performance.now() - started) };
  } finally {
    console.info = log;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
