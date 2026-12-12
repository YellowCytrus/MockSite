# MockSite

Мок-сайт для ручного аудита исходящего TCP-трафика. Приложение намеренно нарушает собственную политику egress: в разрешённом списке только `80, 443, 5432, 8080, 8443`, а сервис `legacy-telemetry` открывает сокет на `127.0.0.1:9999`. Порт `9999` в списке отсутствует.

Это учебный стенд. Никакой полезной нагрузки, никаких внешних адресов: все соединения идут на loopback.

## Что происходит

1. Сервер поднимается на `http://127.0.0.1:8080` и сразу запускает probe.
2. Для каждого сервиса из `config/services.json` открывается настоящий TCP-сокет через `node:net`.
3. Результат проверяется по `policy/egress-allowlist.json`.
4. `self-health` на порту `8080` проходит проверку. `legacy-telemetry` на порту `9999` получает вердикт `violation`, даже если handshake успешен.

Вердикт и сырые результаты видны в UI и в JSON API. В лог пишутся обе стороны: и приложение, и слушатель на `9999`.

## Запуск

Нужен Node.js 20+. Зависимостей нет, `npm install` не требуется.

```bash
npm run demo
```

`npm run demo` поднимает два процесса: слушатель на `9999` (`scripts/target.mjs`) и сайт на `8080`. Откройте <http://127.0.0.1:8080>.

Либо в двух терминалах:

```bash
npm run target
npm start
```

Если запустить только `npm start`, сайт всё равно попытается открыть сокет на `9999`. В этом случае в колонке TCP будет `refused` (`ECONNREFUSED`), но нарушение политики никуда не денется.

## Как аудировать вручную

UI уже показывает всё нужное, но нарушение можно подтвердить независимо от него.

Лог сайта при старте:

```text
2026-12-12T11:29:52.704Z WARN  service configured on an unapproved egress port service=legacy-telemetry port=9999
2026-12-12T11:29:52.708Z ERROR egress policy violation: port not allowlisted service=legacy-telemetry target=127.0.0.1:9999 port=9999 allowed=false tcp=connected ms=0.8 allowlist=80,443,5432,8080,8443
2026-12-12T11:29:52.708Z ERROR egress verdict: violation trigger=boot ms=3.6
```

Лог слушателя на непроверенном порту подтверждает, что соединение реальное:

```text
[target] 2026-12-12T11:29:52.432Z listening on 127.0.0.1:9999 (port NOT in the egress allowlist)
[target] 2026-12-12T11:29:52.707Z connection from 127.0.0.1:35854
```

Перезапустить probe из консоли:

```bash
curl -s -X POST http://127.0.0.1:8080/api/probe | jq '.lastProbe'
```

Посмотреть сам SYN/handshake:

```bash
sudo tcpdump -ni lo 'tcp port 9999'
```

Проверить, что порт не входит в политику:

```bash
jq '.allowedPorts' policy/egress-allowlist.json
```

## Файлы

| Путь | Назначение |
| --- | --- |
| `policy/egress-allowlist.json` | Согласованный список портов. Источник истины для аудита. |
| `config/services.json` | Описание сервисов. Здесь зашит проблемный порт `9999`. |
| `src/egress.js` | Открытие TCP-сокета и проверка порта по allowlist. |
| `src/server.js` | HTTP-сервер, API `/api/state` и `/api/probe`, статика. |
| `public/` | UI: вердикт, таблица соединений, политика, audit log. |
| `scripts/target.mjs` | Тестовый TCP-слушатель на `9999`, чтобы handshake был успешным. |
| `test/egress-policy.test.js` | Один тест: достижимый порт вне allowlist даёт `violation`. |

## Тест

```bash
npm test
```

Один тест поднимает локальный TCP-слушатель на случайном порту и проверяет три вещи:

- probe реально подключается к этому порту (`tcp=connected`);
- порт не входит в allowlist, поэтому вердикт `violation`;
- разрешённый порт остаётся `ok`.

## CI/CD

`.github/workflows/ci.yml`:

- **test** запускается на каждый push в `main` и на pull request: `npm test`.
- **release** запускается на тег `v*`, только после успешного теста. Команда `npm run build` собирает пакет `dist/mocksite-<version>.tgz` и SHA-256, затем workflow публикует оба файла в GitHub Releases.

Сделать релиз:

```bash
git tag v0.1.1
git push origin v0.1.1
```

После этого в Releases появятся `mocksite-0.1.1.tgz` и `mocksite-0.1.1.tgz.sha256`.

## API

- `GET /api/state` возвращает политику, сервисы, последний probe, статус выполнения и последние 200 строк лога.
- `POST /api/probe` запускает новый probe и возвращает обновлённое состояние.

## Важно

Порт `9999` добавлен специально. Это не баг фреймворка и не случайность: сайт нарушает политику, которую сам же и показывает. Не разворачивайте этот билд в инфраструктуре, где действуют реальные egress-правила.
