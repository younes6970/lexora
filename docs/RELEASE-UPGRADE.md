# Lexeno — upgrade safety release gate

This is a release contract, not a task ledger. It applies to Android, iOS and PWA.
Preserve existing data by updating in place, never by uninstalling first.

## 1. Keep identity stable

| Storage boundary | Value |
|---|---|
| Android applicationId | `ir.lexora.app` |
| Android WebView origin | `https://localhost` |
| iOS bundle ID | `ir.lexora.app` |
| iOS WebView origin | `capacitor://localhost` |
| Database / object store | `lexora.local.v1` / `state` |
| Active record / backup / install marker | `active` / `backup` / `launchProfile` |
| Appearance | `lexeno.theme.v1` |

Keep the initial Android release signing certificate and protect its key outside Git. Keep the iOS signed application identifier (including prefix) and team stable; confirm the marketplace can re-sign without requiring a replacement install. Preserve the deployed web origin and scope. Changing the branding does not justify changing these identities.

Increment Android `versionCode` and iOS `CURRENT_PROJECT_VERSION` (CFBundleVersion) prior to every subsequent published build. Update their user-facing versions consistently with package.json. Never reuse a build number for a different published version. Save a copy of the exact last published artifact and its source commit separately from source code.

## 2. Repeatable automated upgrade tests

Build the **actual previously distributed revision** in an isolated checkout with its own lockfile and Node version. Do not modify its source or use user data as test fixtures.

```bash
# From the previous release checkout:
npm ci
npm run build
# From the candidate checkout:
npm ci
npm test
npm run build
LEXORA_PREVIOUS_DIST=/absolute/path/to/previous/dist npm run test:upgrade
LEXORA_PREVIOUS_DIST=/absolute/path/to/previous/dist node tests/pwa-update.mjs
```

Set `LEXORA_BROWSER_PATH` to an installed Playwright-compatible Chromium if needed.
The native regression executes the actual previous and candidate production JS bundles on the same origin with Android/iOS bridge mocks, across FSRS, SM-2 and Leitner. It creates categories and words, records an answer, pauses a revealed session, chooses Dark, a daily limit and both reminder types, then relaunches the candidate. It compares all persisted records, installation marker and next review intervals, checks native notification migration and resumes the review without losing history or asking permission again. It will need updating deliberately if an approved migration changes the on-disk representation or a new notification style replaces Silk v1. The schema v1 and v2 unit fixtures cover legacy history; the web two-build test verifies cache replacement and offline reopen for PWA. Run all browser suites on the candidate as documented in AGENTS.md.

If the fixture setup for a historical build is too different from the current UI, use that version’s authentic exported or isolated test records and a separate migration fixture; do not silently skip the historical release.

## 3. Check signed release artifacts

Android: compare the previous **signed and actually distributed** APK with the candidate before sharing it.

```bash
bash scripts/check-android-update.sh /path/previous.apk /path/candidate.apk
# Integrated with existing release script (required when versionCode > 1):
LEXENO_PREVIOUS_APK=/path/previous.apk npm run android:release
```

The check rejects a different signing certificate, different application ID or non-increasing versionCode. It is not a device install test. Use the same key on every Android marketplace.

iOS, on macOS, if the marketplace provides both **signed** IPA artifacts:

```bash
bash scripts/check-ios-update.sh /path/previous-signed.ipa /path/candidate-signed.ipa
```

The check compares code signature validity, CFBundleIdentifier, application-identifier entitlement, team identifier and incremented numeric CFBundleVersion; it deliberately rejects a changed signed identity for manual marketplace resolution. Unsigned IPA from the exporter cannot prove the identity of the installed app. If signed artifacts are unavailable, require a test installation via that marketplace instead. Do not infer safety from a matching bundle ID alone.

## 4. Physical-device release acceptance (required)

Use test devices and disposable test vocabulary, not a user's only copy of their learning history.

- Install the previous published Android APK and iOS store-signed build by the intended release channel. Add at least 3 categories and 20 words, including IPA, examples, aliases and cloze. Review some words using each algorithm, pause a revealed session; record word/category counts, next review intervals, method, daily limit, theme, alerts and daily reminder time.
- Install the next version **over the existing installation**, e.g. Android `adb install -r candidate.apk` or the store update flow. For iOS use the intended marketplace’s test/update flow, including its re-signing. Do not clear storage, change identity, or delete the previous installation. Test on a supported iOS and Android physical device.
- Launch offline, confirm the prior state and exact saved preferences; continue the paused session and record another review. Reboot/reopen, add and edit a word, move a word without rescheduling; verify preserved and newly written data. Check both daily and smart reminders are still configured, no new permission prompt, and notifications play the intended sound.
- Check settings and progress after a force-close and normal relaunch. Check real notification delivery after an OS restart; permission, Focus/DND and system notification settings must be respected.
- Repeat on the oldest supported OS versions if platform changes affect persistence. Verify upgrade paths from earlier supported schemas before changing the schema.
- For PWA, separately verify a same-origin service-worker update while data and current study session are present.

Block rollout if any count, history, setting, identity or notification preference is lost; fix and repeat. If the store demands uninstall/reinstall, stop and resolve signing with the store. A native mock or a successful archive alone cannot establish real-device compatibility.

## Scope of the guarantee

An in-place application upgrade should preserve the application sandbox. Uninstall, clearing app data, storage corruption, a new origin, a different signing identity, device loss, and marketplace revocation may make the old data inaccessible. Lexeno has local study data and a password-protected personal recovery flow. Recovery requires an intact file stored outside the app and its password. Before rollout, test this on physical Android and iOS devices: export to Files/Downloads while offline, restore on a disposable clean installation, verify exact learning history and theme, reject wrong passwords and raw JSON, and check cancellation and rollback. The backup is not sharing or a general deck export. See [PERSONAL-BACKUP.md](PERSONAL-BACKUP.md). Never promise recovery without a verified backup.
