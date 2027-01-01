#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
fail() { echo "$*" >&2; exit 1; }

export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [[ ! -x "${JAVA_HOME:-}/bin/java" && -x /usr/libexec/java_home ]]; then
  export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
fi
case "${1:-}" in
  ""|--sign-only) ;;
  *) fail "Usage: bash scripts/android-release.sh [--sign-only]" ;;
esac
sdk=$(awk '/compileSdkVersion =/ {print $3}' android/variables.gradle)
[[ -f "$ANDROID_HOME/platforms/android-$sdk/android.jar" || -f "$ANDROID_HOME/platforms/android-$sdk.0/android.jar" ]] ||
  fail "Install Android SDK Platform $sdk in $ANDROID_HOME or set ANDROID_HOME."
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | grep -E '/[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1)
for tool in apksigner zipalign aapt2; do
  [[ -x "$tools/$tool" ]] || fail "Missing Android Build Tools: $tool"
done

key="${LEXENO_KEYSTORE:-$HOME/.android/lexeno-release.p12}"
alias_name="${LEXENO_KEY_ALIAS:-lexeno}"
[[ -f "$key" && "$key" != */debug.keystore ]] || fail "Set LEXENO_KEYSTORE to your release keystore."
if [[ "${1:-}" != --sign-only ]]; then
  if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)' 2>/dev/null; then
    export PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
  fi
  node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)' || fail "Use Node 24 or newer."
  npm test
  npm run build
  node_modules/.bin/cap sync android
  (cd android && sh gradlew :app:assembleRelease)
fi
out=android/app/build/outputs/apk/release
# Keep the signing input out of the install folder, including during password entry.
stage=android/app/build/lexeno-signing
mkdir -p "$stage"
unsigned="$stage/input.apk"
if [[ -s "$out/app-release-unsigned.apk" ]]; then
  mv "$out/app-release-unsigned.apk" "$unsigned"
elif [[ "${1:-}" != --sign-only || ! -s "$unsigned" ]]; then
  fail "Missing release input. Run npm run android:release."
fi
mkdir -p "$out"
tmp=$(mktemp -d "$stage/.sign.XXXXXX")
cleanup() {
  local status=$?
  rm -rf "$tmp"
  if (( status != 0 )); then
    echo "Release failed. Do not install app-release-unsigned.apk. Retry with npm run android:release -- --sign-only" >&2
  fi
}
trap cleanup EXIT
apk="$tmp/aligned.apk"
"$tools/zipalign" -P 16 4 "$unsigned" "$apk"
# Validate the payload before prompting for the release key.
"$tools/aapt2" dump badging "$apk" >"$tmp/badging"
grep "^package: name='ir.lexora.app'" "$tmp/badging"
grep "android.permission.POST_NOTIFICATIONS" "$tmp/badging"
if grep -q '^application-debuggable' "$tmp/badging"; then fail "Debuggable APK rejected."; fi
"$tools/aapt2" dump resources "$apk" >"$tmp/resources"
grep -F 'drawable/ic_lexeno_notification' "$tmp/resources"
grep -F 'raw/lexeno_silk' "$tmp/resources"
unzip -p "$apk" assets/capacitor.plugins.json | grep -F 'LocalNotificationsPlugin'
# AAPT2 can shorten the packaged filename while retaining the raw resource name.
sound_path=$(awk '
  $1 == "resource" { silk = ($3 == "raw/lexeno_silk") }
  silk && $1 == "()" && $2 == "(file)" { print $3; exit }
' "$tmp/resources")
[[ "$sound_path" =~ ^res/[a-zA-Z0-9_./-]+[.]wav$ ]] || fail "Missing default raw/lexeno_silk WAV in APK resource table."
unzip -p "$apk" "$sound_path" | cmp - android/app/src/main/res/raw/lexeno_silk.wav || fail "Packaged Silk sound differs from source."
echo "Verified Silk sound: $sound_path"
apk="$tmp/Lexeno.apk"
echo "Signing requires your keystore password. Type it in this terminal and press Enter (input is hidden)."
# apksigner prompts directly, so no password is stored in the project or shell arguments.
"$tools/apksigner" sign --ks "$key" --ks-key-alias "$alias_name" --out "$apk" "$tmp/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$apk" >"$tmp/cert"
cat "$tmp/cert"
if grep -qi 'CN=Android Debug' "$tmp/cert"; then fail "Debug certificate rejected."; fi
"$tools/zipalign" -c -P 16 4 "$apk"
code=$(sed -n "s/^package: .*versionCode='\([0-9]*\)'.*/\1/p" "$tmp/badging")
[[ "$code" =~ ^[1-9][0-9]*$ ]] || fail "Invalid Android versionCode."
if (( code > 1 )) || [[ -n "${LEXENO_PREVIOUS_APK:-}" ]]; then
  bash scripts/check-android-update.sh "${LEXENO_PREVIOUS_APK:?Set LEXENO_PREVIOUS_APK to the distributed APK}" "$apk"
fi
mv "$apk" "$out/Lexeno.apk"
shasum -a 256 "$out/Lexeno.apk"
echo "Install the signed APK: $PWD/$out/Lexeno.apk"
if [[ -t 1 && "$OSTYPE" == darwin* ]]; then
  open -R "$out/Lexeno.apk" || true
fi
