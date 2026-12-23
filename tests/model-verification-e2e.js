import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function checkModelVerification(createApp, config, output) {
  const { createModelVerifier } = await import('../server/dist/resource-integrity.js');
  const root = join(output, 'model-fixture');
  const model = 'fixture:latest';
  const hash = data => createHash('sha256').update(data).digest('hex');
  const weights = 'fixture weights';
  const blob = join(root, 'blobs', 'sha256-' + hash(weights));
  const manifest = join(root, 'manifests/registry.ollama.ai/library/fixture/latest');
  const bytes = JSON.stringify({
    config: { digest: 'sha256:' + hash('{}') },
    layers: [{ mediaType: 'application/vnd.ollama.image.model', digest: 'sha256:' + hash(weights) }],
  });
  await mkdir(dirname(manifest), { recursive: true });
  await mkdir(dirname(blob));
  await writeFile(join(root, 'resource-hashes.json'), JSON.stringify({
    format: 1, platform: process.platform, arch: process.arch, models: {},
  }));
  await writeFile(manifest, bytes);
  await writeFile(join(root, 'blobs', 'sha256-' + hash('{}')), '{}');
  await writeFile(blob, weights);

  let digest = hash(bytes);
  let chats = 0;
  const fetcher = async url => {
    if (url.pathname === '/api/tags') return Response.json({ models: [{ name: model, digest, capabilities: ['completion'] }] });
    assert.equal(url.pathname, '/api/chat');
    chats++;
    return Response.json({ message: { content: '완료' }, done: true });
  };
  const checks = {};
  async function session(scenario) {
    const server = createApp(config, fetcher, createModelVerifier(root, root)).listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      await scenario(async (name, expected) => {
        const before = chats;
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/student/run`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
          body: JSON.stringify({ model, prompt: '한 단어로 답하세요.' }), signal: AbortSignal.timeout(5000),
        });
        const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
        const final = events.pop();
        if (expected === 'blocked') {
          assert.equal(final.error?.code, 'SERVICE_UNAVAILABLE', name);
          assert.equal(chats, before, name);
        } else {
          assert.deepEqual(final, { model, output: '완료' }, name);
          assert.equal(chats, before + 1, name);
          const progress = events.filter(event => event.stage === 'verifying').map(event => event.percent);
          if (expected === 'reuse') assert.deepEqual(progress, [100], name);
          else assert(progress[0] === 0 && progress.at(-1) === 100, name);
          assert.equal(events.some(event => event.stage === 'registering'), name === 'first', name);
        }
        checks[name] = expected;
      });
    } finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  }

  await session(async run => {
    await run('first', 'full');
    await run('repeat', 'reuse');
    await utimes(blob, 1000, 1000);
    await run('modifiedTime', 'full');
    await writeFile(blob, weights.slice(0, -1) + '!');
    await run('sameSizeTamper', 'blocked');
    await writeFile(blob, weights);
    await run('restored', 'full');
    digest = hash('different');
    await run('digestMismatch', 'blocked');
    digest = hash(bytes);
    await run('recovered', 'full');
    await run('repeatAfterRecovery', 'reuse');
  });
  await session(run => run('restart', 'full'));
  return { result: 'PASS', ollama: 'mock', chats, checks };
}
