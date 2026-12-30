import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { projectRoot, verifyDependencies } from '../server/src/resource-integrity.ts';
import { verifyFont } from './font.mjs';

const target = process.argv[2];
if (target && !['client', 'server'].includes(target)) throw new Error('빌드 대상은 client 또는 server여야 합니다.');
console.log(`의존성 SHA-256 검증 통과: ${await verifyDependencies()}개 파일`);
console.log(`글꼴 SHA-256 검증 통과: ${await verifyFont()}`);

function run(workspace, ...args) {
  execFileSync(process.execPath, args, { cwd: resolve(projectRoot, workspace), stdio: 'inherit', timeout: 120_000 });
}

if (target !== 'server') {
  run('client', '../node_modules/typescript/bin/tsc', '--noEmit');
  run('client', '../node_modules/vite/bin/vite.js', 'build', '--configLoader', 'native');
}
if (target !== 'client') run('server', '../node_modules/typescript/bin/tsc');
