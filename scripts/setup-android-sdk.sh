#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export PATH="$JAVA_HOME/bin:$PATH"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
export ANDROID_HOME="$sdk"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
base=https://dl.google.com/android/repository
curl --retry 3 -fsSL "$base/repository2-3.xml" -o "$work/packages.xml"
manager="$sdk/cmdline-tools/latest/bin/sdkmanager"
python3 - "$work" "$manager" <<'PY'
import sys, re, platform, pathlib, xml.etree.ElementTree as ET
folder = pathlib.Path(sys.argv[1])
root = ET.parse(folder/'packages.xml')
for e in root.iter():
    e.tag = e.tag.split('}')[-1]
packages = {p.get('path'): p for p in root.iter('remotePackage')
            if p.find('channelRef') is None or p.find('channelRef').get('ref') == 'channel-0'}
def choose(name, pattern):
    ids = [k for k in packages if re.fullmatch(pattern,k)]
    if not ids:
        sys.exit('No stable Google SDK package found for '+name)
    value = max(ids,key=lambda s:tuple(map(int,re.findall(r'\d+',s))))
    print(value)
    (folder/name).write_text(value)
choose('platform',r'platforms;android-37(?:\.0)?')
choose('tools',r'build-tools;37\.\d+\.\d+')
if pathlib.Path(sys.argv[2]).is_file():
    sys.exit(0)
machine = platform.machine().lower()
arches = {'arm64':'arm64','aarch64':'arm64','x86_64':'x86_64','amd64':'x86_64'}
candidates, seen = [], []
for archive in packages['cmdline-tools;latest'].iter('archive'):
    url = archive.findtext('complete/url','').strip().removeprefix('https://dl.google.com/android/repository/')
    host = archive.findtext('host-os','').strip().lower()
    arch = archive.findtext('host-arch','').strip().lower()
    checks = [(c.text or '').strip().lower() for c in archive.findall('complete/checksum')]
    seen.append((host,arch,url,[len(c) for c in checks]))
    if host not in ('','macosx','macos','mac','darwin') or not re.fullmatch(r'commandlinetools-mac[-_][A-Za-z0-9_.-]+\.zip',url):
        continue
    target = next((arches[k] for k in arches if k in url.lower()),arches.get(arch))
    if target and target != arches.get(machine):
        continue
    for digest in checks:
        if re.fullmatch(r'[0-9a-f]{40}|[0-9a-f]{64}',digest):
            candidates.append((bool(target),len(digest),url,digest))
if not candidates:
    sys.exit(f'No compatible archive for {machine}. Repository entries (OS, arch, filename, checksum lengths): {seen}')
_,_,url,digest = max(candidates)
print('Selected',url)
(folder/'url').write_text(url)
(folder/'check').write_text(digest)
PY
if [[ ! -x "$manager" ]]; then
  curl --retry 3 -fL "$base/$(cat "$work/url")" -o "$work/tools.zip"
  digest=$(cat "$work/check")
  algorithm=256
  if [[ ${#digest} == 40 ]]; then algorithm=1; fi
  (cd "$work" && printf '%s  tools.zip\n' "$digest" | shasum -a "$algorithm" -c -)
  unzip -q "$work/tools.zip" -d "$work"
  manager="$work/cmdline-tools/bin/sdkmanager"
fi
platform=$(cat "$work/platform")
"$manager" --sdk_root="$sdk" --install "$platform" "$(cat "$work/tools")" "cmdline-tools;latest"
test -s "$sdk/platforms/${platform#platforms;}/android.jar"
echo "SDK ready: $sdk"
