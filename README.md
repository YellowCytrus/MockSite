# MockSite

Два профиля одного сайта для демонстрации WebAudit в GitHub Actions.

| Профиль | URL | Ожидание |
| --- | --- | --- |
| vulnerable | `http://vuln.176-53-233-193.sslip.io/vulnerable/` | аудит находит проблемы, job падает |
| clean | `https://clean.176-53-233-193.sslip.io/clean/` | 0 находок, job зелёный |

`vulnerable` намеренно отдаётся по HTTP без редиректа и с плохими заголовками.
`clean` — эталон: валидный Let's Encrypt-сертификат, HSTS, CSP,
`X-Frame-Options`, `X-Content-Type-Options`, безопасная cookie и
`Cache-Control: no-store`.

## Локально

```bash
node --test          # один тест: профили действительно разные
npm start            # http://127.0.0.1:8081/
```

Проверить заголовки:

```bash
curl -sI http://127.0.0.1:8081/vulnerable/
curl -sI http://127.0.0.1:8081/clean/
```

Зависимостей нет, `npm install` не нужен.

## GitHub Actions

Workflow `.github/workflows/ci.yml`:

- **test** — `npm test` на push и pull request;
- **audit** — ручной запуск (`workflow_dispatch`) с параметром `target`:
  `vulnerable` или `clean`.

Перед первым запуском добавьте в **Settings → Secrets and variables → Actions**:

- secret `WEBAUDIT_TOKEN` — токен сотрудника WebAudit;
- variable `WEBAUDIT_API_URL` — необязательно, по умолчанию
  `http://176.53.233.193`.

Дальше: **Actions → ci → Run workflow**. Два запуска подряд:

1. `target=vulnerable` → job красный, в артефакте 10 находок, включая
   CVE-2021-23017;
2. `target=clean` → job зелёный, в артефакте 0 находок.

Джоба делает один `curl` в синхронный эндпоинт
`POST http://176.53.233.193/api/v1/audits/ci`. Сервис сам создаёт аудит,
ждёт результат и отвечает `200` (чисто) или `422` (есть находки). Поэтому
`curl --fail-with-body` роняет job на `422` и сохраняет JSON в
`audit-result.json`. Артефакт загружается даже у упавшей джобы.

## Что специально сломано в vulnerable

- `X-Powered-By: nginx/1.18.0` → CVE-2021-23017 (high).
- Нет HSTS, CSP, `X-Frame-Options`, `X-Content-Type-Options`.
- `Referrer-Policy: unsafe-url`.
- Cookie без `Secure`, `HttpOnly`, `SameSite`.
- `Cache-Control: public, max-age=3600` вместе с `Set-Cookie`.
- HTTP-версия отвечает `200`, без редиректа на HTTPS.

Не чините этот профиль: он нужен, чтобы демонстрировать падение аудита.

## Docker

```bash
docker build -t webaudit-mock:local .
docker run --rm -p 8081:8081 webaudit-mock:local
```

На демо-сервере контейнер слушает только `127.0.0.1:8081`, наружу его отдаёт
nginx. TLS и nginx настраиваются на сервере, в этом репозитории только
приложение и CI.

Раньше здесь был мок egress-политики; для демо веб-аудита он заменён этим
стендом.
