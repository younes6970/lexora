#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export PATH="$JAVA_HOME/bin:$PATH"
export LEXENO_KEYSTORE="$HOME/.android/lexeno-release.p12"
export LEXENO_KEY_ALIAS=lexeno
key="$LEXENO_KEYSTORE"
if [[ -e "$key" || -L "$key" ]]; then
  echo "Keystore already exists. Leaving it untouched. Run bash scripts/android-release.sh to build." >&2
  exit 1
fi
(
  umask 077
  mkdir -p "$HOME/.android"
  stage=$(mktemp -d "$HOME/.android/.lexeno.XXXXXX")
  trap 'rm -rf "$stage"' EXIT
  echo 'Choose a strong ASCII password and keep it in your password manager.'
  keytool -genkeypair -storetype PKCS12 -keystore "$stage/key.p12" \
    -alias "$LEXENO_KEY_ALIAS" -keyalg RSA -keysize 3072 -sigalg SHA256withRSA \
    -validity 14610 -dname 'CN=Lexeno, O=Lexeno'
  # Use an exclusive link so two simultaneous runs cannot replace a key.
  ln "$stage/key.p12" "$key"
)
echo "Back up this file securely: $key"
open -R "$key" || true
exec bash scripts/android-release.sh
