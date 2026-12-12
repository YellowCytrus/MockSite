import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const STYLE = readFileSync(path.join(ROOT, 'style.css'));

const CLEAN_URL = process.env.SITE_CLEAN_URL ?? 'https://clean.176-53-233-193.sslip.io/clean/';
const VULNERABLE_URL = process.env.SITE_VULNERABLE_URL ?? 'http://vuln.176-53-233-193.sslip.io/vulnerable/';

const CLEAN_HEADERS = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'cache-control': 'no-store',
  'set-cookie': 'session_demo=clean; Path=/; Secure; HttpOnly; SameSite=Strict'
};

const VULNERABLE_HEADERS = {
  'x-powered-by': 'nginx/1.18.0',
  'referrer-policy': 'unsafe-url',
  'cache-control': 'public, max-age=3600',
  'set-cookie': 'session_demo=visitor; Path=/'
};

const NEUTRAL_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store'
};

function shell({ title, body }) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/assets/style.css">
</head>
<body>
  <div class="shell">
${body}
  </div>
</body>
</html>
`;
}

function header(right) {
  return `    <header class="top">
      <div class="brand">MOCKSITE <span>/ CI DEMO</span></div>
      <div class="meta">${right}</div>
    </header>`;
}

function footer(left, right) {
  return `    <footer class="foot">
      <span>${left}</span>
      <span>${right}</span>
    </footer>`;
}

const LANDING = shell({
  title: 'MockSite / CI demo',
  body: `${header('2 targets &middot; 1 audit command')}
    <main>
      <p class="kicker">WebAudit &middot; demo range</p>
      <h1>Два профиля.<br>Один сканер.</h1>
      <p class="lead">Одна страница, два ответа. Первый профиль сломан намеренно. Второй собран по чек-листу: на нём аудит должен быть чистым.</p>

      <table>
        <thead>
          <tr><th>Target</th><th>URL</th><th>Ожидание</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><span class="tag tag-danger">VULNERABLE</span></td>
            <td><a href="${VULNERABLE_URL}">${VULNERABLE_URL}</a></td>
            <td>находки &rarr; job падает</td>
          </tr>
          <tr>
            <td><span class="tag tag-ok">CLEAN</span></td>
            <td><a href="${CLEAN_URL}">${CLEAN_URL}</a></td>
            <td>0 находок &rarr; job зелёный</td>
          </tr>
        </tbody>
      </table>

      <div class="panel">
        <p class="kicker">Команда</p>
        <code class="url">./scripts/audit.sh ${VULNERABLE_URL}</code>
        <p class="note">Скрипт создаёт аудит через API, ждёт результат, сохраняет JSON в artifacts/ и возвращает 1, если найдена хотя бы одна проблема.</p>
      </div>
    </main>
${footer('MockSite / WebAudit demo', 'No real data. No real users.')}`
});

const VULNERABLE = shell({
  title: 'MockSite / VULNERABLE',
  body: `${header('target 01 &middot; expected: FAIL')}
    <main>
      <p class="kicker">Target 01 &middot; seeded findings</p>
      <h1>Vulnerable</h1>
      <p class="stamp stamp-danger">expected: audit fails</p>
      <p class="lead">Ответ намеренно нарушает чек-лист. Эту страницу не надо чинить: она существует, чтобы сканер нашёл проблемы и CI-джоба упала.</p>

      <div class="panel panel-danger">
        <p class="kicker">Что сломано</p>
        <ul class="issues">
          <li><code>X-Powered-By: nginx/1.18.0</code><span>CVE-2021-23017: версия nginx ниже 1.20.1.</span></li>
          <li><code>Strict-Transport-Security</code><span>Заголовок отсутствует.</span></li>
          <li><code>Content-Security-Policy</code><span>Политика не задана, <code>frame-ancestors</code> отсутствует.</span></li>
          <li><code>X-Frame-Options</code><span>Заголовок отсутствует: страницу можно встроить в iframe.</span></li>
          <li><code>X-Content-Type-Options</code><span>Заголовок отсутствует: браузер может угадывать MIME-тип.</span></li>
          <li><code>Referrer-Policy: unsafe-url</code><span>Полный URL уходит во внешние источники.</span></li>
          <li><code>Set-Cookie: session_demo=visitor; Path=/</code><span>Без Secure, HttpOnly и SameSite.</span></li>
          <li><code>Cache-Control: public, max-age=3600</code><span>Кэшируемый ответ с Set-Cookie.</span></li>
          <li><code>HTTP 200</code><span>HTTP-версия не редиректит на HTTPS.</span></li>
        </ul>
      </div>

      <p class="kicker">URL для аудита</p>
      <code class="url">${VULNERABLE_URL}</code>
    </main>
${footer('MockSite / vulnerable profile', 'Seeded bug. Do not deploy as real.')}`
});

const CLEAN = shell({
  title: 'MockSite / CLEAN',
  body: `${header('target 02 &middot; expected: PASS')}
    <main>
      <p class="kicker">Target 02 &middot; reference profile</p>
      <h1>Clean</h1>
      <p class="stamp stamp-ok">expected: audit passes</p>
      <p class="lead">Тот же шаблон, но ответ собран по чек-листу. Валидный TLS, редирект на HTTPS и все заголовки, которые проверяет сканер.</p>

      <div class="panel panel-ok">
        <p class="kicker">Что настроено</p>
        <ul class="issues">
          <li><code>Strict-Transport-Security</code><span>max-age=31536000; includeSubDomains.</span></li>
          <li><code>Content-Security-Policy</code><span>frame-ancestors 'none', script-src 'self', без unsafe-inline.</span></li>
          <li><code>X-Frame-Options: DENY</code><span>Встраивание запрещено.</span></li>
          <li><code>X-Content-Type-Options: nosniff</code><span>MIME-sniffing выключен.</span></li>
          <li><code>Referrer-Policy: no-referrer</code><span>Referer не отправляется.</span></li>
          <li><code>Set-Cookie</code><span>session_demo=clean; Secure; HttpOnly; SameSite=Strict.</span></li>
          <li><code>Cache-Control: no-store</code><span>Ответ с cookie не кэшируется.</span></li>
          <li><code>TLS 1.2 / 1.3</code><span>Валидный сертификат, старые протоколы выключены.</span></li>
          <li><code>HTTP 301 &rarr; HTTPS</code><span>HTTP-версия перенаправляет на защищённый канал.</span></li>
        </ul>
      </div>

      <p class="kicker">URL для аудита</p>
      <code class="url">${CLEAN_URL}</code>
    </main>
${footer('MockSite / clean profile', 'Reference profile. Keep it green.')}`
});

function notFound() {
  return shell({
    title: 'MockSite / 404',
    body: `${header('not found')}
    <main>
      <p class="kicker">404</p>
      <h1>Not found</h1>
      <p class="lead">Есть только <code>/vulnerable/</code>, <code>/clean/</code> и <code>/health</code>.</p>
    </main>`
  });
}

function send(res, request, status, body, headers, contentType = 'text/html; charset=utf-8') {
  res.writeHead(status, {
    'content-type': contentType,
    ...headers
  });
  if (request.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
}

function handle(request, response) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const head = request.method === 'HEAD';
  const read = request.method === 'GET' || head;

  if (!read) {
    send(response, request, 405, 'method not allowed', { allow: 'GET, HEAD' }, 'text/plain; charset=utf-8');
    return;
  }

  if (pathname === '/') {
    send(response, request, 200, LANDING, NEUTRAL_HEADERS);
    return;
  }

  if (pathname === '/vulnerable') {
    send(response, request, 200, VULNERABLE, VULNERABLE_HEADERS);
    return;
  }

  if (pathname === '/clean') {
    send(response, request, 200, CLEAN, CLEAN_HEADERS);
    return;
  }

  if (pathname === '/assets/style.css') {
    send(response, request, 200, STYLE, { 'cache-control': 'no-store' }, 'text/css; charset=utf-8');
    return;
  }

  if (pathname === '/health') {
    send(response, request, 200, JSON.stringify({ status: 'ok', site: 'mocksite' }), { 'cache-control': 'no-store' }, 'application/json; charset=utf-8');
    return;
  }

  send(response, request, 404, notFound(), NEUTRAL_HEADERS);
}

export function createMockServer() {
  return createServer(handle);
}
