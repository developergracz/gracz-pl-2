#!/bin/sh
# By default validate only the isolated maintenance responder.
set -eu
artifact_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "${GRACZ_BUSINESS_RUNTIME_ENABLED:-0}" = "1" ]; then
  repo_root=$(CDPATH= cd -- "$artifact_dir/../.." && pwd)
  cd "$repo_root"
  npm --prefix contact-api ci --omit=dev --ignore-scripts --no-audit --no-fund
  node --check contact-api/server.mjs
  node --check contact-api/auth/public-identity.mjs
  node --check contact-api/auth/page.mjs
  node --check contact-api/newsletter.mjs
  node --check contact-api/routes/newsletter-route.mjs
  node --check contact-api/persistence/newsletter-opt-in-store.mjs
  node --check contact-api/shared-guest.mjs
  if [ "${GRACZ_SHARED_GUEST_ENABLED:-0}" = "1" ]; then
    # The private, pinned submodule must be accessible via Render's authorized
    # Git checkout. Never put tokens in URLs or disable certificate checks.
    git submodule update --init -- guest-v11
    test "$(git -C guest-v11 rev-parse HEAD)" = "819b9452a6520413309d68903a9720c78298a35d"
    test -z "$(git -C guest-v11 status --porcelain --untracked-files=no)"
    cd guest-v11
    corepack enable
    pnpm install --frozen-lockfile
    pnpm exec tsc --build
    cd apps/web
    NEXT_PUBLIC_GRACZ_GUEST_PLAY=1 GRACZ_WEB_STATIC_EXPORT=1 NEXT_TELEMETRY_DISABLED=1 pnpm exec next build --webpack
  fi
  exit 0
fi
exec env -u NODE_OPTIONS -u NODE_PATH node --check "$artifact_dir/server.mjs"
