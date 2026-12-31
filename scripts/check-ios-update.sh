#!/usr/bin/env bash
set -euo pipefail
fail(){ echo "$*" >&2; exit 1; }
[[ "$(uname -s)" == Darwin ]] || fail "Run on macOS with Apple code-signing tools."
[[ $# == 2 && -s "$1" && -s "$2" ]] || fail "Usage: bash scripts/check-ios-update.sh PREVIOUS-SIGNED.ipa CANDIDATE-SIGNED.ipa"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unzip -q "$1" -d "$tmp/old"
unzip -q "$2" -d "$tmp/new"
old_apps=("$tmp/old/Payload/"*.app); new_apps=("$tmp/new/Payload/"*.app)
[[ ${#old_apps[@]} == 1 && ${#new_apps[@]} == 1 && -d "${old_apps[0]}" && -d "${new_apps[0]}" ]] || fail "Expected one app in each IPA."
for side in old new; do
 if [[ "$side" == old ]]; then app="${old_apps[0]}"; else app="${new_apps[0]}"; fi
 codesign --verify --deep --strict "$app"
 codesign -d --entitlements :- "$app" >"$tmp/$side.entitlements"
 /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist" >"$tmp/$side.id"
 /usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$app/Info.plist" >"$tmp/$side.version"
 /usr/libexec/PlistBuddy -c 'Print :application-identifier' "$tmp/$side.entitlements" >"$tmp/$side.appid"
 /usr/libexec/PlistBuddy -c 'Print :com.apple.developer.team-identifier' "$tmp/$side.entitlements" >"$tmp/$side.team"
done
[[ "$(cat "$tmp/old.id")" == ir.lexora.app && "$(cat "$tmp/new.id")" == ir.lexora.app ]] || fail "Bundle ID changed."
[[ -s "$tmp/old.appid" && -s "$tmp/old.team" ]] || fail "Missing signed application identity."
cmp -s "$tmp/old.appid" "$tmp/new.appid" && cmp -s "$tmp/old.team" "$tmp/new.team" || fail "Signed app identity or Team ID changed; store must verify in-place update before release."
# Lexeno uses numeric build numbers. Never accept a reused or reduced number.
old=$(cat "$tmp/old.version"); new=$(cat "$tmp/new.version")
[[ "$old" =~ ^[1-9][0-9]*$ && "$new" =~ ^[1-9][0-9]*$ ]] || fail "Use integer CFBundleVersion build numbers."
(( new > old )) || fail "Increase CFBundleVersion above $old."
printf 'Matching signed iOS identity: build %s -> %s. Verify on a physical device.\n' "$old" "$new"
