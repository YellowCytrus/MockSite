import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { probeService } from '../src/egress.js';

test('egress policy flags a reachable TCP port that is not on the allowlist', async () => {
  const listener = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.end();
  });
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));

  const { port } = listener.address();
  const policy = { allowedPorts: [80, 443, 8080, 8443] };

  try {
    const rogue = await probeService(
      { id: 'legacy-telemetry', label: 'Legacy telemetry', host: '127.0.0.1', port },
      policy,
      { timeoutMs: 1000 },
    );

    assert.equal(rogue.tcp, 'connected', 'the probe must open a real socket to the unapproved port');
    assert.equal(rogue.allowed, false);
    assert.equal(rogue.verdict, 'violation');

    const approved = await probeService(
      { id: 'approved', host: '127.0.0.1', port: 8080 },
      policy,
      { timeoutMs: 300 },
    );

    assert.equal(approved.allowed, true);
    assert.equal(approved.verdict, 'ok');
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
});
