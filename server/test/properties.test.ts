import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getModels } from '../../client/src/api.ts';
import { readConfig } from '../src/config.ts';
import { revisionRequest, studentRequest } from '../src/schemas/requests.ts';

const model = 'granite4.2:3b';
const base = { model, prompt: 'task', studentOutput: 'output', feedback: 'feedback' };
const bounds = { prompt: 8000, studentOutput: 16000, feedback: 4000 } as const;

test('속성: 문자열 필드는 trim 후 경계 안의 값만 받고 다른 필드를 전달하지 않는다', () => {
  for (const [field, limit] of Object.entries(bounds)) {
    for (const atom of ['x', '한', '🧪']) for (const length of [0, 1, limit - 1, limit, limit + 1]) {
      const characters = atom.repeat(Math.floor(length / atom.length)) + 'x'.repeat(length % atom.length);
      for (const pad of ['', ' \t\n', '\u00a0']) {
        const revised = revisionRequest.safeParse({ ...base, [field]: pad + characters + pad });
        const accepted = (length >= 1 || field === 'feedback') && length <= limit;
        assert.equal(revised.success, accepted, `${field} ${length}`);
        if (revised.success) assert.deepEqual(revised.data, { ...base, [field]: characters });
        if (field === 'prompt') assert.equal(studentRequest.safeParse({ model, prompt: pad + characters + pad }).success, accepted);
      }
    }
    for (const value of [null, undefined, 1, true, ['x'], { text: 'x' }]) {
      assert.equal(revisionRequest.safeParse({ ...base, [field]: value }).success, false);
    }
  }
  for (const extra of ['history', 'apiKey', 'url', 'result']) {
    assert.equal(revisionRequest.safeParse({ ...base, [extra]: 'x' }).success, false);
    assert.equal(studentRequest.safeParse({ model, prompt: 'x', [extra]: 'x' }).success, false);
  }
  const validIds = ['granite4.2:3b', 'qwen3.5:4b', 'qwen2.5-coder:7b', 'my-team/custom:v1', 'qwen4:35b-a3b'];
  for (const id of [...validIds, '', 'model:cloud', '../model:1', 'model:../x', 'granite4.2:3b ']) {
    const allowed = validIds.includes(id);
    assert.equal(studentRequest.safeParse({ model: id, prompt: 'x' }).success, allowed);
    assert.equal(revisionRequest.safeParse({ ...base, model: id }).success, allowed);
  }
});

test('속성: Ollama 연결 주소는 포트와 무관하게 지정된 HTTP 루프백 루트로 제한', () => {
  for (const protocol of ['http', 'https']) for (const host of ['localhost', '127.0.0.1', '[::1]', '192.168.0.2', 'example.invalid']) {
    for (const tail of ['', '/other', '/?name=test', '/#test']) {
      const env = { OLLAMA_BASE_URL: `${protocol}://${host}:11434${tail}` };
      const accepted = protocol === 'http' && !tail && ['localhost', '127.0.0.1', '[::1]'].includes(host);
      if (accepted) assert.equal(readConfig(env).ollamaBaseUrl, env.OLLAMA_BASE_URL);
      else assert.throws(() => readConfig(env), /OLLAMA_BASE_URL/);
    }
  }
});

test('속성: 오류 JSON 모양과 무관하게 프론트에 읽을 수 있는 메시지 반환', async (t) => {
  let response: unknown;
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(response), { status: 503 }));
  for (const invalid of [null, [], {}, false, 0, 'text', { error: null }, { error: { message: 42 } }]) {
    response = invalid;
    await assert.rejects(getModels(), { message: '요청을 처리하지 못했습니다.' });
  }
  response = { error: { message: '모델을 이용할 수 없습니다.' } };
  await assert.rejects(getModels(), { message: '모델을 이용할 수 없습니다.' });
});
