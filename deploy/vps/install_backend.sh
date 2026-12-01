#!/usr/bin/env bash
set -euo pipefail
# Additive Ubuntu deployment: dedicated service, loopback listener and persistent data.
[[ $EUID == 0 ]] || { echo 'Run with sudo.' >&2; exit 1; }
UPLOAD=${1:?Private upload directory required}
APP=/opt/attention-monitoring
STATE=/var/lib/attention-monitoring
CONFIG=/etc/attention-monitoring
SERVICE=attention-monitoring-api
[[ -f $UPLOAD/backend-source.tar.gz && -f $UPLOAD/backend.production.env ]] || exit 1
[[ ! -e /etc/systemd/system/$SERVICE.service ]] || { echo 'Service exists; use a reviewed update procedure.' >&2; exit 1; }
if ss -ltn 'sport = :18081' | tail -n +2 | grep -q .; then echo 'Port 18081 already occupied.' >&2; exit 1; fi
id attention-monitor >/dev/null 2>&1 || useradd --system --user-group --home-dir "$STATE" --create-home attention-monitor
install -d -m 0755 "$APP/releases"
install -d -o root -g attention-monitor -m 0750 "$CONFIG"
install -d -o attention-monitor -g attention-monitor -m 0750 "$STATE" "$STATE/backups"
RELEASE="$APP/releases/$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 0755 "$RELEASE"
tar -xzf "$UPLOAD/backend-source.tar.gz" --strip-components=1 -C "$RELEASE"
if ! python3 -m venv "$RELEASE/venv"; then
    echo 'Python venv support is missing. Install python3-venv for the system interpreter and retry.' >&2
    exit 1
fi
"$RELEASE/venv/bin/python" -m pip install --disable-pip-version-check -r "$RELEASE/requirements.txt"
install -o root -g attention-monitor -m 0640 "$UPLOAD/backend.production.env" "$CONFIG/backend.env"
ln -s "$CONFIG/backend.env" "$RELEASE/.env"
chown -R root:attention-monitor "$RELEASE"
chmod -R g+rX "$RELEASE"
cd "$RELEASE"
runuser -u attention-monitor -- "$RELEASE/venv/bin/python" -m alembic upgrade head
ln -s "$RELEASE" "$APP/current"
cat > /etc/systemd/system/"$SERVICE".service <<UNIT
# attention-monitoring managed service
[Unit]
Description=Attention Monitoring API
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
User=attention-monitor
Group=attention-monitor
WorkingDirectory=$APP/current
Environment=PYTHONDONTWRITEBYTECODE=1
Environment=PYTHONUNBUFFERED=1
ExecStart=$APP/current/venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 18081 --workers 1 --ws-max-size 65536 --proxy-headers --forwarded-allow-ips 127.0.0.1
Restart=on-failure
RestartSec=5
CPUWeight=25
MemoryHigh=192M
MemoryMax=256M
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$STATE
UMask=0027
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now "$SERVICE"
for attempt in $(seq 1 30); do
 if curl -fsS http://127.0.0.1:18081/api/ready >/dev/null 2>&1; then
  echo 'Backend installed and ready on 127.0.0.1:18081; public HTTPS and frontend origin remain to be configured.'
  exit 0
 fi
 sleep 1
done
systemctl status "$SERVICE" --no-pager --lines=8
exit 1
