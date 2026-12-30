import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyDependencies } from '../server/src/resource-integrity.ts';
import { verifyFont } from './font.mjs';

await verifyDependencies();
await verifyFont();

const root = fileURLToPath(new URL('../', import.meta.url));
const commands = {
  server: ['--env-file-if-exists=../.env', '--watch', 'src/index.ts'],
  client: ['../node_modules/vite/bin/vite.js', '--configLoader', 'native'],
};
const workspaces = process.argv.slice(2);
const children = (workspaces.length ? workspaces : Object.keys(commands)).map(workspace =>
  spawn(process.execPath, commands[workspace], {
    cwd: `${root}/${workspace}`,
    stdio: workspace === 'server' ? ['inherit', 'inherit', 'inherit', 'ipc'] : 'inherit',
  }));
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
for (const child of children) {
  child.on('message', message => {
    if (message === 'prompt-optimizer:closed') stop();
  });
  child.on('error', () => stop(1));
  child.on('exit', (code) => stop(code ?? 1));
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
