#!/usr/bin/env bash
# Builds the ChatGPT plugin ZIP for platform.openai.com/plugins (owner, 2026-11-27).
#   ./make_zip.sh https://youtu.be/xxxx      the demo video link OpenAI's review requires
# Output: chatgpt_plugin/dist/sophia-commons-<version>.zip (plugin.json, mcp.json, skills/, assets/ at the ZIP root)
set -euo pipefail
cd "$(dirname "$0")"
#   ./make_zip.sh --draft                    no video yet: leaves the demo link out, to start OpenAI's automated checks
DEMO="${1:-}"
if [[ "$DEMO" != "--draft" && ! "$DEMO" =~ ^https:// ]]; then
  echo "Give the demo video link (https://...), e.g. ./make_zip.sh https://youtu.be/abc123, or --draft" >&2
  exit 1
fi
VERSION=$(python3 -I -c "import json; print(json.load(open('plugin.json'))['version'])")
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp -R mcp.json skills assets "$STAGE"/
# Put the demo link in, and check the manifest is valid JSON with no placeholders left
python3 -I - "$DEMO" "$STAGE/plugin.json" <<'EOF'
import json, sys
demo, out = sys.argv[1], sys.argv[2]
data = json.load(open('plugin.json', encoding='utf-8'))
review = data['extensions']['com.openai']['review']
if demo == '--draft':
    review.pop('demo_recording_url', None)
else:
    review['demo_recording_url'] = demo
text = json.dumps(data, indent=2, ensure_ascii=False) + '\n'
if '__' in text:
    sys.exit('a placeholder is still in plugin.json')
open(out, 'w', encoding='utf-8').write(text)
EOF
mkdir -p dist
SUFFIX=""; [ "$DEMO" = "--draft" ] && SUFFIX="-draft"
rm -f "dist/sophia-commons-$VERSION$SUFFIX.zip"
(cd "$STAGE" && zip -qr -X "$OLDPWD/dist/sophia-commons-$VERSION$SUFFIX.zip" plugin.json mcp.json skills assets)
unzip -l "dist/sophia-commons-$VERSION$SUFFIX.zip" | tail -1
cp "dist/sophia-commons-$VERSION$SUFFIX.zip" ~/Desktop/
echo "Ready: ~/Desktop/sophia-commons-$VERSION$SUFFIX.zip"
