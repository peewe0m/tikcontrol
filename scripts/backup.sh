#!/bin/sh
set -eu
umask 077
mkdir -p /archives
while true; do
  name="/archives/tikcontrol-$(date -u +%Y%m%dT%H%M%SZ).dump"
  if pg_dump -Fc --no-owner -f "$name.part" && pg_restore -f /dev/null "$name.part" && mv "$name.part" "$name"; then
    echo "Verified PostgreSQL archive $name"
    find /archives -name 'tikcontrol-*.dump' -type f -mtime +29 -delete
    [ "${1:-}" != once ] || exit 0
    sleep 86400
  else
    echo "PostgreSQL archive failed" >&2
    [ "${1:-}" != once ] || exit 1
    sleep 600
  fi
done
