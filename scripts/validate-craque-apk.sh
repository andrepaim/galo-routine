#!/usr/bin/env bash
# Run the browser suite against the files inside this APK, without a dev server.
set -euo pipefail
: "${ANDROID_HOME:?Set ANDROID_HOME to the SDK directory}"
apk=$(realpath "${1:?Pass a Rotina de Craque APK}")
tools="$ANDROID_HOME/build-tools/${CRAQUE_BUILD_TOOLS:-35.0.0}"
repo=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/zipalign" -c -P 16 4 "$apk"
"$tools/aapt2" dump badging "$apk" >"$tmp/manifest"
grep -F "package: name='br.com.andrepaim.rotinadecraque'" "$tmp/manifest"
grep -Fx "application-label:'Rotina de Craque'" "$tmp/manifest"
grep -Fx "uses-permission: name='android.permission.INTERNET'" "$tmp/manifest"
if grep -E 'uses-permission.*android\.permission\.|application-debuggable' "$tmp/manifest" |
    grep -Fvx "uses-permission: name='android.permission.INTERNET'"; then
  echo "Unexpected permission or debug build" >&2
  exit 1
fi
unzip -q "$apk" 'assets/*' -d "$tmp"
test -f "$tmp/assets/licenses/GPL-3.0.txt"
bundle="$tmp/assets/craque"
test -f "$bundle/licenses/fonts.md"
test -f "$bundle/licenses/third-party.md"
if unzip -Z1 "$apk" | grep -Ei '^(assets/(official/|view.json|design.json)|res/.*/spark_)|atletico-badge|google-services|firebase'; then
  echo "Unexpected private-edition assets or SDK" >&2
  exit 1
fi
if grep -riIlE 'galo|firebase|atletico-badge|spark_crest|news.google.com' "$bundle/assets" "$bundle/index.html"; then
  echo "Unexpected private-edition reference in public web assets" >&2
  exit 1
fi
CRAQUE_BUNDLE="$bundle" npm --prefix "$repo/spark-web" run test:craque
sha256sum "$apk"
