#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "Запустите из корня репозитория." >&2; exit 1; }
cd "$ROOT"

if [[ -f .local-run/frontend.pid ]]; then
  PID="$(cat .local-run/frontend.pid)"
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID" || true
    echo "Frontend остановлен (PID $PID)."
  fi
  rm -f .local-run/frontend.pid
fi

(cd backend && docker compose down)
echo "Сервисы остановлены. Данные PostgreSQL сохранены."
