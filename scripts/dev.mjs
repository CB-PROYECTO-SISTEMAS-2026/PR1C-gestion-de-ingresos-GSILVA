import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { connect } from 'node:net';
import { config } from 'dotenv';

config({ path: resolve('.env'), quiet: true });
const port = Number(process.env.API_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT debe ser un puerto válido.');
const portOccupied = await new Promise((done) => {
  const socket = connect(port, '127.0.0.1');
  socket.once('connect', () => { socket.destroy(); done(true); });
  socket.once('error', () => done(false));
  socket.setTimeout(500, () => { socket.destroy(); done(false); });
});
if (portOccupied) throw new Error(`API_PORT ${port} ya está ocupado. Cierra la API anterior o elige otro puerto.`);
const children = [];
let stopping = false;
function start(label, args, cwd) {
  const child = spawn(process.execPath, args, {
    cwd: resolve(cwd), env: process.env, stdio: 'inherit', windowsHide: true,
  });
  children.push(child);
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`${label} terminó (${code ?? 'sin código'}).`);
      stop(code || 1);
    }
  });
  return child;
}
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
start('API', ['--watch', '--watch-path=src', '--require', resolve('node_modules/ts-node/register'), 'src/main.ts'], 'apps/api');
const readyUrl = `http://127.0.0.1:${port}/api/health`;
const deadline = Date.now() + 90_000;
while (!stopping && Date.now() < deadline) {
  try {
    const response = await fetch(readyUrl, { signal: AbortSignal.timeout(2000) });
    if (response.ok) break;
  } catch { /* La API aún está arrancando. */ }
  await new Promise((resolveWait) => setTimeout(resolveWait, 500));
}
if (!stopping && Date.now() >= deadline) {
  console.error('La API no respondió al health check en 90 segundos. Revisa los errores de Nest/Prisma anteriores.');
  stop(1);
}
if (!stopping) start('WEB', [resolve('node_modules/vite/bin/vite.js'), '--config', 'vite.config.ts'], 'apps/web');
