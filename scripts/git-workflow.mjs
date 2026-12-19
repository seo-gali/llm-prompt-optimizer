import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { hashBytes } from '../server/src/resource-integrity.ts';
import { changedFiles, git } from './git.mjs';

const sensitive = /(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[A-Z0-9]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|https?:\/\/[^/\s:@]+:[^/\s@]+@|(?:api[_-]?key|password|secret|token)["']?\s*[:=]\s*["']?(?!replace-with-|test-only-)[a-z0-9_.-]{12,})/i;

function inspect(path, content) {
  assert(!/(^|\/)(\.env(?:\..*)?|\.npmrc|id_rsa|id_ed25519|.*\.(pem|key|pfx))$/i.test(path) || path === '.env.example',
    '민감 파일 확인 필요 ' + path);
  assert(!content.includes('\0'), '바이너리 수동 검토 필요 ' + path);
  assert(!sensitive.test(content), '민감정보 의심 ' + path);
}

function checkHashes() {
  const ledger = JSON.parse(readFileSync('resource-hashes.json', 'utf8'));
  for (const [path, digest] of [['pnpm-lock.yaml', ledger.lockfileSha256], ['pnpm-workspace.yaml', ledger.workspaceSha256]]) {
    assert.equal(hashBytes(readFileSync(path)), digest, path + ' SHA-256 불일치');
    assert(git('check-attr', 'eol', '--', path).endsWith(': lf'), path + ' LF 규칙 누락');
  }
}

function snapshot() {
  checkHashes();
  git('diff', '--check', 'HEAD');
  const files = changedFiles();
  const hashes = {};
  for (const path of files) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) continue;
    assert(stat.isFile(), '일반 파일만 허용 ' + path);
    const bytes = readFileSync(path);
    inspect(path, bytes.toString('utf8'));
    hashes[path] = hashBytes(bytes);
  }
  const staged = git('diff', '--cached', '--name-only', '--no-renames', '-z').split('\0').filter(Boolean);
  for (const path of staged) {
    assert(files.includes(path), '부분 스테이징 확인 필요 ' + path);
    if (git('ls-files', '--stage', '--', path)) inspect(path, git('show', ':' + path));
  }
  return { files, hashes, staged, head: git('rev-parse', 'HEAD'), branch: git('branch', '--show-current') };
}

function remoteHead(ref) {
  return git('ls-remote', '--exit-code', '--refs', 'origin', ref).split(/\s/)[0];
}

function run() {
  const [action, message, ...paths] = process.argv.slice(2);
  const publish = action === 'publish';
  assert(publish ? message?.trim() && paths.length : action === 'check' && (!message || message === '--remote') && !paths.length,
    '사용법: git:check [--remote] 또는 git:publish "커밋 메시지" 파일 ...');
  const before = snapshot();
  assert(before.branch, '현재 브랜치 확인 필요');
  const ref = 'refs/heads/' + before.branch;
  const url = git('remote', 'get-url', '--push', '--all', 'origin');
  assert(!url.includes('\n') && url === git('remote', 'get-url', 'origin'), 'origin 조회·푸시 주소 확인 필요');
  console.log('브랜치', before.branch, before.head, 'origin', url.replace(/(https?:\/\/)[^/]+@/i, '$1***@').split(/[?#]/)[0]);
  console.log('변경 파일', before.files.length, before.files.join('\n'));
  if (publish || message === '--remote') assert.equal(remoteHead(ref), before.head, '원격과 HEAD가 다릅니다.');
  if (!publish) {
    console.log('Git 점검 통과');
    return;
  }
  assert.deepEqual(paths.sort(), before.files, '변경 목록과 지정 파일이 다릅니다. 서로 다른 작업은 분리하세요.');
  inspect('message', message);
  execFileSync(process.execPath, ['scripts/verify-release.mjs', '--with-tests'], { stdio: 'inherit' });
  assert.deepEqual(snapshot(), before, '검증 중 변경이 발생했습니다.');
  git('add', '--', ...paths);
  git('diff', '--cached', '--check');
  const staged = snapshot();
  assert.deepEqual(staged.staged.sort(), paths);
  assert.deepEqual(staged.hashes, before.hashes);
  const tree = git('write-tree');
  git('commit', '--only', '-m', message, '--', ...paths);
  const commit = git('rev-parse', 'HEAD');
  console.log('로컬 커밋', commit);
  assert.equal(git('show', '-s', '--format=%P', commit), before.head, '커밋 부모 변경');
  assert.equal(git('rev-parse', 'HEAD^{tree}'), tree, '커밋 내용 변경');
  assert.equal(git('branch', '--show-current'), before.branch);
  assert.equal(git('remote', 'get-url', '--push', '--all', 'origin'), url);
  assert.equal(remoteHead(ref), before.head, '원격 변경 감지');
  git('push', '--no-follow-tags', 'origin', commit + ':' + ref);
  assert.equal(remoteHead(ref), commit, '원격 해시 불일치');
  console.log('푸시 확인', ref, commit);
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
