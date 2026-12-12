import { spawn } from 'node:child_process';

const target = spawn(process.execPath, ['scripts/target.mjs'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

let app = null;
let shuttingDown = false;

function prefix(stream, label) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line) console.log(`${label} ${line}`);
    }
  });
}

prefix(target.stdout, '');
prefix(target.stderr, '');

target.once('spawn', () => {
  setTimeout(() => {
    app = spawn(process.execPath, ['src/server.js'], { stdio: 'inherit' });
    app.once('exit', (code) => {
      shutdown(code ?? 0);
    });
  }, 250);
});

target.once('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[demo] target exited with code ${code}`);
    shutdown(code ?? 1);
  }
});

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of [app, target]) {
    if (child && !child.killed) child.kill('SIGTERM');
  }

  setTimeout(() => process.exit(code), 150);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(0));
}
