import net from 'node:net';

const HOST = process.env.TARGET_HOST ?? '127.0.0.1';
const PORT = Number(process.env.TARGET_PORT ?? 9999);

const server = net.createServer((socket) => {
  const peer = `${socket.remoteAddress}:${socket.remotePort}`;
  console.log(`[target] ${new Date().toISOString()} connection from ${peer}`);
  socket.end('mock-telemetry: ok\n');
});

server.listen(PORT, HOST, () => {
  console.log(`[target] ${new Date().toISOString()} listening on ${HOST}:${PORT} (port NOT in the egress allowlist)`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
