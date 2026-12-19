import assert from 'node:assert/strict';
import { readdir, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot } from '../server/src/resource-integrity.ts';

const args = process.argv.slice(2);
assert(!args.length || (args.length === 1 && args[0] === '--apply'), '사용법: clean:temp [--apply]');
const cache = join(projectRoot, '.release-tools');
assert(await realpath(cache) === cache, '캐시 경로 확인 필요');

async function abandoned(path) {
  const marker = join(path, '.owner');
  try {
    if (await realpath(path) !== path || await realpath(marker) !== marker) return false;
    const pid = Number(await readFile(marker, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 2147483647) return false;
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error.code === 'ESRCH';
  }
}

let count = 0;
for (const entry of await readdir(cache, { withFileTypes: true })) {
  if (!entry.isDirectory() || !/^pnpm-run-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
  const path = join(cache, entry.name);
  if (!await abandoned(path)) continue;
  console.log(path);
  if (args.length) await rm(path, { recursive: true });
  count++;
}
console.log(args.length ? '정리 완료' : '정리 후보', count, '개');
