#!/usr/bin/env bash
set -euo pipefail

# Local helper to generate a private Google Play upload keystore (outside Git),
# sign an unsigned AAB, verify its signature, and print SHA-1 / SHA-256 for Firebase.
#
# Usage:
#   ./sign-release.sh /path/to/dukaanai-v1.1.0-release-unsigned.aab

AAB_IN="${1:-app/build/outputs/bundle/release/app-release.aab}"
KEYSTORE_PATH="${DUKAANAI_KEYSTORE_PATH:-$HOME/.dukaanai-signing/dukaanai-upload.jks}"
KEY_ALIAS="${DUKAANAI_KEY_ALIAS:-dukaanai}"
AAB_OUT="${AAB_IN%.aab}-signed.aab"

if [[ ! -f "$AAB_IN" ]]; then
  echo "Error: AAB file not found at '$AAB_IN'" >&2
  exit 1
fi

mkdir -p "$(dirname "$KEYSTORE_PATH")"
chmod 700 "$(dirname "$KEYSTORE_PATH")"

if [[ ! -f "$KEYSTORE_PATH" ]]; then
  echo "Creating a new upload keystore at: $KEYSTORE_PATH"
  echo "IMPORTANT: Back up this file and its password safely. Never commit it to Git."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE_PATH" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000
  chmod 600 "$KEYSTORE_PATH"
else
  echo "Using existing keystore: $KEYSTORE_PATH"
fi

echo
echo "Signing $AAB_IN -> $AAB_OUT"
cp -f "$AAB_IN" "$AAB_OUT"
jarsigner -sigalg SHA256withRSA -digestalg SHA-256 \
  -keystore "$KEYSTORE_PATH" \
  "$AAB_OUT" \
  "$KEY_ALIAS"

echo
echo "Verifying signature..."
jarsigner -verify -verbose -certs "$AAB_OUT" >/dev/null
echo "OK: Signed and verified -> $AAB_OUT"

echo
echo "Add these SHA fingerprints to Firebase Console -> com.dukaanai.app:"
keytool -list -v -keystore "$KEYSTORE_PATH" -alias "$KEY_ALIAS" | grep -E "SHA1:|SHA256:"
echo
echo "Also remember to add the Play App Signing SHA-1/SHA-256 from:"
echo "  Google Play Console -> Your App -> Setup -> App integrity"
