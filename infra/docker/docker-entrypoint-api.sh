#!/bin/sh
set -eu
cd /repo/apps/api
echo "Running database migrations..."
pnpm exec prisma migrate deploy
echo "Starting API..."
exec "$@"