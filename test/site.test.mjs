import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockServer } from '../src/app.mjs';

test('vulnerable profile fails the checklist, clean profile passes it', async (t) => {
  const server = createMockServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const base = `http://127.0.0.1:${server.address().port}`;

  const vulnerable = await fetch(`${base}/vulnerable/`);
  const vulnerableBody = await vulnerable.text();
  assert.equal(vulnerable.status, 200);
  assert.match(vulnerableBody, /Vulnerable/);
  assert.equal(vulnerable.headers.get('x-powered-by'), 'nginx/1.18.0');
  assert.equal(vulnerable.headers.get('strict-transport-security'), null);
  assert.equal(vulnerable.headers.get('x-content-type-options'), null);
  assert.equal(vulnerable.headers.get('x-frame-options'), null);
  assert.equal(vulnerable.headers.get('content-security-policy'), null);
  assert.match(vulnerable.headers.get('set-cookie') ?? '', /^session_demo=visitor; Path=\/$/);
  assert.match(vulnerable.headers.get('cache-control') ?? '', /public/);

  const clean = await fetch(`${base}/clean/`);
  const cleanBody = await clean.text();
  assert.equal(clean.status, 200);
  assert.match(cleanBody, /Clean/);
  assert.match(clean.headers.get('strict-transport-security') ?? '', /max-age=31536000/);
  assert.match(clean.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
  assert.match(clean.headers.get('content-security-policy') ?? '', /script-src 'self'/);
  assert.equal(clean.headers.get('x-frame-options'), 'DENY');
  assert.equal(clean.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(clean.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(clean.headers.get('cache-control'), 'no-store');
  assert.match(clean.headers.get('set-cookie') ?? '', /Secure/);
  assert.match(clean.headers.get('set-cookie') ?? '', /HttpOnly/);
  assert.match(clean.headers.get('set-cookie') ?? '', /SameSite=Strict/);
});
