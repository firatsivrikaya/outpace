#!/bin/sh
# Rebuilds and restarts the running app, and waits until it answers.
set -e
pid=$(pgrep -f '^node server/index\.ts$' || true)
if [ -n "$pid" ]; then
  kill "$pid"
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
