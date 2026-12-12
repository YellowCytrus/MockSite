import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPolicy, loadServices, readJson, runProbe } from './egress.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC_DIR = join(ROOT, 'public');
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 8080);
const LOG_LIMIT = 200;
const pkg = readJson('package.json');

const policy = loadPolicy();
const { services } = loadServices();
const startedAt = new Date();
const logs = [];

let lastProbe = null;
let probing = null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

function log(level, message, fields = {}) {
  const entry = { ts: new Date().toISOString(), level, message, ...fields };
  logs.push(entry);
  if (logs.length > LOG_LIMIT) logs.shift();

  const tail = Object.entries(fields)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ');
  const line = `${entry.ts} ${level.padEnd(5)} ${message}${tail ? ` ${tail}` : ''}`;
  const sink = level === 'ERROR' ? console.error : level === 'WARN' ? console.warn : console.log;
  sink(line);
}

function snapshot() {
  return {
    meta: {
      app: 'mocksite',
      version: pkg.version,
      node: process.version,
      pid: process.pid,
      startedAt: startedAt.toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      url: `http://${HOST}:${PORT}`,
    },
    policy,
    services,
    lastProbe,
    probing: Boolean(probing),
    logs,
  };
}

function triggerProbe(trigger) {
  if (probing) return probing;

  const started = performance.now();
  log('INFO', 'egress probe started', { trigger, services: services.length });

  probing = (async () => {
    const { verdict, results } = await runProbe(services, policy);

    for (const result of results) {
      const fields = {
        service: result.service,
        target: `${result.host}:${result.port}`,
        port: result.port,
        allowed: result.allowed,
        tcp: result.tcp,
        ms: result.elapsedMs,
      };

      if (!result.allowed) {
        log('ERROR', 'egress policy violation: port not allowlisted', {
          ...fields,
          allowlist: policy.allowedPorts.join(','),
        });
      } else {
        log(result.tcp === 'connected' ? 'INFO' : 'WARN', 'egress probe completed', fields);
      }
    }

    lastProbe = {
      ranAt: new Date().toISOString(),
      trigger,
      verdict,
      durationMs: Math.round((performance.now() - started) * 10) / 10,
      results,
    };
    log(verdict === 'violation' ? 'ERROR' : 'INFO', `egress verdict: ${verdict}`, {
      trigger,
      ms: lastProbe.durationMs,
    });
  })()
    .catch((error) => {
      log('ERROR', 'egress probe crashed', { error: error.message });
    })
    .finally(() => {
      probing = null;
    });

  return probing;
}

function sendJson(response, status, body) {
  const payload = JSON.stringify(body, null, 2);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(payload);
}

function sendText(response, status, body) {
  response.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(body);
}

async function serveStatic(response, pathname) {
  const relative = pathname === '/' ? '/index.html' : pathname;
  const filePath = normalize(join(PUBLIC_DIR, relative));

  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + sep)) {
    return sendText(response, 403, 'forbidden');
  }

  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(filePath);
    response.writeHead(200, {
      'content-type': MIME[extname(filePath)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(body);
  } catch {
    sendText(response, 404, 'not found');
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);

  try {
    if (url.pathname === '/api/state' && request.method === 'GET') {
      return sendJson(response, 200, snapshot());
    }

    if (url.pathname === '/api/probe' && request.method === 'POST') {
      await triggerProbe('manual');
      return sendJson(response, 200, snapshot());
    }

    if (url.pathname.startsWith('/api/')) {
      return sendJson(response, 404, { error: 'not_found' });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return sendText(response, 405, 'method not allowed');
    }

    return await serveStatic(response, url.pathname);
  } catch (error) {
    log('ERROR', 'request failed', { path: url.pathname, error: error.message });
    return sendJson(response, 500, { error: 'internal_error' });
  }
});

server.listen(PORT, HOST, () => {
  log('INFO', 'mocksite listening', { url: `http://${HOST}:${PORT}` });

  for (const service of services) {
    if (!policy.allowedPorts.includes(Number(service.port))) {
      log('WARN', 'service configured on an unapproved egress port', {
        service: service.id,
        port: service.port,
      });
    }
  }

  triggerProbe('boot');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    log('INFO', 'shutting down', { signal });
    server.close(() => process.exit(0));
  });
}
