import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.ts';
import { readConfig } from '../src/config.ts';
import { createOllamaClient, type ModelVerifier } from '../src/services/ollama-client.ts';

const config = readConfig({});
const student = { model: 'qwen3.5:4b' as const, prompt: '원래 작업' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const testDigest = 'a'.repeat(64);
const tags = { models: ['qwen3.5:4b', 'qwen2.5-coder:7b', 'granite4.2:3b', 'qwen3-embedding:0.6b'].map(name => ({
  name, digest: testDigest, capabilities: name.includes('embedding') ? ['embedding'] : name.startsWith('granite') ? ['completion', 'thinking'] : ['completion'],
})) };
async function withApi(fetcher: typeof fetch, run: (base: string) => Promise<void>, settings = config, verifyModel: ModelVerifier = async () => testDigest) {
  const server = createApp(settings, fetcher, verifyModel).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
}

const post = (base: string, path: string, body: unknown) => fetch(`${base}/api${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('Student 실행과 동일 Student 재실행, Ollama 밖으로 요청하지 않음', async () => {
  const calls: { url: string; body: any }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url: String(url), body });
    if (String(url).endsWith('/api/tags')) return json(tags);
    if (String(url).endsWith('/api/chat')) return json({ done: true, message: { content: `결과: ${body.messages[0].content}` } });
    throw new Error('외부 요청 금지 ' + url);
  };
  await withApi(fetcher, async (base) => {
    const list = await (await fetch(`${base}/api/models`)).json();
    assert.deepEqual(list.models, [{ id: 'qwen3.5:4b', available: true }, { id: 'qwen2.5-coder:7b', available: true }, { id: 'granite4.2:3b', available: true }]);
    for (const model of ['qwen3.5:4b', 'qwen2.5-coder:7b', 'granite4.2:3b']) {
      const response = await post(base, '/student/run', { model, prompt: ' 원래 작업 ' });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { model, output: '결과: 원래 작업' });
      assert.equal(calls.at(-1)?.body.think, model === 'granite4.2:3b' ? false : undefined);
    }
    const rerun = await post(base, '/student/run', { ...student, prompt: '사용자가 편집한 수정안' });
    assert.equal(rerun.status, 200);
    const chat = calls.at(-1)!;
    assert.deepEqual(chat.body, { model: student.model, messages: [{ role: 'user', content: '사용자가 편집한 수정안' }], stream: true });
    assert(calls.every(call => call.url.startsWith(config.ollamaBaseUrl)));
    // 상위 모델 요청은 사용자가 직접 하므로 서버 경로 없음
    assert.equal((await post(base, '/prompts/revise', student)).status, 404);
  });
});

test('잘못된 입력, 초과 길이, JSON·본문 제한과 외부 출처 차단', async () => {
  let calls = 0;
  await withApi(async () => { calls++; throw new Error('업스트림 접근 금지'); }, async (base) => {
    const invalid = [
      { ...student, model: '../outside:tag' }, { ...student, prompt: ' ' },
      { ...student, prompt: 'x'.repeat(8001) }, { ...student, url: 'https://untrusted.example' },
    ];
    for (const body of invalid) assert.equal((await post(base, '/student/run', body)).status, 400);
    for (const body of ['{', JSON.stringify({ prompt: 'x'.repeat(140000) })]) {
      const response = await fetch(`${base}/api/student/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, 'INVALID_INPUT');
    }
    const foreign = await fetch(`${base}/api/models`, { headers: { Origin: 'https://untrusted.example' } });
    assert.equal(foreign.status, 400);
    assert.equal(calls, 0);
  });
});

test('Ollama 연결 실패·모델 없음·공백/미완료/비정상 응답·타임아웃', async () => {
  const cases = [
    { code: 'SERVICE_UNAVAILABLE', status: 503, fetcher: async () => { throw new TypeError('private-upstream-error'); } },
    { code: 'UPSTREAM_TIMEOUT', status: 504, fetcher: async () => { throw new DOMException('timeout', 'TimeoutError'); } },
    { code: 'MODEL_NOT_FOUND', status: 404, fetcher: async () => json({ models: [] }) },
    { code: 'UPSTREAM_ERROR', status: 502, fetcher: async () => new Response('invalid JSON') },
    { code: 'UPSTREAM_ERROR', status: 502, fetcher: async () => json({ models: 'invalid' }) },
    ...[{ done: true, message: { content: ' ' } }, { done: false, message: { content: 'partial' } }].map((body) => ({
      code: 'UPSTREAM_ERROR', status: 502,
      fetcher: async (url: RequestInfo | URL) => String(url).endsWith('/api/tags') ? json(tags) : json(body),
    })),
  ];
  for (const item of cases) await withApi(item.fetcher, async (base) => {
    const response = await post(base, '/student/run', student);
    assert.equal(response.status, item.status);
    const body = await response.text();
    assert.equal(JSON.parse(body).error.code, item.code);
    assert.ok(!body.includes('private-upstream-error'));
  });
});

test('Ollama 실제 AbortSignal 타임아웃', async () => {
  const blockedFetch: typeof fetch = async (_url, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason), { once: true });
  });
  const keepAlive = setInterval(() => {}, 1000);
  try { await assert.rejects(createOllamaClient(config.ollamaBaseUrl, blockedFetch, 20).models(), { code: 'UPSTREAM_TIMEOUT' }); }
  finally { clearInterval(keepAlive); }
});

test('서버 설정: 로컬 URL만 허용, 오류에 값 비노출', () => {
  const credentialUrl = Object.assign(new URL('http://localhost'), { username: 'user', password: 'password' }).href;
  for (const url of ['https://untrusted.example', 'http://192.168.0.2:11434', credentialUrl, 'http://localhost/path', 'http://127.0.0.1?query=1']) {
    assert.throws(() => readConfig({ OLLAMA_BASE_URL: url }), /OLLAMA_BASE_URL/);
  }
  for (const port of ['0', '65536', 'wrong']) assert.throws(() => readConfig({ PORT: port }), /PORT/);
  assert.equal(readConfig({}).port, 3001);
  assert.equal(readConfig({ OLLAMA_BASE_URL: 'http://[::1]:11434' }).ollamaBaseUrl, 'http://[::1]:11434');
});

test('속성: 설치·원본 검증·digest 일치 조건이 모두 참일 때만 Ollama 추론', async () => {
  for (const installed of [false, true]) for (const verified of [false, true]) {
    for (const digest of [testDigest, 'b'.repeat(64), '', undefined]) {
      let chatCalls = 0;
      await withApi(async (url) => {
        if (String(url).endsWith('/api/tags')) return json({ models: installed ? [{ name: student.model, digest, capabilities: ['completion'] }] : [] });
        chatCalls++;
        return json({ done: true, message: { content: '검증 성공' } });
      }, async (base) => {
        const response = await post(base, '/student/run', student);
        const allowed = installed && verified && digest === testDigest;
        assert.equal(response.status, allowed ? 200 : installed ? 503 : 404);
        assert.equal(chatCalls, Number(allowed));
        assert(!((await response.text()).includes('private-model-path')));
      }, config, async (_model, reported) => {
        assert.equal(reported, digest);
        if (!verified) throw new Error('private-model-path');
        return testDigest;
      });
    }
  }
});
