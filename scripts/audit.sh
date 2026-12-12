#!/usr/bin/env bash
# Запускает аудит URL через WebAudit API, ждёт результат, кладёт JSON в artifacts
# и падает, если найдена хотя бы одна проблема.
#
# Использование:
#   WEBAUDIT_TOKEN=sk-audit-... ./scripts/audit.sh http://example.com/
#   WEBAUDIT_API_URL=http://127.0.0.1:5080 WEBAUDIT_TOKEN=... ./scripts/audit.sh ...
#
# Переменные:
#   WEBAUDIT_API_URL        база API, по умолчанию http://176.53.233.193
#   WEBAUDIT_TOKEN          токен сотрудника (обязателен)
#   WEBAUDIT_TIMEOUT_SECONDS тайм-аут ожидания, по умолчанию 180
set -euo pipefail

URL="${1:-}"
OUT_DIR="${2:-artifacts}"

if [ -z "$URL" ]; then
  echo "usage: WEBAUDIT_TOKEN=... $0 <url> [output-dir]" >&2
  exit 2
fi

API_URL="${WEBAUDIT_API_URL:-http://176.53.233.193}"
API_URL="${API_URL%/}"
TOKEN="${WEBAUDIT_TOKEN:-}"
TIMEOUT_SECONDS="${WEBAUDIT_TIMEOUT_SECONDS:-180}"

if [ -z "$TOKEN" ]; then
  echo "WEBAUDIT_TOKEN не задан. Добавьте секрет репозитория или передайте токен в окружении." >&2
  exit 2
fi

for tool in curl jq; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Не найдена команда $tool." >&2
    exit 2
  fi
done

mkdir -p "$OUT_DIR"

slug=$(printf '%s' "$URL" | sed -E 's#^https?://##; s#[^A-Za-z0-9._-]+#_#g; s#^_+##; s#_+$##')
[ -n "$slug" ] || slug=target

result_file="$OUT_DIR/audit-$slug.json"
findings_file="$OUT_DIR/audit-$slug-findings.json"
summary_file="$OUT_DIR/audit-$slug.md"
request_file=$(mktemp)
trap 'rm -f "$request_file"' EXIT

echo "==> Аудит: $URL"
echo "==> API:   $API_URL"

payload=$(jq -n --arg url "$URL" '{url: $url, modules: ["http_tls", "cve"]}')
http_code=$(curl -sS --max-time 30 -o "$request_file" -w '%{http_code}' \
  -X POST "$API_URL/api/v1/audits" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d "$payload" || true)

if [ "$http_code" != "202" ]; then
  echo "Не удалось создать аудит: HTTP $http_code" >&2
  cat "$request_file" >&2
  echo >&2
  exit 1
fi

audit_id=$(jq -r '.id // empty' "$request_file")
if [ -z "$audit_id" ]; then
  echo "API не вернул id аудита." >&2
  cat "$request_file" >&2
  exit 1
fi

echo "==> ID:    $audit_id"
echo "==> Ждём результат (до ${TIMEOUT_SECONDS} с)"

deadline=$((SECONDS + TIMEOUT_SECONDS))
status="queued"
while [ "$SECONDS" -lt "$deadline" ]; do
  http_code=$(curl -sS --max-time 15 -o "$request_file" -w '%{http_code}' \
    -H "Authorization: Bearer $TOKEN" \
    "$API_URL/api/v1/audits/$audit_id" || true)

  if [ "$http_code" != "200" ]; then
    echo "Статус аудита недоступен: HTTP $http_code" >&2
    cat "$request_file" >&2
    echo >&2
    exit 1
  fi

  status=$(jq -r '.status // empty' "$request_file")

  case "$status" in
    completed)
      break
      ;;
    failed)
      echo "Аудит завершился ошибкой:" >&2
      jq . "$request_file" >&2
      exit 1
      ;;
    queued|running)
      sleep 2
      ;;
    *)
      echo "Неизвестный статус аудита: ${status:-<empty>}" >&2
      jq . "$request_file" >&2
      exit 1
      ;;
  esac
done

if [ "$status" != "completed" ]; then
  echo "Аудит не завершился за ${TIMEOUT_SECONDS} с (status=$status)." >&2
  exit 1
fi

http_code=$(curl -sS --max-time 30 -o "$result_file" -w '%{http_code}' \
  -H "Authorization: Bearer $TOKEN" \
  "$API_URL/api/v1/audits/$audit_id/result" || true)

if [ "$http_code" != "200" ]; then
  echo "Не удалось получить результат: HTTP $http_code" >&2
  cat "$result_file" >&2
  echo >&2
  exit 1
fi

# Некоторые версии API не добавляют CVE-совпадения в .findings: они лежат
# только в modules.cve.data.matches. Собираем единый список, чтобы CI видел
# и обычные находки, и известные CVE.
jq '
  (.findings // []) as $findings
  | (if any($findings[]?; .cve != null) then []
     else
       [.modules.cve.data.matches[]? | {
         id: ("cve:" + .cve),
         ruleId: .cve,
         title: .title,
         description: .description,
         status: "potential_vulnerability",
         severity: .severity,
         cve: { id: .cve, component: .component, version: .version },
         recommendation: .recommendation
       }]
     end) as $cve
  | ($findings + $cve)
' "$result_file" > "$findings_file"

total=$(jq 'length' "$findings_file")
high=$(jq '[.[] | select(.severity == "high")] | length' "$findings_file")
medium=$(jq '[.[] | select(.severity == "medium")] | length' "$findings_file")
low=$(jq '[.[] | select(.severity == "low")] | length' "$findings_file")
if [ "$high" -gt 0 ]; then
  headline="Требуется внимание: есть высокие риски"
elif [ "$total" -gt 0 ]; then
  headline="Есть замечания, которые стоит устранить"
else
  headline="Существенных проблем не обнаружено"
fi

echo
echo "Verdict:  $headline"
echo "Findings: $total (high $high, medium $medium, low $low)"
if [ "$total" -gt 0 ]; then
  jq -r '.[]? | "  [\(.severity)] \(.title) — \(.status)"' "$findings_file"
fi
echo "Artifact: $result_file"
echo "Findings: $findings_file"
echo

{
  printf '# WebAudit: %s\n\n' "$URL"
  printf -- '- Audit: `%s`\n' "$audit_id"
  printf -- '- API: `%s`\n' "$API_URL"
  printf -- '- Status: `completed`\n'
  printf -- '- Verdict: **%s**\n' "$headline"
  printf -- '- Findings: **%s** (high %s, medium %s, low %s)\n\n' "$total" "$high" "$medium" "$low"

  if [ "$total" -gt 0 ]; then
    printf '| Severity | Finding | Status |\n| --- | --- | --- |\n'
    jq -r '.[]? | [.severity, .title, .status] | @tsv' "$findings_file" |
      while IFS=$'\t' read -r severity title finding_status; do
        printf '| %s | %s | %s |\n' "$severity" "${title//|/\\|}" "$finding_status"
      done
    printf '\n'
  fi

  printf 'JSON: `%s`\n' "$result_file"
  printf 'Findings JSON: `%s`\n' "$findings_file"
} > "$summary_file"

if [ "$total" -gt 0 ]; then
  echo "Аудит нашёл проблемы: $total. Job падает." >&2
  exit 1
fi

echo "Аудит чистый: находок 0. Job зелёный."
