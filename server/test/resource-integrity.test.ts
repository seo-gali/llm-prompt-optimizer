import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  dependencyFiles, hashBytes, hashFile, modelFiles, projectRoot,
  verifyDependencies, verifyModelFiles, verifyOllamaModel,
} from '../src/resource-integrity.ts';

async function fixture(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'optimizer-integrity-'));
  try {
    await mkdir(join(root, 'node_modules/example'), { recursive: true });
    await writeFile(join(root, 'node_modules/example/index.js'), 'export const value = 1;');
    await writeFile(join(root, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
    await writeFile(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
    await run(root);
  } finally {
    assert.equal(dirname(root), resolve(tmpdir()));
    assert(root.startsWith(join(tmpdir(), 'optimizer-integrity-')));
    await rm(root, { recursive: true, force: true });
  }
}

async function record(root: string, models = {}) {
  await writeFile(join(root, 'resource-hashes.json'), JSON.stringify({
    format: 1, platform: process.platform, arch: process.arch,
    lockfileSha256: await hashFile(join(root, 'pnpm-lock.yaml')),
    workspaceSha256: await hashFile(join(root, 'pnpm-workspace.yaml')),
    files: await dependencyFiles(root), models,
  }));
}

test('속성: 검증한 파일 집합과 바이트가 동일할 때만 설치 통과', async () => {
  for (const change of ['modify', 'add', 'remove']) for (const length of [0, 1, 31, 512, 2049]) await fixture(async (root) => {
    const entry = join(root, 'node_modules/example/index.js');
    await writeFile(entry, Buffer.alloc(length, 97));
    await record(root);
    assert.equal(await verifyDependencies(root), 1);
    if (change === 'modify') await writeFile(entry, Buffer.alloc(Math.max(1, length), 98));
    if (change === 'add') await writeFile(join(root, 'node_modules/example/extra.js'), 'extra');
    if (change === 'remove') await rm(entry);
    await assert.rejects(verifyDependencies(root), /해시 불일치|파일 누락\/추가|설치된 의존성이 없습니다/);
  });
});

test('속성: 크기·파일 읽기 방식과 무관하게 SHA-256 원본과 일치', async () => {
  await fixture(async (root) => {
    const path = join(root, 'bytes');
    const limit = 2 * 1024 ** 2;
    for (const length of [0, 1, 63, 64, 65, limit - 1, limit, limit + 1, limit * 2]) {
      const data = Buffer.from(Uint8Array.from({ length }, (_, i) => (i * 73 + length) % 256));
      await writeFile(path, data);
      assert.equal(await hashFile(path), createHash('sha256').update(data).digest('hex'));
    }
  });
});

test('해시 기록 누락, lock 변경, 다른 플랫폼 차단', async () => {
  await fixture(async (root) => {
    await assert.rejects(verifyDependencies(root), /ENOENT/);
    await record(root);
    await writeFile(join(root, 'pnpm-lock.yaml'), 'modified: true\n');
    await assert.rejects(verifyDependencies(root), /pnpm-lock.yaml 해시 불일치/);
    await record(root);
    const file = join(root, 'resource-hashes.json');
    const data = JSON.parse(await readFile(file, 'utf8'));
    data.platform = 'other';
    await writeFile(file, JSON.stringify(data));
    await assert.rejects(verifyDependencies(root), /운영체제\/아키텍처 불일치/);
  });
});

test('모델 manifest·blob 바이트 검증, 변조·범위 밖 파일·미기록 모델 차단', async () => {
  await fixture(async (root) => {
    const directory = join(root, 'models');
    const model = 'qwen3.5:4b';
    const manifest = 'manifests/registry.ollama.ai/library/qwen3.5/4b';
    const payload = 'synthetic model bytes';
    const digest = hashBytes(payload);
    await mkdir(join(directory, 'blobs'), { recursive: true });
    await mkdir(dirname(join(directory, manifest)), { recursive: true });
    await writeFile(join(directory, `blobs/sha256-${digest}`), payload);
    await writeFile(join(directory, manifest), JSON.stringify({ config: { digest: `sha256:${digest}` }, layers: [] }));
    const { apiDigest, ...resource } = await modelFiles(model, directory);
    await record(root, { [model]: resource });
    assert.equal(await verifyOllamaModel(model, root, directory), apiDigest);
    assert.equal(apiDigest, resource.files[manifest]);
    await assert.rejects(verifyOllamaModel('qwen2.5-coder:7b', root, directory), /모델 해시 기록 없음/);
    await writeFile(join(root, 'outside.txt'), payload);
    await assert.rejects(verifyModelFiles({ '../outside.txt': digest }, directory), /경로 범위 초과/);
    await writeFile(join(directory, `blobs/sha256-${digest}`), 'tampered');
    await assert.rejects(verifyOllamaModel(model, root, directory), /해시 불일치/);
    await writeFile(join(directory, `blobs/sha256-${digest}`), payload);
    await writeFile(join(directory, manifest), '{}');
    await assert.rejects(verifyOllamaModel(model, root, directory), /해시 불일치/);
  });
});

test('Ollama가 내장 registry manifest를 보고하면 검증된 blob digest 사용', async () => {
  await fixture(async (root) => {
    const model = 'granite4.2:3b';
    const manifest = 'manifests/registry.ollama.ai/library/granite4.2/3b';
    const payload = '{}';
    const digest = hashBytes(payload);
    const blob = join(root, `blobs/sha256-${digest}`);
    await mkdir(dirname(blob), { recursive: true });
    await mkdir(dirname(join(root, manifest)), { recursive: true });
    await writeFile(blob, payload);
    await writeFile(join(root, manifest), JSON.stringify({
      config: { digest: `sha256:${digest}` },
      layers: [{ mediaType: 'application/vnd.docker.distribution.manifest.v2+json', digest: `sha256:${digest}` }],
    }));
    const { apiDigest, ...resource } = await modelFiles(model, root);
    assert.notEqual(resource.files[manifest], digest);
    assert.equal(apiDigest, digest);
    await record(root, { [model]: resource });
    assert.equal(await verifyOllamaModel(model, root, root), digest);
    for (const reported of [digest, resource.files[manifest], hashBytes('unrelated'), undefined]) {
      assert.equal(await verifyOllamaModel(model, root, root, reported), reported === resource.files[manifest] ? reported : digest);
    }
    await writeFile(blob, 'changed');
    await assert.rejects(verifyOllamaModel(model, root, root), /해시 불일치/);
  });
});

test('기존 해시 기록 자동 덮어쓰기 거절', async () => {
  const file = join(projectRoot, 'resource-hashes.json');
  const before = await hashFile(file);
  const result = spawnSync(process.execPath, ['scripts/resources.mjs', 'record'], { cwd: projectRoot, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /자동 덮어쓰기는 허용하지 않습니다/);
  assert.equal(await hashFile(file), before);
});
