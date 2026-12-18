import assert from 'node:assert/strict';
import { createHash, hash } from 'node:crypto';
import { open, readFile, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const modelDirectory = () => process.env.OLLAMA_MODELS || resolve(homedir(), '.ollama/models');
export const supportedModels = ['qwen3.5:4b', 'qwen2.5-coder:7b', 'granite4.2:3b'] as const;
const portable = (path: string) => path.split(sep).join('/');

type Fingerprint = { kind: 'file' | 'link'; sha256: string };
type ModelFiles = { source: string; files: Record<string, string> };
export type ResourceHashes = {
  format: 1;
  recordedAt: string;
  platform: string;
  arch: string;
  lockfileSha256: string;
  workspaceSha256: string;
  packages: { path: string; version: string; source: string; integrity: string }[];
  files: Record<string, Fingerprint>;
  models: Record<string, ModelFiles>;
};

export function hashBytes(bytes: Uint8Array | string) {
  return hash('sha256', bytes, 'hex');
}

export async function hashFile(path: string) {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    if (size <= 2 * 1024 ** 2) {
      const bytes = Buffer.allocUnsafe(size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) return hashBytes(bytes.subarray(0, offset));
        offset += bytesRead;
      }
    }
    const digest = createHash('sha256');
    for await (const chunk of file.createReadStream({ start: 0, highWaterMark: 1024 ** 2, autoClose: false })) digest.update(chunk);
    return digest.digest('hex');
  } finally {
    await file.close();
  }
}

async function within(root: string, path: string) {
  const actual = await realpath(resolve(root, path));
  const local = relative(await realpath(root), actual);
  assert(!isAbsolute(local) && local !== '..' && !local.startsWith(`..${sep}`), `리소스 경로 범위 초과: ${path}`);
  return actual;
}

export async function dependencyFiles(root = projectRoot) {
  const files: ResourceHashes['files'] = {};
  const entries = [];
  for (const directory of ['node_modules', 'client/node_modules', 'server/node_modules']) {
    try {
      await within(root, directory);
    } catch (error) {
      if (directory !== 'node_modules' && (error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    const installed = await readdir(resolve(root, directory), { recursive: true, withFileTypes: true });
    for (const entry of installed) {
      if (entry.isDirectory()) continue;
      const entryPath = portable(relative(resolve(root, directory), resolve(entry.parentPath, entry.name)));
      // Package-manager metadata and launchers.
      if (entryPath.startsWith('.bin/') || ['.modules.yaml', '.pnpm/lock.yaml', '.pnpm-workspace-state-v1.json'].includes(entryPath)) continue;
      entries.push(entry);
    }
  }
  assert(entries.length > 0, '설치된 의존성이 없습니다.');
  for (let offset = 0; offset < entries.length; offset += 16) {
    const batch = await Promise.all(entries.slice(offset, offset + 16).map(async entry => {
      const full = resolve(entry.parentPath, entry.name);
      const path = portable(relative(root, full));
      const link = entry.isSymbolicLink();
      assert(link || entry.isFile(), `지원하지 않는 리소스: ${path}`);
      const sha256 = link
        ? hashBytes(portable(relative(root, await within(root, path))))
        : await hashFile(full);
      return [path, { kind: link ? 'link' : 'file', sha256 }] as const;
    }));
    for (const [path, fingerprint] of batch) files[path] = fingerprint;
  }
  return files;
}

async function hashes(root: string) {
  const record = JSON.parse(await readFile(resolve(root, 'resource-hashes.json'), 'utf8')) as ResourceHashes;
  assert(record.format === 1 && record.platform === process.platform && record.arch === process.arch, '해시 기록 형식 또는 운영체제/아키텍처 불일치');
  return record;
}

export async function verifyDependencies(root = projectRoot) {
  const record = await hashes(root);
  assert(await hashFile(resolve(root, 'pnpm-lock.yaml')) === record.lockfileSha256, 'pnpm-lock.yaml 해시 불일치');
  assert(await hashFile(resolve(root, 'pnpm-workspace.yaml')) === record.workspaceSha256, 'pnpm-workspace.yaml 해시 불일치');
  const actual = await dependencyFiles(root);
  const paths = new Set([...Object.keys(record.files), ...Object.keys(actual)]);
  for (const path of paths) {
    assert(actual[path]?.kind === record.files[path]?.kind && actual[path]?.sha256 === record.files[path]?.sha256, `의존성 해시 불일치 또는 파일 누락/추가: ${path}`);
  }
  return Object.keys(actual).length;
}

export async function modelFiles(model: string, directory = modelDirectory()) {
  assert(supportedModels.includes(model as typeof supportedModels[number]), '허용되지 않은 Student 모델');
  const [name, tag] = model.split(':');
  const manifest = `manifests/registry.ollama.ai/library/${name}/${tag}`;
  const bytes = await readFile(await within(directory, manifest));
  const data = JSON.parse(bytes.toString('utf8')) as {
    config: { digest: string };
    layers: { digest: string; mediaType?: string }[];
  };
  assert(data.config && Array.isArray(data.layers), `Ollama manifest 형식 오류: ${model}`);
  const files: Record<string, string> = { [manifest]: hashBytes(bytes) };
  for (const item of [data.config, ...data.layers]) {
    assert(typeof item.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(item.digest), `Ollama blob 해시 형식 오류: ${model}`);
    files[`blobs/${item.digest.replace(':', '-')}`] = item.digest.slice(7);
  }
  // Ollama can report the digest of the registry manifest embedded as a layer.
  const registryManifest = data.layers.find((layer) => layer.mediaType === 'application/vnd.docker.distribution.manifest.v2+json');
  return {
    source: `https://registry.ollama.ai/v2/library/${name}/manifests/${tag}`,
    files,
    apiDigest: registryManifest?.digest.slice(7) ?? files[manifest],
  };
}

export async function verifyModelFiles(files: Record<string, string>, directory: string) {
  for (const [path, expected] of Object.entries(files)) {
    assert(/^[a-f0-9]{64}$/.test(expected), `잘못된 해시 기록: ${path}`);
    assert(await hashFile(await within(directory, path)) === expected, `Ollama 리소스 해시 불일치: ${path}`);
  }
}

export async function verifyOllamaModel(model: string, root = projectRoot, directory = modelDirectory(), reportedDigest?: string) {
  const record = await hashes(root);
  const expected = record.models[model];
  assert(expected, `모델 해시 기록 없음: ${model}`);
  await verifyModelFiles(expected.files, directory);
  const { apiDigest, ...actual } = await modelFiles(model, directory);
  assert.deepEqual(actual, expected, `모델 리소스 목록 불일치: ${model}`);
  const localManifest = Object.keys(actual.files).find((path) => path.startsWith('manifests/'))!;
  return reportedDigest && reportedDigest === actual.files[localManifest] ? reportedDigest : apiDigest;
}
