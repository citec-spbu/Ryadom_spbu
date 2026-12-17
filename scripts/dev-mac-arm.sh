#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || {
  echo "Запустите скрипт из клонированного репозитория Ryadom_spbu." >&2
  exit 1
}
cd "$ROOT"

if [[ "$(uname -s)" != "Darwin" || "$(uname -m)" != "arm64" ]]; then
  echo "Этот скрипт предназначен для macOS на Apple Silicon (arm64)." >&2
  exit 1
fi

if ! command -v brew >/dev/null 2>&1; then
  echo "Не найден Homebrew. Установите его с https://brew.sh/, затем повторите запуск." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]]; then
  echo "Устанавливаю Node.js 22…"
  brew install node@22
fi
if brew list --formula node@22 >/dev/null 2>&1; then export PATH="$(brew --prefix node@22)/bin:$PATH"; fi
command -v npm >/dev/null 2>&1 || { echo "npm не найден после установки Node.js." >&2; exit 1; }

if ! command -v docker >/dev/null 2>&1; then
  echo "Устанавливаю Docker Desktop…"
  brew install --cask docker
fi
if ! docker info >/dev/null 2>&1; then
  echo "Запускаю Docker Desktop…"
  open -a Docker
  for _ in {1..60}; do
    docker info >/dev/null 2>&1 && break
    sleep 2
  done
fi
docker info >/dev/null 2>&1 || {
  echo "Docker Desktop не запустился. Откройте Docker Desktop вручную и повторите скрипт." >&2
  exit 1
}

git remote get-url upstream >/dev/null 2>&1 || git remote add upstream https://github.com/mshipilov5/Ryadom_spbu.git
echo "Получаю main и PR #192/#193…"
git fetch upstream \
  +refs/heads/main:refs/remotes/upstream/main \
  +refs/pull/192/head:refs/remotes/upstream/pr-192 \
  +refs/pull/193/head:refs/remotes/upstream/pr-193

BRANCH="local/combined-pr-192-193"
if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
  echo "Ветка $BRANCH уже существует. Не перезаписываю её, чтобы сохранить ваши изменения." >&2
  echo "Удалите её вручную только если уверены, что локальные изменения не нужны:" >&2
  echo "  git branch -D $BRANCH" >&2
  exit 1
fi

git switch -c "$BRANCH" upstream/main
echo "Сливаю PR #192…"
if ! git merge --no-edit upstream/pr-192; then
  echo "В PR #192 возник конфликт. Скрипт остановлен; разрешите конфликт и повторите запуск с чистой ветки." >&2
  exit 1
fi

echo "Сливаю PR #193. При совпадении изменений приоритет отдаётся более поздней реализации PR #193…"
if ! git merge --no-edit -X theirs upstream/pr-193; then
  echo "Остались конфликты после слияния PR #193. Проверьте git status и разрешите их вручную." >&2
  exit 1
fi

# PR #193 реализует тот же дневник с адресной отправкой психологу.
# Удаляем альтернативную таблицу/обработчики из PR #192, чтобы не держать две модели дневника.
git rm -f \
  backend/internal/controller/http/wall.go \
  backend/internal/store/submissions/wall.go \
  backend/internal/data/000009_private_wall.up.sql \
  backend/internal/data/000009_private_wall.down.sql 2>/dev/null || true
if ! git diff --cached --quiet; then
  git commit -m "Resolve private journal implementation alongside event registration"
fi

if ! command -v go >/dev/null 2>&1; then
  echo "Устанавливаю Go…"
  brew install go
fi

echo "Проверяю backend…"
(
  cd backend
  go test ./...
)

if [[ ! -f backend/.env ]]; then
  umask 077
  cat > backend/.env <<'ENV'
HTTP_ADDR=:8080
CORS_ALLOWED_ORIGINS=http://localhost:3000
AUTH_COOKIE_SECURE=false
DATABASE_URL=postgres://ryadom:ryadom@localhost:5432/ryadom?sslmode=disable
ENV
fi

mkdir -p frontend
node <<'NODE'
const fs = require('node:fs');
const path = 'frontend/.env.local';
const managed = new Set(['HOME_API_MODE', 'HOME_API_URL', 'HOME_API_PATH', 'AUTH_API_BASE_URL', 'PSYCHO_API_MODE', 'PSYCHO_API_BASE_URL']);
const existing = fs.existsSync(path) ? fs.readFileSync(path, 'utf8').split(/\r?\n/) : [];
const kept = existing.filter(line => {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=/);
  return !match || !managed.has(match[1]);
});
kept.push(
  'HOME_API_URL=http://localhost:8080',
  'HOME_API_PATH=/api/v1/home',
  'AUTH_API_BASE_URL=http://localhost:8080',
  'PSYCHO_API_MODE=backend',
  'PSYCHO_API_BASE_URL=http://localhost:8080'
);
fs.writeFileSync(path, kept.filter(Boolean).join('\n') + '\n', { mode: 0o600 });
NODE

echo "Подтягиваю frontend-зависимости…"
(
  cd frontend
  if [[ -f package-lock.json ]]; then npm ci; else npm install; fi
  npm test
)

echo "Запускаю PostgreSQL и Go backend…"
(
  cd backend
  docker compose up --build -d
)

echo "Ожидаю готовности backend…"
backend_ready=0
for _ in {1..45}; do
  if curl --silent --fail http://localhost:8080/health >/dev/null; then
    backend_ready=1
    break
  fi
  sleep 2
done
if [[ "$backend_ready" -ne 1 ]]; then
  (cd backend && docker compose logs --tail=100 api postgres)
  echo "Backend не прошёл health check." >&2
  exit 1
fi

mkdir -p .local-run
if [[ -f .local-run/frontend.pid ]] && kill -0 "$(cat .local-run/frontend.pid)" 2>/dev/null; then
  echo "Frontend уже запущен (PID $(cat .local-run/frontend.pid))."
else
  echo "Запускаю Next.js…"
  (
    cd frontend
    nohup npm run dev -- --hostname 127.0.0.1 -p 3000 > ../.local-run/frontend.log 2>&1 &
    echo $! > ../.local-run/frontend.pid
  )
fi

frontend_ready=0
for _ in {1..45}; do
  if curl --silent --fail http://localhost:3000 >/dev/null; then
    frontend_ready=1
    break
  fi
  sleep 2
done
if [[ "$frontend_ready" -ne 1 ]]; then
  tail -n 100 .local-run/frontend.log || true
  echo "Frontend не прошёл проверку запуска." >&2
  exit 1
fi

echo
echo "Приложение запущено:"
echo "  Frontend: http://localhost:3000"
echo "  Backend:  http://localhost:8080"
echo "  Health:   http://localhost:8080/health"
echo "Логи frontend: .local-run/frontend.log"
echo "Остановка: bash scripts/stop-mac-arm.sh"
