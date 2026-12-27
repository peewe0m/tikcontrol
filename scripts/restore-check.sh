#!/bin/sh
# Run inside the backups service. Never replace the live database.
set -eu
archive=$(ls -t /archives/tikcontrol-*.dump | head -1)
test -s "$archive"
target="tc_drill_$(date +%s)_$$"
createdb "$target"
trap 'dropdb "$target"' EXIT
pg_restore --exit-on-error --no-owner --dbname="$target" "$archive"
summary(){
  psql -X -v ON_ERROR_STOP=1 -d "$1" -Atc '
    SELECT (SELECT COUNT(*) FROM "Organization"),
           (SELECT COUNT(*) FROM "Owner"),
           (SELECT COUNT(*) FROM "Router"),
           (SELECT COUNT(*) FROM "Branch"),
           (SELECT COUNT(*) FROM "BranchSale"),
           (SELECT COUNT(*) FROM "Assignment"),
           (SELECT COUNT(*) FROM "Checkout"),
           (SELECT COUNT(*) FROM "Checkout" WHERE "paidAt" IS NOT NULL),
           (SELECT COUNT(*) FROM "Payment"),
           (SELECT COALESCE(SUM(cents),0) FROM "Payment"),
           (SELECT COALESCE(SUM(cents),0) FROM "BranchSale"),
           (SELECT COUNT(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL);'
}
source_counts=$(summary "$PGDATABASE")
restored_counts=$(summary "$target")
if [ "$source_counts" != "$restored_counts" ]; then
 echo 'Mismatch. Check for writes since backup and repeat in a quiet window.' >&2
 exit 1
fi
echo "Restore verified against live record counts, totals and migration count: $(basename "$archive")"
