import { spawn } from 'node:child_process';
// Direct node entrypoints also work in Windows directories containing an ampersand.
const children = [
  spawn(process.execPath, ['--watch', 'server/index.mjs'], {stdio: 'inherit', windowsHide: true}),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '0.0.0.0'], {stdio: 'inherit', windowsHide: true}),
];
let stopping = false;
function stop(code = 0) { if (stopping) return; stopping = true; children.forEach(p => p.kill()); process.exitCode = code; }
children.forEach(p => {p.on('error', err => {console.error(err); stop(1);}); p.on('exit', code => stop(code || 0));});
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
