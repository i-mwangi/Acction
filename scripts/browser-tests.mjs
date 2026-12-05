import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

// Direct child processes avoid shell process-tree shutdown problems on Windows.
const url = 'http://127.0.0.1:5178';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '5178', '--strictPort'], { stdio: 'inherit' });
let runner;
const stop = () => { runner?.kill(); server.kill(); };
process.on('SIGINT', () => { stop(); process.exitCode = 130; });
process.on('SIGTERM', () => { stop(); process.exitCode = 143; });
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error('Test server exited before becoming ready');
    try { if ((await fetch(url)).ok) { ready = true; break; } } catch {}
    await delay(500);
  }
  if (!ready) throw new Error('Test server did not start within 30 seconds');
  runner = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--reporter=line'], { stdio: 'inherit', env: { ...process.env, ACCTION_TEST_URL: url } });
  process.exitCode = await new Promise((resolve, reject) => { runner.on('exit', code => resolve(code ?? 1)); runner.on('error', reject); });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally { stop(); }
