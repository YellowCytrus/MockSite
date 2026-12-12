import net from 'node:net';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function readJson(relativePath) {
  return JSON.parse(readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

export function loadPolicy(relativePath = 'policy/egress-allowlist.json') {
  const policy = readJson(relativePath);
  if (!Array.isArray(policy.allowedPorts) || policy.allowedPorts.length === 0) {
    throw new Error(`${relativePath}: allowedPorts must be a non-empty array`);
  }
  return {
    ...policy,
    allowedPorts: policy.allowedPorts.map((port) => Number(port)),
  };
}

export function loadServices(relativePath = 'config/services.json') {
  const config = readJson(relativePath);
  if (!Array.isArray(config.services) || config.services.length === 0) {
    throw new Error(`${relativePath}: services must be a non-empty array`);
  }
  return config;
}

export function isPortAllowed(policy, port) {
  return policy.allowedPorts.includes(Number(port));
}

/**
 * Opens a real TCP socket and then judges the destination port against the
 * allowlist. The policy verdict is independent from the TCP outcome: a
 * successful handshake to an unapproved port is still a violation.
 */
export async function probeService(service, policy, { timeoutMs = 1500 } = {}) {
  const started = performance.now();
  const tcp = await attemptTcp(service.host, Number(service.port), timeoutMs);
  const elapsedMs = Math.round((performance.now() - started) * 10) / 10;
  const allowed = isPortAllowed(policy, service.port);

  return {
    service: service.id,
    label: service.label ?? service.id,
    host: service.host,
    port: Number(service.port),
    allowed,
    tcp: tcp.status,
    error: tcp.error,
    elapsedMs,
    verdict: allowed ? 'ok' : 'violation',
  };
}

export async function runProbe(services, policy, options = {}) {
  const results = [];
  for (const service of services) {
    results.push(await probeService(service, policy, options));
  }

  return {
    verdict: results.some((result) => result.verdict === 'violation') ? 'violation' : 'ok',
    results,
  };
}

function attemptTcp(host, port, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const socket = net.connect({ host, port });

    const finish = (result, graceful = false) => {
      if (settled) return;
      settled = true;
      if (graceful) {
        socket.end();
      } else {
        socket.destroy();
      }
      resolve(result);
    };

    socket.setTimeout(timeoutMs, () => finish({ status: 'timeout', error: 'ETIMEDOUT' }));
    socket.once('connect', () => finish({ status: 'connected', error: null }, true));
    socket.on('error', (error) => {
      finish({
        status: error.code === 'ECONNREFUSED' ? 'refused' : 'error',
        error: error.code ?? error.message,
      });
    });
  });
}
