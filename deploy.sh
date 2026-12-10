#!/usr/bin/env bash
# Sophia Commons: safe production deploy
#   ./deploy.sh            build _deploy/ and publish it to sophiacommons.org
#   ./deploy.sh --preview  build and publish to a private draft URL (not the live site)
#
# Only the public website files are copied into _deploy/. Nothing else in this folder
# (API keys, outreach lists, docs, backend code, spreadsheets) can reach the internet.
set -euo pipefail
cd "$(dirname "$0")"

PUBLIC_FILES=(
  e3215b7ec0b01b92545c239d0e656f20.txt
  index.html offline.html signup.html steiner_audio.json steiner_lectures.json library.html library.js library.css remedies.html remedies.js remedies.css remedies.json doctors.html doctors.js doctors.css ai.html app.html ai_stats.html ai_stats.js sophia_commons_v9.css sophia_commons_v9.js blog.js miq_articles.js ss_articles.js claims.js events_organizer.js advent.js account.js saved.js home2.js admin2.js about2.js board.js resources2.js social2.js profiles.js i18n.js sb-init.js sw.js manifest.json
  robots.txt llms.txt sitemap.xml _redirects googleae2ea1fc1aac5bc6.html
  logo.svg logo.png icon-192.png icon-512.png favicon.ico favicon-32.png apple-touch-icon.png og-image.jpg
)

echo "→ Building _deploy/"
rm -rf _deploy && mkdir -p _deploy/lang
for f in "${PUBLIC_FILES[@]}"; do
  [ -f "$f" ] && cp "$f" _deploy/ || echo "  (skipped missing $f)"
done
cp lang/*.json _deploy/lang/
mkdir -p _deploy/fonts && cp fonts/*.woff2 _deploy/fonts/
mkdir -p _deploy/img && cp -R img/. _deploy/img/
# Proof of domain ownership for the official MCP Registry (public key only; private key stays in ~/.config/sophia-commons)
mkdir -p _deploy/.well-known && cp .well-known/mcp-registry-auth .well-known/assetlinks.json .well-known/openai-apps-challenge _deploy/.well-known/   # assetlinks.json links the Android app (owner, 2026-11-21); openai-apps-challenge verifies the domain for the ChatGPT plugin (2026-11-30)

echo "→ Prerendering static pages and sitemap (falls back to the plain app if Supabase is unreachable)"
if ! node automation/prerender.mjs _deploy; then
  echo "  (prerender failed; deploying without static pages, keeping the repo sitemap)"
  find _deploy -name '*.html' ! -name index.html ! -name 'google*.html' -delete 2>/dev/null || true
  cp sitemap.xml _deploy/sitemap.xml
fi

echo "→ Checking for secrets"
if grep -rIl -E 'sb_secret_|service_role|sbp_[0-9a-f]{20}|re_[A-Za-z0-9]{20}|RESEND_API_KEY=' _deploy; then
  echo "✗ A file above looks like it contains a secret. Deploy stopped." >&2
  exit 1
fi

echo "→ Checking that pages load the site stylesheet with a version (it is cached for a year)"
for f in _deploy/*.html; do
  if grep -q 'href="/sophia_commons_v9.css"' "$f"; then echo "  ! $f loads /sophia_commons_v9.css without ?v=, so visitors may see an old copy" >&2; fi
done
echo "→ Checking the JavaScript parses"
node --check _deploy/sophia_commons_v9.js
node --check _deploy/i18n.js
node --check _deploy/events_organizer.js
node --check _deploy/account.js
node --check _deploy/saved.js
node --check _deploy/remedies.js
node --check _deploy/doctors.js
for j in _deploy/lang/*.json; do node -e "JSON.parse(require('fs').readFileSync('$j','utf8'))"; done

echo "→ $(find _deploy -type f | wc -l | tr -d ' ') files ready (top level shown):"
find _deploy -maxdepth 1 -type f | sed 's|^_deploy/|   |' | sort

if [ "${1:-}" = "--preview" ]; then
  npx --yes netlify-cli deploy --dir=_deploy
else
  npx --yes netlify-cli deploy --prod --dir=_deploy
fi
