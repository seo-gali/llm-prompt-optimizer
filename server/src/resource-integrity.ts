import assert from 'node:assert/strict';
import { createHash, hash } from 'node:crypto';
import { constants, type BigIntStats } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import { mkdir, open, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import type { ProgressHandler } from '../../shared/student-progress.js';
import { homedir } from 'node:os';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const modelDirectory = () => process.env.OLLAMA_MODELS || resolve(homedir(), '.ollama/models');
export function isModelId(id: string) {
  return id.length <= 255 && /^(?:[a-z0-9_][a-z0-9_.-]*\/){0,2}[a-z0-9_][a-z0-9_.-]*:[a-z0-9_][a-z0-9_.-]*$/i.test(id)
    && !id.includes('./') && !id.includes('.:') && !id.endsWith('.') && !/[:-]cloud$/i.test(id);
}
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

export async function hashFile(path: string, signal?: AbortSignal, onBytes?: (bytes: number) => void) {
  signal?.throwIfAborted();
  const file = await open(path);
  try {
    const { size } = await file.stat();
    if (size <= 2 * 1024 ** 2) {
      const bytes = Buffer.allocUnsafe(size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) {
          const digest = hashBytes(bytes.subarray(0, offset));
          onBytes?.(offset);
          return digest;
        }
        offset += bytesRead;
      }
    }
    const digest = createHash('sha256');
    // 대용량 모델은 다음 블록을 읽는 동안 현재 블록 해시 계산
    let current = Buffer.allocUnsafe(2 ** 21);
    let next = Buffer.allocUnsafe(current.length);
    let read = await file.read(current);
    while (read.bytesRead) {
      signal?.throwIfAborted();
      const pending = file.read(next);
      digest.update(current.subarray(0, read.bytesRead));
      onBytes?.(read.bytesRead);
      read = await pending;
      [current, next] = [next, current];
    }
    return digest.digest('hex');
  } finally {
    await file.close();
  }
}

// Windows 대형 모델의 순서 보장 선행 읽기
async function hashDirect(path: string, original: BigIntStats, signal?: AbortSignal, onBytes?: (bytes: number) => void) {
  const block = 4 * 1024 ** 2;
  const size = Number(original.size);
  const handles: FileHandle[] = [];
  function checkFile(current: BigIntStats) {
    assert(current.dev === original.dev && current.ino === original.ino && current.size === original.size &&
      current.mtimeNs === original.mtimeNs && current.ctimeNs === original.ctimeNs, '모델 검증 중 파일 변경');
  }
  try {
    for (let i = 0; i < 3; i++) {
      const handle = await open(path, constants.O_RDONLY | constants.O_DIRECT);
      handles.push(handle);
      checkFile(await handle.stat({ bigint: true }));
    }
    const digest = createHash('sha256');
    function read(handle: FileHandle, buffer: Buffer, position: number) {
      const pending = handle.read(buffer, 0, block, position).then(result => result.bytesRead, (error: Error) => error);
      return { handle, buffer, pending };
    }
    const queue = handles.map((handle, index) => {
      // 직접 I/O용 페이지 정렬 버퍼
      const buffer = Buffer.from(new WebAssembly.Memory({ initial: block / 65536 }).buffer);
      return read(handle, buffer, index * block);
    });
    for (let position = 0; position < size; position += block) {
      const { handle, buffer, pending } = queue.shift()!;
      const count = await pending;
      signal?.throwIfAborted();
      if (typeof count !== 'number') throw count;
      assert(count === Math.min(block, size - position), '모델 파일 읽기 길이 불일치');
      digest.update(buffer.subarray(0, count));
      onBytes?.(count);
      const next = position + handles.length * block;
      if (next < size) queue.push(read(handle, buffer, next));
    }
    checkFile(await stat(path, { bigint: true }));
    return digest.digest('hex');
  } finally {
    await Promise.all(handles.map(handle => handle.close()));
  }
}

async function hashModelFile(path: string, signal?: AbortSignal, onBytes?: (bytes: number) => void) {
  signal?.throwIfAborted();
  if (process.platform === 'win32' && constants.O_DIRECT) {
    const original = await stat(path, { bigint: true });
    if (original.size >= 64n * 1024n ** 2n) {
      let processed = 0;
      try {
        return await hashDirect(path, original, signal, bytes => {
          processed += bytes;
          onBytes?.(bytes);
        });
      } catch (error) {
        signal?.throwIfAborted();
        const code = (error as NodeJS.ErrnoException).code;
        if (processed || !code || !['EINVAL', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(code)) throw error;
      }
    }
  }
  return hashFile(path, signal, onBytes);
}

async function within(root: string, path: string) {
  const actual = await realpath(resolve(root, path));
  const local = relative(await realpath(root), actual);
  assert(!isAbsolute(local) && local !== '..' && !local.startsWith(`..${sep}`), `리소스 경로 범위 초과: ${path}`);
  return actual;
}

async function hashDependency(path: string, buffer: Buffer) {
  const file = await open(path);
  try {
    const digest = createHash('sha256');
    while (true) {
      const { bytesRead } = await file.read(buffer);
      if (!bytesRead) return digest.digest('hex');
      digest.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    await file.close();
  }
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
  const queue = entries.values();
  async function verifyNextFiles() {
    const buffer = Buffer.allocUnsafe(128 * 1024);
    for (const entry of queue) {
      const full = resolve(entry.parentPath, entry.name);
      const path = portable(relative(root, full));
      const link = entry.isSymbolicLink();
      assert(link || entry.isFile(), `지원하지 않는 리소스: ${path}`);
      const sha256 = link
        ? hashBytes(portable(relative(root, await within(root, path))))
        : await hashDependency(full, buffer);
      files[path] = { kind: link ? 'link' : 'file', sha256 };
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(entries.length, 8) }, verifyNextFiles));
  } finally {
    // 읽기 실패 시 남은 파일 배정 중단
    entries.length = 0;
  }
  return files;
}

function parseHashes(bytes: Buffer) {
  const record = JSON.parse(bytes.toString('utf8')) as ResourceHashes;
  assert(record.format === 1 && record.platform === process.platform && record.arch === process.arch, '해시 기록 형식 또는 운영체제/아키텍처 불일치');
  return record;
}

export async function verifyDependencies(root = projectRoot) {
  const record = parseHashes(await readFile(resolve(root, 'resource-hashes.json')));
  assert(await hashFile(resolve(root, 'pnpm-lock.yaml')) === record.lockfileSha256, 'pnpm-lock.yaml 해시 불일치');
  assert(await hashFile(resolve(root, 'pnpm-workspace.yaml')) === record.workspaceSha256, 'pnpm-workspace.yaml 해시 불일치');
  const actual = await dependencyFiles(root);
  const paths = new Set([...Object.keys(record.files), ...Object.keys(actual)]);
  for (const path of paths) {
    assert(actual[path]?.kind === record.files[path]?.kind && actual[path]?.sha256 === record.files[path]?.sha256, `의존성 해시 불일치 또는 파일 누락/추가: ${path}`);
  }
  return Object.keys(actual).length;
}

export async function modelFiles(model: string, directory = modelDirectory(), requireLocalWeights = false) {
  assert(isModelId(model), '잘못된 Student 모델 ID');
  const [name, tag] = model.split(':');
  const parts = name.split('/');
  const registry = parts.length === 3 ? parts.shift()! : 'registry.ollama.ai';
  const repository = parts.length === 1 ? 'library/' + name : parts.join('/');
  const manifest = `manifests/${registry}/${repository}/${tag}`;
  const bytes = await readFile(await within(directory, manifest));
  const data = JSON.parse(bytes.toString('utf8')) as {
    config: { digest: string };
    layers: { digest: string; mediaType?: string }[];
  };
  assert(data.config && Array.isArray(data.layers), `Ollama manifest 형식 오류: ${model}`);
  if (requireLocalWeights) {
    assert(data.layers.some(layer => layer.mediaType === 'application/vnd.ollama.image.model'), '로컬 모델 가중치 없음');
  }
  const files: Record<string, string> = { [manifest]: hashBytes(bytes) };
  for (const item of [data.config, ...data.layers]) {
    assert(typeof item.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(item.digest), `Ollama blob 해시 형식 오류: ${model}`);
    files[`blobs/${item.digest.replace(':', '-')}`] = item.digest.slice(7);
  }
  // Ollama can report the digest of the registry manifest embedded as a layer.
  const registryManifest = data.layers.find((layer) => layer.mediaType === 'application/vnd.docker.distribution.manifest.v2+json');
  return {
    source: `https://${registry}/v2/${repository}/manifests/${tag}`,
    files,
    apiDigest: registryManifest?.digest.slice(7) ?? files[manifest],
  };
}

const manifestType = 'application/vnd.docker.distribution.manifest.v2+json';

// Ollama가 기록된 registry manifest 사본을 레이어 하나로 덧붙인 설치 형식이면 그 파일 목록,
// 아니면 기록 그대로 반환. 불일치 판정은 뒤따르는 검증이 담당
export async function installedRecord(model: string, expected: ModelFiles, directory = modelDirectory()): Promise<ModelFiles> {
  return embeddedRecord(model, expected, directory).catch(() => expected);
}

async function embeddedRecord(model: string, expected: ModelFiles, directory = modelDirectory()): Promise<ModelFiles> {
  const { apiDigest, ...actual } = await modelFiles(model, directory);
  if (isDeepStrictEqual(actual, expected)) return expected;
  const mismatch = `모델 리소스 목록 불일치: ${model}`;
  const manifest = Object.keys(actual.files).find(path => path.startsWith('manifests/'))!;
  const recorded = expected.files[manifest];
  assert(recorded && apiDigest === recorded && actual.source === expected.source, mismatch);
  const copyPath = 'blobs/sha256-' + recorded;
  assert.deepEqual({ ...actual.files, [manifest]: recorded }, { ...expected.files, [copyPath]: recorded }, mismatch);
  const bytes = await readFile(await within(directory, manifest));
  const copy = await readFile(await within(directory, copyPath));
  assert(hashBytes(bytes) === actual.files[manifest] && hashBytes(copy) === recorded, mismatch);
  const { layers, ...rest } = JSON.parse(bytes.toString('utf8')) as { layers: { digest: string; mediaType?: string }[] };
  const added = layers.filter(layer => layer.mediaType === manifestType);
  assert(added.length === 1 && added[0].digest === 'sha256:' + recorded, mismatch);
  // 덧붙은 레이어를 뺀 모든 항목이 기록된 manifest와 같아야 함
  assert.deepEqual({ ...rest, layers: layers.filter(layer => layer.mediaType !== manifestType) }, JSON.parse(copy.toString('utf8')), mismatch);
  return { source: actual.source, files: actual.files };
}

export async function verifyModelFiles(files: Record<string, string>, directory: string, signal?: AbortSignal,
  report?: ProgressHandler, stage: 'registering' | 'verifying' = 'verifying') {
  let total = 0;
  let checked = 0;
  let percent = 0;
  if (report) {
    report({ stage, percent });
    for (const path of Object.keys(files)) total += (await stat(await within(directory, path))).size;
  }
  function update(bytes: number) {
    checked += bytes;
    const next = Math.min(99, Math.floor(100 * checked / Math.max(1, total)));
    if (next > percent) {
      percent = next;
      report?.({ stage, percent });
    }
  }
  for (const [path, expected] of Object.entries(files)) {
    assert(/^[a-f0-9]{64}$/.test(expected), `잘못된 해시 기록: ${path}`);
    assert(await hashModelFile(await within(directory, path), signal, report ? update : undefined) === expected, `Ollama 리소스 해시 불일치: ${path}`);
  }
  report?.({ stage, percent: 100 });
}

const pinName = (id: string) => hashBytes(id.toLowerCase()) + '.json';

let commonModels: { digest: string; models: ResourceHashes['models'] } | undefined;

export async function recordedModels(root = projectRoot) {
  const bytes = await readFile(resolve(root, 'resource-hashes.json'));
  const digest = hashBytes(bytes);
  if (commonModels?.digest !== digest) {
    commonModels = { digest, models: parseHashes(bytes).models };
  }
  // 로컬 등록 기록과 공통 목록 분리
  const models = structuredClone(commonModels.models);
  const directory = resolve(root, '.model-hashes');
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const file of files.filter(name => name.endsWith('.json'))) {
    const path = await within(root, resolve(directory, file));
    const pin = JSON.parse(await readFile(path, 'utf8'));
    assert(typeof pin.id === 'string' && isModelId(pin.id) && file === pinName(pin.id) && pin.algorithm === 'SHA-256' && pin.resource?.files, '로컬 모델 해시 기록 오류');
    assert(!Object.hasOwn(models, pin.id), '중복 모델 해시 기록');
    models[pin.id] = pin.resource;
  }
  return models;
}

function recordDigest(resource: ModelFiles) {
  return hashBytes(JSON.stringify([resource.source, Object.entries(resource.files).sort()]));
}

async function loadOrRegisterModel(root: string, directory: string, model: string, reportedDigest: string,
  previous: string | undefined, signal?: AbortSignal, report?: ProgressHandler) {
  const models = await recordedModels(root);
  if (previous) {
    assert(Object.hasOwn(models, model) && recordDigest(models[model]) === previous, '서버 실행 중 모델 해시 기록 변경');
  }
  if (!Object.hasOwn(models, model)) {
    assert(!Object.keys(models).some(id => id.toLowerCase() === model.toLowerCase()), '모델 이름 대소문자 불일치');
    const { apiDigest, ...resource } = await modelFiles(model, directory, true);
    const manifest = Object.keys(resource.files).find(path => path.startsWith('manifests/'))!;
    assert([apiDigest, resource.files[manifest]].includes(reportedDigest), '신규 모델 digest 불일치');
    await verifyModelFiles(resource.files, directory, signal, report, 'registering');
    if (reportedDigest !== resource.files[manifest]) {
      const path = await within(directory, 'blobs/sha256-' + reportedDigest);
      const bytes = await readFile(path);
      assert(hashBytes(bytes) === reportedDigest, '내장 manifest 해시 불일치');
      const registry = JSON.parse(bytes.toString('utf8'));
      for (const entry of [registry.config, ...registry.layers]) {
        assert(resource.files['blobs/' + entry.digest.replace(':', '-')] === entry.digest.slice(7), '내장 manifest 구성 불일치');
      }
    }
    const store = resolve(root, '.model-hashes');
    await mkdir(store, { recursive: true });
    const path = resolve(await within(root, store), pinName(model));
    const pin = { id: model, recordedAt: new Date().toISOString(), algorithm: 'SHA-256', reportedDigest, resource };
    await writeFile(path, JSON.stringify(pin, null, 2) + '\n', { flag: 'wx' });
    return resource;
  }
  return models[model];
}

async function modelFileState(files: ModelFiles['files'], directory: string, signal?: AbortSignal) {
  return Promise.all(Object.keys(files).map(async path => {
    signal?.throwIfAborted();
    const actual = await within(directory, path);
    const info = await stat(actual, { bigint: true });
    assert(info.isFile(), '모델 파일 형식 오류');
    const { dev, ino, size, mtimeNs, ctimeNs } = info;
    return { path, actual, dev, ino, size, mtimeNs, ctimeNs };
  }));
}

export function createModelVerifier(root = projectRoot, directory = modelDirectory(), idleMs = 30 * 60_000) {
  type State = Awaited<ReturnType<typeof modelFileState>>;
  const verified = new Map<string, { digest: string; state: State; timer: NodeJS.Timeout }>();
  const maxEntries = 8;
  // 캐시 만료 후에도 등록 기록 변경 감지
  const pins = new Map<string, string>();

  function remove(id: string) {
    const entry = verified.get(id);
    if (entry) {
      clearTimeout(entry.timer);
      verified.delete(id);
    }
    return entry;
  }

  return async function registerAndVerifyModel(model: string, reportedDigest?: string, signal?: AbortSignal, report?: ProgressHandler) {
    assert(isModelId(model) && reportedDigest && /^[a-f0-9]{64}$/.test(reportedDigest), '모델 ID 또는 digest 오류');
    const previous = remove(model);
    const recorded = await loadOrRegisterModel(root, directory, model, reportedDigest, pins.get(model), signal, report);
    const resource = await installedRecord(model, recorded, directory);
    const state = await modelFileState(resource.files, directory, signal);
    const reuse = previous?.digest === reportedDigest && isDeepStrictEqual(state, previous.state);
    if (!reuse) {
      // 가중치 전체 읽기 전 manifest와 API digest 대조
      const expectedDigest = await verifyManifest(model, resource, directory, reportedDigest);
      assert.equal(expectedDigest, reportedDigest, 'Ollama 모델 digest 불일치');
      await verifyModelFiles(resource.files, directory, signal, report);
      assert.deepEqual(await modelFileState(resource.files, directory, signal), state, '모델 검증 중 파일 변경');
    }
    const digest = await verifyManifest(model, resource, directory, reportedDigest);
    signal?.throwIfAborted();
    if (digest === reportedDigest) {
      if (!pins.has(model)) pins.set(model, recordDigest(recorded));
      if (verified.size >= maxEntries) remove(verified.keys().next().value!);
      const timer = setTimeout(() => verified.delete(model), idleMs).unref();
      verified.set(model, { digest, state, timer });
      if (reuse) report?.({ stage: 'verifying', percent: 100 });
    }
    return digest;
  };
}

export async function verifyOllamaModel(model: string, root = projectRoot, directory = modelDirectory(), reportedDigest?: string,
  signal?: AbortSignal, report?: ProgressHandler) {
  const expected = (await recordedModels(root))[model];
  assert(expected, `모델 해시 기록 없음: ${model}`);
  const resource = await installedRecord(model, expected, directory);
  await verifyModelFiles(resource.files, directory, signal, report);
  return verifyManifest(model, resource, directory, reportedDigest);
}

async function verifyManifest(model: string, expected: ModelFiles, directory: string, reportedDigest?: string) {
  const { apiDigest, ...actual } = await modelFiles(model, directory);
  assert.deepEqual(actual, expected, `모델 리소스 목록 불일치: ${model}`);
  const localManifest = Object.keys(actual.files).find((path) => path.startsWith('manifests/'))!;
  return reportedDigest && reportedDigest === actual.files[localManifest] ? reportedDigest : apiDigest;
}
