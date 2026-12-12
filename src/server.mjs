import { createMockServer } from './app.mjs';

const HOST = process.env.HOST ?? '0.0.0.0';
const PORT = Number(process.env.PORT ?? 8081);

const server = createMockServer();

server.listen(PORT, HOST, () => {
  console.log(`[mocksite] listening on http://${HOST}:${PORT}`);
  console.log(`[mocksite] vulnerable: ${process.env.SITE_VULNERABLE_URL ?? 'http://vuln.176-53-233-193.sslip.io/vulnerable/'}`);
  console.log(`[mocksite] clean:      ${process.env.SITE_CLEAN_URL ?? 'https://clean.176-53-233-193.sslip.io/clean/'}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`[mocksite] ${signal}, shutting down`);
    server.close(() => process.exit(0));
  });
}
