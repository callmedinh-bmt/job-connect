#!/bin/sh
set -eu

echo "{\"level\":\"INFO\",\"module\":\"entrypoint-worker\",\"time\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"message\":\"starting worker process\"}"

if [ "$#" -gt 0 ]; then
    exec "$@"
fi

exec pnpm worker
