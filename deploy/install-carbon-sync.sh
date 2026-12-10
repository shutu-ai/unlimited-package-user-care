#!/usr/bin/env bash
set -euo pipefail

PACKAGE_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
APP_ROOT=${APP_ROOT:-/opt/unlimited-fup-carbon-sync}
CONFIG_PATH=${CONFIG_PATH:-/etc/unlimited-fup-carbon-sync.json}
ENV_PATH=${ENV_PATH:-/etc/unlimited-fup-carbon-sync.env}
ENABLE_TIMERS=0

usage() {
  cat <<'EOF'
Usage: bash ./deploy/install-carbon-sync.sh [--enable]

The installer uses a bundled Python runtime and offline wheelhouse.
--enable starts cron-scheduled daily T-1 and 15-minute live jobs.
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --enable) ENABLE_TIMERS=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this installer as root" >&2
  exit 1
fi
if ! command -v systemctl >/dev/null 2>&1; then
  echo "systemctl is required" >&2
  exit 1
fi
if ! command -v crontab >/dev/null 2>&1; then
  echo "crontab is required" >&2
  exit 1
fi

PYTHON_BIN=""
for candidate in "$PACKAGE_ROOT/runtime/bin/python3.11" "$PACKAGE_ROOT/runtime/bin/python3"; do
  if [ -f "$candidate" ]; then
    chmod 0755 "$candidate"
    PYTHON_BIN="$candidate"
    break
  fi
done
if [ -z "$PYTHON_BIN" ]; then
  echo "Bundled Python runtime not found under $PACKAGE_ROOT/runtime/bin" >&2
  exit 1
fi
if [ ! -d "$PACKAGE_ROOT/wheelhouse" ]; then
  echo "Offline wheelhouse not found: $PACKAGE_ROOT/wheelhouse" >&2
  exit 1
fi

install -d -o root -g root -m 0750 "$APP_ROOT" "$APP_ROOT/logs" "$APP_ROOT/venv"
if [ "$PACKAGE_ROOT" != "$APP_ROOT" ]; then
  cp -a "$PACKAGE_ROOT/etl" "$PACKAGE_ROOT/runtime" "$PACKAGE_ROOT/wheelhouse" "$PACKAGE_ROOT/vendor" "$PACKAGE_ROOT/deploy" "$APP_ROOT/"
fi

if [ ! -x "$APP_ROOT/venv/bin/python" ]; then
  if [ -e "$APP_ROOT/venv" ]; then
    echo "Existing venv is incomplete; remove it manually before reinstalling: $APP_ROOT/venv" >&2
    exit 1
  fi
  export LD_LIBRARY_PATH="$APP_ROOT/runtime/lib:/usr/lib64${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  "$PYTHON_BIN" -m venv --without-pip --copies "$APP_ROOT/venv"
fi

export LD_LIBRARY_PATH="$APP_ROOT/runtime/lib:/usr/lib64${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
site_packages="$APP_ROOT/venv/lib/python3.11/site-packages"
install -d -o root -g root -m 0755 "$site_packages"
"$PYTHON_BIN" -m pip install \
  --no-index --find-links "$APP_ROOT/wheelhouse" \
  --target "$site_packages" \
  --requirement "$APP_ROOT/etl/requirements.txt"

if [ ! -f "$CONFIG_PATH" ]; then
  install -o root -g root -m 0600 "$APP_ROOT/etl/config.example.json" "$CONFIG_PATH"
fi
if [ ! -f "$ENV_PATH" ]; then
  install -o root -g root -m 0600 "$APP_ROOT/deploy/unlimited-fup-carbon-sync.env.example" "$ENV_PATH"
fi

for unit in \
  unlimited-fup-carbon-sync.service \
  unlimited-fup-carbon-sync.timer \
  unlimited-fup-carbon-sync-live.service \
  unlimited-fup-carbon-sync-live.service; do
  sed "s|/opt/unlimited-fup-carbon-sync|$APP_ROOT|g" \
    "$APP_ROOT/deploy/systemd/$unit" \
    | install -o root -g root -m 0644 /dev/stdin "/etc/systemd/system/$unit"
done
install -m 0644 "$APP_ROOT/deploy/unlimited-fup-carbon-sync.cron" /etc/cron.d/unlimited-fup-carbon-sync
systemctl daemon-reload
systemctl stop unlimited-fup-carbon-sync-live.timer unlimited-fup-carbon-sync.timer 2>/dev/null || true
systemctl disable unlimited-fup-carbon-sync-live.timer unlimited-fup-carbon-sync.timer 2>/dev/null || true
systemctl restart cron 2>/dev/null || systemctl restart crond 2>/dev/null || true

echo "Installed unlimited-fup-carbon-sync under $APP_ROOT"
echo "Review $CONFIG_PATH and $ENV_PATH. Cron schedules installed; cron started only with --enable."
