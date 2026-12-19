import { execFileSync } from 'node:child_process';
import { projectRoot } from '../server/src/resource-integrity.ts';

export function git(...args) {
  try {
    return execFileSync('git', ['--literal-pathspecs', ...args], {
      cwd: projectRoot, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch (error) {
    const detail = error.stderr?.replace(/(https?:\/\/)[^/\s]+@/gi, '$1***@');
    throw new Error('git ' + args[0] + ' 실패 ' + (detail || error.code));
  }
}

export function changedFiles() {
  const tracked = git('diff', '--no-renames', '--name-only', '-z', 'HEAD');
  const added = git('ls-files', '--others', '--exclude-standard', '-z');
  return [...new Set((tracked + added).split('\0').filter(Boolean))].sort();
}
