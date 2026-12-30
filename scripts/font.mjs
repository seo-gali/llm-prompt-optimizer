import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hashFile, projectRoot } from '../server/src/resource-integrity.ts';

// 앱과 소개 페이지에 싣는 글꼴을 기록된 해시와 대조
export async function verifyFont() {
  const { font } = JSON.parse(await readFile(resolve(projectRoot, 'resource-hashes.json'), 'utf8')).tooling;
  if (await hashFile(resolve(projectRoot, font.path)) !== font.sha256) throw new Error(`글꼴 해시 불일치: ${font.path}`);
  return `Pretendard ${font.version}`;
}
