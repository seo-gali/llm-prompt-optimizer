import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { hashBytes, hashFile, projectRoot } from '../server/src/resource-integrity.ts';

async function assertHash(path, expected) {
  assert(await hashFile(path) === expected, `SHA-256 불일치: ${path}`);
}

let stage;
try {
  const record = JSON.parse(await readFile(resolve(projectRoot, 'resource-hashes.json'), 'utf8'));
  const tool = record.tooling.pnpm;
  const command = process.argv.slice(2);
  const installing = command[0] === 'install';
  if (installing) {
    await assertHash(resolve(projectRoot, 'pnpm-lock.yaml'), record.lockfileSha256);
    await assertHash(resolve(projectRoot, 'pnpm-workspace.yaml'), record.workspaceSha256);
    assert(!existsSync(resolve(projectRoot, 'node_modules/.package-lock.json')), '기존 node_modules를 별도 위치로 옮긴 뒤 pnpm으로 설치하세요.');
    command.push('--frozen-lockfile', '--ignore-scripts');
  }
  const cache = resolve(projectRoot, '.release-tools');
  const archive = resolve(projectRoot, tool.path);
  assert(dirname(archive) === cache, 'pnpm 배포 파일 경로가 프로젝트 캐시 밖에 있습니다.');
  await mkdir(cache, { recursive: true });
  assert(await realpath(cache) === cache, 'pnpm 캐시 경로가 변경되었습니다.');
  stage = await mkdtemp(join(cache, 'pnpm-run-'));
  await writeFile(join(stage, '.owner'), String(process.pid), { flag: 'wx' });
  if (!existsSync(archive)) {
    const response = await fetch(tool.source, { redirect: 'error', signal: AbortSignal.timeout(60_000) });
    assert(response.ok, `pnpm 배포 파일 HTTP ${response.status}: ${tool.source}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert(hashBytes(bytes) === tool.sha256, `pnpm 배포 파일 SHA-256 불일치: ${tool.source}`);
    const received = join(stage, 'package.tgz');
    await writeFile(received, bytes, { flag: 'wx' });
    await rename(received, archive);
  }
  await assertHash(archive, tool.sha256);
  const extracted = spawnSync(process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe') : 'tar', ['-xzf', archive, '-C', stage], { stdio: 'inherit' });
  assert(extracted.status === 0, extracted.error?.message ?? '검증한 pnpm 배포 파일을 풀 수 없습니다.');
  const result = spawnSync(process.execPath, [join(stage, 'package/bin/pnpm.cjs'), ...command], { cwd: projectRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  if (installing && process.exitCode === 0) {
    const verify = spawnSync(process.execPath, ['scripts/resources.mjs', 'verify'], { cwd: projectRoot, stdio: 'inherit' });
    if (verify.error) throw verify.error;
    process.exitCode = verify.status ?? 1;
  }
} catch (error) {
  console.error(error.cause?.message ?? error.message);
  process.exitCode = 1;
} finally {
  if (stage && await realpath(stage) === stage && dirname(stage) === resolve(projectRoot, '.release-tools')) {
    await rm(stage, { recursive: true, force: true });
  }
}
