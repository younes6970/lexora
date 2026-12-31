#!/usr/bin/env bash
set -euo pipefail
fail(){ echo "$*" >&2; exit 1; }
[[ $# == 2 ]] || fail "Usage: bash scripts/check-android-update.sh PREVIOUS.apk CANDIDATE.apk"
[[ -s "$1" && -s "$2" ]] || fail "Both signed APKs are required."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
tools="${LEXENO_ANDROID_BUILD_TOOLS:-}"
if [[ -z "$tools" ]]; then
 tools=$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | grep -E '/[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1)
fi
[[ -x "$tools/apksigner" && -x "$tools/aapt2" ]] || fail "Android Build Tools required."
cert(){
 # Compare all signer certificate digests, not the displayed certificate name.
 local report
 report=$("$tools/apksigner" verify --print-certs "$1") || return 1
 printf '%s\n' "$report" | awk '/^Signer #[0-9]+ certificate SHA-256 digest:/ {print $NF}' | sort
}
metadata(){ "$tools/aapt2" dump badging "$1" | awk '/^package: / {print}'; }
old_cert=$(cert "$1"); new_cert=$(cert "$2")
[[ -n "$old_cert" && "$old_cert" == "$new_cert" ]] || fail "APK signer changed. Do not instruct users to uninstall."
old_meta=$(metadata "$1"); new_meta=$(metadata "$2")
for value in "$old_meta" "$new_meta"; do
 [[ "$value" == "package: name='ir.lexora.app' "* ]] || fail "Application ID must remain ir.lexora.app."
done
old_code=$(sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" <<< "$old_meta")
new_code=$(sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" <<< "$new_meta")
[[ "$old_code" =~ ^[0-9]+$ && "$new_code" =~ ^[0-9]+$ ]] || fail "Missing versionCode."
(( new_code > old_code )) || fail "Increase versionCode above $old_code for a public update."
printf 'Compatible APK identity and signer: versionCode %s -> %s\n' "$old_code" "$new_code"
