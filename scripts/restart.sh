#!/bin/sh
set -e
listener() {
  ss -ltnpH 'sport = :8790' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2
}
pid=$(listener)
if [ -n "$pid" ]; then
  kill "$pid"
  while [ -n "$(listener)" ]; do
    sleep 0.2
  done
fi
mkdir -p data
setsid nohup npm start > data/app.log 2>&1 < /dev/null &
for _ in $(seq 1 120); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' localhost:8790/api/v1/view)" = 200 ]; then
    echo 'Outpace is running on http://localhost:8790'
    exit 0
  fi
  sleep 1
done
echo 'Outpace did not answer in two minutes. See data/app.log' >&2
exit 1
