import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, rename, utimes, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function checkModelVerification(createApp, config, output) {
  const { createModelVerifier } = await import('../server/dist/resource-integrity.js');
  const root = join(output, 'model-fixture');
  let model = 'fixture:latest';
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
  const ledger = join(root, 'resource-hashes.json');
  const original = JSON.stringify({
    format: 1, platform: process.platform, arch: process.arch, models: {},
  });
  await writeFile(ledger, original);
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
  async function session(scenario, idleMs) {
    const server = createApp(config, fetcher, createModelVerifier(root, root, idleMs)).listen(0, '127.0.0.1');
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
          if (name === 'digestMismatch') {
            assert(!events.some(event => event.stage === 'verifying'), 'digest 불일치 시 전체 검증 시작');
          }
        } else {
          assert.deepEqual(final, { model, output: '완료' }, name);
          assert.equal(chats, before + 1, name);
          const progress = events.filter(event => event.stage === 'verifying').map(event => event.percent);
          if (expected === 'reuse') assert.deepEqual(progress, [100], name);
          else assert(progress[0] === 0 && progress.at(-1) === 100, name);
          assert.equal(events.some(event => event.stage === 'registering'), expected === 'register', name);
        }
        checks[name] = expected;
      });
    } finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  }

  await session(async run => {
    await run('first', 'register');
    await run('repeat', 'reuse');
    await writeFile(ledger, original.replace('"format":1', '"format":0'));
    await run('changedLedger', 'blocked');
    await writeFile(ledger, original);
    await run('ledgerRestored', 'full');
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
    for (let i = 1; i <= 8; i++) {
      if (i === 8) {
        model = 'fixture:latest';
        await run('refreshRecent', 'reuse');
      }
      model = 'fixture:v' + i;
      await writeFile(join(dirname(manifest), 'v' + i), bytes);
      await run('newModel' + i, 'register');
    }
    model = 'fixture:latest';
    await run('recentRetained', 'reuse');
    model = 'fixture:v1';
    const pin = join(root, '.model-hashes', hash(model) + '.json');
    await rename(pin, pin + '.held');
    try {
      await run('missingPinAfterEviction', 'blocked');
    } finally {
      await rename(pin + '.held', pin);
    }
    await run('oldestEvicted', 'full');
    model = 'fixture:latest';
  });
  await session(async run => {
    await run('restart', 'full');
    await delay(150);
    await run('idleExpired', 'full');
  }, 75);
  // 기록은 registry manifest, 설치본은 그 사본 레이어를 덧붙인 형식
  const copyType = 'application/vnd.docker.distribution.manifest.v2+json';
  const registry = JSON.parse(bytes);
  const copy = join(root, 'blobs', 'sha256-' + hash(bytes));
  const installed = join(dirname(manifest), 'embedded');
  const embedded = { ...registry, layers: [...registry.layers, { mediaType: copyType, digest: 'sha256:' + hash(bytes) }] };
  await writeFile(ledger, JSON.stringify({ ...JSON.parse(original), models: { 'fixture:embedded': {
    source: 'https://registry.ollama.ai/v2/library/fixture/manifests/embedded',
    files: { 'manifests/registry.ollama.ai/library/fixture/embedded': hash(bytes),
      ['blobs/sha256-' + hash('{}')]: hash('{}'), ['blobs/sha256-' + hash(weights)]: hash(weights) },
  } } }));
  await writeFile(copy, bytes);
  await writeFile(installed, JSON.stringify(embedded));
  model = 'fixture:embedded';
  digest = hash(bytes);
  await session(async run => {
    await run('embeddedCopy', 'full');
    await run('embeddedRepeat', 'reuse');
    await writeFile(installed, JSON.stringify({ ...embedded, extra: true }));
    await run('embeddedExtraField', 'blocked');
    await writeFile(installed, JSON.stringify({ ...embedded, layers: [...embedded.layers, embedded.layers.at(-1)] }));
    await run('embeddedExtraLayer', 'blocked');
    await writeFile(installed, JSON.stringify(embedded));
    await writeFile(copy, bytes.replace('config', 'confiG'));
    await run('embeddedCopyTamper', 'blocked');
    await writeFile(copy, bytes);
    await run('embeddedRestored', 'full');
  });
  return { result: 'PASS', ollama: 'mock', chats, checks };
}
