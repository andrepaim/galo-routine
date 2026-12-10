#!/usr/bin/env bash
# Sign the unsigned release APK using an app-specific key kept outside Git.
set -euo pipefail
if [[ $# != 2 ]]; then
  echo "Usage: $0 unsigned-release.apk output.apk" >&2
  exit 2
fi
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK directory}"
: "${JAVA_HOME:?Set JAVA_HOME to the build JDK}"
: "${GALO_KEYSTORE:?Set GALO_KEYSTORE to the release PKCS12 file}"
: "${GALO_PASSWORD_FILE:?Set GALO_PASSWORD_FILE to the private password file}"
export PATH="$JAVA_HOME/bin:$PATH"
build_tools="$ANDROID_HOME/build-tools/${GALO_BUILD_TOOLS:-35.0.0}"
work_dir=$(mktemp -d)
trap 'rm -rf -- "$work_dir"' EXIT
"$build_tools/zipalign" -P 16 -f 4 "$1" "$work_dir/aligned.apk"
"$build_tools/apksigner" sign --ks "$GALO_KEYSTORE" --ks-key-alias "${GALO_KEY_ALIAS:-galo-family}" \
  --ks-pass "file:$GALO_PASSWORD_FILE" --out "$work_dir/signed.apk" "$work_dir/aligned.apk"
"$build_tools/apksigner" verify --verbose --print-certs "$work_dir/signed.apk"
install -m 0644 "$work_dir/signed.apk" "$2"
sha256sum "$2"
