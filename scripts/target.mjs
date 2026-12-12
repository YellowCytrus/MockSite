import net from 'node:net';

const HOST = process.env.TARGET_HOST ?? '127.0.0.1';
const PORT = Number(process.env.TARGET_PORT ?? 9999);

const server = net.createServer((socket) => {
  const peer = `${socket.remoteAddress}:${socket.remotePort}`;
  console.log(`[target] ${new Date().toISOString()} connection from ${peer}`);

  // A probe may close the socket right after the handshake. That is a normal
  // reset, not a reason to take the listener down.
  socket.on('error', (error) => {
    if (error.code === 'ECONNRESET' || error.code === 'EPIPE') {
      console.log(`[target] ${new Date().toISOString()} peer closed early (${error.code})`);
      return;
    }
    console.error(`[target] ${new Date().toISOString()} socket error: ${error.code ?? error.message}`);
  });

  socket.end('mock-telemetry: ok\n');
});

server.on('error', (error) => {
  console.error(`[target] ${new Date().toISOString()} server error: ${error.code ?? error.message}`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`[target] ${new Date().toISOString()} listening on ${HOST}:${PORT} (port NOT in the egress allowlist)`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
