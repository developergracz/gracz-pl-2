# Global mobile header and footer R1

The public site is published directly from `maintenance-site`. The source of
truth for markup is the mobile shadow tree in `index.html`. The builder takes
the menu handlers from `home.mjs`, the lazy R3 launcher from `direct-home.js`
and the inactive forms from `account-dialogs.mjs`. Both components link the
same scoped stylesheet as the homepage. No page fetch is required to render
the shell. Keep existing desktop markup and add one pair of hosts per new
document. Admin documents must stay outside the shell.

Run from the root with the consent workflow's Playwright on NODE_PATH and
CHROME pointing to Chrome or Chromium.

```sh
node scripts/build-global-mobile.mjs
node scripts/build-public-snapshot.cjs
node scripts/build-global-mobile.mjs --check
```

The snapshot is only the public R3 allowlist. It lets contact and newsletter
pages load the same public text under their existing connect-src policy. The
settings-only entry does not start Google Analytics. Cookie choices remain
origin-local. Regenerate on public content changes. Publish the matching
assets in the other static export with its sync script. Independent origins
require separate releases.

The existing Consent browser E2E job runs both engines. For local checks,
serve maintenance-site on 4173 and run the following commands. Set PORTAL
to the local second origin and EXPORT_DIR to its static output to include
the second site, hash routes and quick game entries. No credentials or live
writes are required.

```sh
node tests/consent/global-mobile.cjs chromium
node tests/consent/global-mobile.cjs webkit
```

The four-action row uses a separate `assets/global-mobile-actions.css` only
inside shared subpage headers. Do not append these rules to the critical
homepage stylesheet. The canonical home must never request the extra sheet.
