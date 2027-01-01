#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:-both}
case "$target" in
  android|sibapp|both) ;;
  *) echo 'Usage: npm run release:mobile -- [android|sibapp|both]' >&2; exit 2 ;;
esac
select_release_node() {
  local bin
  for bin in "$(dirname "$(command -v node)")" "${NVM_DIR:-$HOME/.nvm}"/versions/node/v24.*/bin \
    /opt/homebrew/opt/node@24/bin /usr/local/opt/node@24/bin \
    "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"; do
    [[ -x "$bin/node" ]] || continue
    if "$bin/node" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)'; then
      export PATH="$bin:$PATH"
      return 0
    fi
  done
  echo "Node 24+ required. Run: nvm install 24 && nvm use 24" >&2
  return 1
}
select_release_node
echo "Building with Node $(node -v)"
if [[ "$target" != sibapp ]]; then
  if [[ -z "${JAVA_HOME:-}" || ! -x "$JAVA_HOME/bin/java" || ! -x "$JAVA_HOME/bin/javac" ]]; then
    JAVA_HOME=$(/usr/libexec/java_home -F -v 21 2>/dev/null) || {
      echo "JDK 21 not found. Set JAVA_HOME to a valid JDK." >&2
      exit 1
    }
  fi
  export JAVA_HOME
  export PATH="$JAVA_HOME/bin:$PATH"
  echo "Android JDK: $JAVA_HOME"
fi
npm ls --depth=0 >/dev/null || { echo "Run npm ci first." >&2; exit 1; }
npm test
npm run build
node tests/deck-benchmark.mjs

# Serve only this build. Stop our preview even when a test fails.
(
  export LEXORA_TEST_URL=http://127.0.0.1:4175
  chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  if [[ -z "${LEXORA_BROWSER_PATH:-}" && -x "$chrome" ]]; then
    export LEXORA_BROWSER_PATH="$chrome"
  fi
  node_modules/.bin/vite preview --host 127.0.0.1 --port 4175 --strictPort &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
  for i in {1..100}; do
    kill -0 "$pid" || exit 1
    if curl -fsS "$LEXORA_TEST_URL/" 2>/dev/null | cmp -s - dist/index.html; then break; fi
    sleep 0.1
  done
  kill -0 "$pid"
  curl -fsS "$LEXORA_TEST_URL/" | cmp - dist/index.html
  npm run test:browser
  npm run test:stress
  if [[ -n "${LEXORA_PREVIOUS_DIST:-}" ]]; then
    npm run test:upgrade
    node tests/pwa-update.mjs
  else
    echo "No previous dist supplied. Upgrade tests skipped. First release only." >&2
  fi
)

if [[ "$target" != sibapp ]]; then
  export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
  node_modules/.bin/cap sync android
  (cd android && sh gradlew :app:testReleaseUnitTest :app:lintRelease :app:assembleRelease)
  bash scripts/android-release.sh --sign-only
fi

if [[ "$target" != android ]]; then
  node_modules/.bin/cap sync ios
  mkdir -p ios/App/output
  out=$(mktemp -d "$PWD/ios/App/output/SibApp.XXXXXX")
  archive="$out/Lexeno.xcarchive"
  xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$archive" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO archive
  app="$archive/Products/Applications/App.app"
  [[ "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")" == ir.lexora.app ]]
  [[ "$(plutil -extract CFBundleSupportedPlatforms.0 raw "$app/Info.plist")" == iPhoneOS ]]
  plutil -lint "$app/PrivacyInfo.xcprivacy"
  cmp dist/index.html "$app/public/index.html"
  cmp ios/App/App/lexeno_silk.wav "$app/lexeno_silk.wav"
  mkdir "$out/Payload"
  ditto "$app" "$out/Payload/App.app"
  (cd "$out" && ditto -c -k --norsrc --keepParent Payload candidate.zip &&
    unzip -tq candidate.zip && mv candidate.zip Lexeno-SibApp-unsigned.ipa)
  echo "Unsigned device archive for SibApp Export: $archive"
  shasum -a 256 "$out/Lexeno-SibApp-unsigned.ipa"
fi
