#!/bin/sh
set -eu

: "${STATUS_DOMAIN_CADDY_ASK_SECRET:?Set the shared Caddy issuance secret}"
# Caddy's ask endpoint takes a URL. Escape each byte before Caddyfile substitution.
# od -v keeps repeated blocks, including long runs of identical secret bytes.
STATUS_DOMAIN_CADDY_ASK_QUERY_VALUE=$(
    printf '%s' "$STATUS_DOMAIN_CADDY_ASK_SECRET" |
        od -An -v -tx1 |
        awk '{ for (i = 1; i <= NF; i++) printf "%%%s", $i }'
)
export STATUS_DOMAIN_CADDY_ASK_QUERY_VALUE
exec "$@"
