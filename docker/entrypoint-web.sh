#!/bin/sh
set -eu

echo "{\"level\":\"INFO\",\"module\":\"entrypoint-web\",\"time\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"message\":\"running database migrations\"}"
NODE_PATH="${MIGRATOR_NODE_PATH:-/opt/migrator/node_modules}" tsx scripts/migrate.ts

echo "{\"level\":\"INFO\",\"module\":\"entrypoint-web\",\"time\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"message\":\"starting next standalone server\"}"
exec node server.js
