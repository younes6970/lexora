# Lexeno — offline vocabulary app with optional Web Push

**Learn it. Remember it.**

React + TypeScript + Vite, FSRS-7 (`ts-fsrs@6.0.1`), SM-2 and Leitner, transactional IndexedDB, versioned backup compatibility, PWA and Capacitor Android/iOS. The Persian RTL V3 design has two tabs, quick add/edit sheet, and one focused review screen. The optional push service stores subscription details and up to 48 upcoming review times per device. All study data and scheduling run on the device. Initial data is empty; optionally add three sample words to try it.

## Web development and build

Node.js >=24 and npm. Exact package versions are pinned in package-lock.json.

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4175
```

Open the development/preview URL. Deployment needs only static files (the content of `dist/`); the optional Dockerfile.web builds and serves static assets. No environment configuration or reverse proxy is required.

The web build generates a versioned service worker that caches the built app shell, local fonts, icons, and static assets. Offline reopen is available after a successful online visit and activation. Native Capacitor bundles the app locally and does not register a service worker. Clearing browser/app data may erase your learning history.

## Appearance

Ink & Apricot: all UI colors are semantic tokens in `src/theme.css`. Light is the default; Settings previews Light/Dark and saves the device-local choice on Save, without changing the study record for an appearance-only edit. The bootstrap applies the saved value before app rendering, and Vite loads the theme tokens through the main CSS import rather than a standalone public stylesheet. PWA browser chrome and supported native system bars follow it; fixed launcher/splash artwork uses the light brand palette. Native bridge availability and startup appearance must be verified on actual devices.

## Backup and migration

The product was renamed from Lexora to Lexeno. To keep installed users’ data and updates intact, the existing application/bundle ID, WebView origin, IndexedDB database, backup format, native bridge name and service-worker cache namespace are compatibility identifiers, not public branding. Do not rename them without a tested migration. The existing Aa icon and splash mark are name-independent; the new wordmark and slogan use the established visual system.

The existing IndexedDB database, revision checks and previous-backup slot are unchanged. Local library schema 3 and portable backup version 3 use the same library payload. The ordered `library.categories` array defines priority. Each category has a stable ID and a name. `library.membership` maps every word ID to exactly one category ID, separate from card seeds and the review journal. The reserved `uncategorized` category («بدون دسته‌بندی») cannot be removed. Confirmed category deletion moves its words there.

The v1 reader requires the original pinned FSRS version. The v2 reader retains `library.engine.schedulerId` (`fsrs:7`, `sm2:1` or `leitner:1`). Both readers assign all existing words to `uncategorized` in memory and preserve the original journal and session. The next save or export writes v3. Keep the original file for older apps, which cannot read v3 exports. Missing or unknown v3 memberships are rejected before replacement.

Settings → «روش مرور» changes the global method after confirmation. The current session ends and the selected scheduler replays the original events at their recorded times. FSRS-7 and SM-2 always offer four live grades; Leitner always offers Again and Good. The active engine exposes its supported grades, with no user-facing grade-count setting. The legacy advancedGrades field is retained only for v3 backup compatibility.

Settings → «پشتیبان شخصی» builds a password-encrypted .lexeno file, or validates and restores the entire personal library. The user chooses a location outside the app using the native document picker or web download. Recovery requires the password and explicit replacement confirmation. It retains a previous local recovery record; device-specific alert preferences and installation identity remain local. General JSON import/export, category sharing, and all paid entitlements remain unavailable and separate from recovery. See [personal recovery contract](docs/PERSONAL-BACKUP.md).

## Native setup

Both platform source projects have been scaffolded and synced with Capacitor 9.2.1, App, Local Notifications, Filesystem and Share plugins. Branded launcher icons and splash assets are included. The Linux environment here did not have Android SDK/JDK configuration or Xcode. Native compilation, signing, marketplace submission and real-device file sharing/notification delivery remain **unverified**.

- Android template: min SDK 26, compile/target SDK 37, Gradle wrapper 9.8.2. Install compatible Android Studio/JDK/Android SDK. Current app ID is `ir.lexora.app`; confirm final package ID before public release. For a signed APK run `npm run android:release` on macOS with Node 24, JDK 21, SDK Platform 37 and Android Build Tools 35 or newer. Set `ANDROID_HOME` if the SDK is outside `~/Library/Android/sdk`. The command runs tests, builds, syncs Capacitor, assembles and signs the APK, then checks the signature, package, notification resources and permission. The verified output is `android/app/build/outputs/apk/release/Lexeno.apk`. The script moves Gradle’s unsigned APK to `android/app/build/lexeno-signing/input.apk` before signing. Only install `Lexeno.apk` after verification succeeds. To retry signing an existing build without rebuilding, run `npm run android:release -- --sign-only`. The default keystore is `~/.android/lexeno-release.p12` with alias `lexeno`. Override with `LEXENO_KEYSTORE` and `LEXENO_KEY_ALIAS`. Enter passwords at the signing prompt. Keep a secure backup of the key and reuse it for updates. Increase versionCode for each subsequent release. No backend URL, network permission flow or external site loading required. Android app backup is disabled, cleartext traffic disabled and exact-alarm permission removed. OS/device-transfer behavior can vary.
- iOS template: iOS 16.0 minimum, Swift Package Manager. On macOS with a compatible Xcode, configure development team and signing. Filesystem plugin's required-reason FileTimestamp privacy manifest (`C617.1`) is included as a target resource; verify final generated manifest and App Store declarations before any release.
- Build with `npm run build`, sync `npx cap sync android` / `npx cap sync ios`, open IDE via `npx cap open android` / `npx cap open ios`. The convenience scripts `npm run android` and `npm run ios` combine those steps. If regenerating platform directories, `npx cap add android` / `npx cap add ios --packagemanager SPM` create source scaffolds.
- Daily reminders use explicit user opt-in and inexact native local notifications, with no background server. Closed PWA alerts require compose.push.yaml and HTTPS (see QUICKSTART.fa.md). Actual delivery depends on operating system permissions and battery policies.
- Test on devices: word edit keyboard, review/undo/resume, exact due schedule, offline persistence, notification permission and actual reminder delivery, local speech, insets and signing. No APK/AAB or IPA produced here.

## Main files

- `src/lexora-learning-engine.ts`: shared review engine, independent card modes, scheduling, immutable event replay/undo.
- `src/domain.ts`: words/sessions, real schedule calls, confirmation-gated reset for changed tested meanings, validated local restoration.
- `src/storage.ts`: transactional IndexedDB with local revision conflict protection and previous backup retention.
- `src/backup-format.ts`: versioned portable JSON serializer/parser and device-specific reminder preservation.
- `src/backup.ts`: explicit Blob download in web, Filesystem/Share in native and file picker import.
- `src/App.tsx`: V3 UX; four grades for FSRS-7/SM-2 and two for Leitner; exact due time labels from engine preview.
- `src/reminders.ts`: opt-in native local daily reminders; no automatic permission prompts and no web scheduling claim.

The engine persists seeds/full events/config, and reconstructs the selected scheduler’s card state on each change. Each recognition, production, listening and curated cloze card has its own schedule. Cards rather than words are the daily new quota unit. Recognition comes first; other modes unlock after successful recognition and spacing. Again follows the selected scheduler’s delay. Android uses native TextToSpeech. Browser speech prefers local English and can use online voices. Cloze answers are curated, not generated. Current UI self-assesses recall; it does not claim independently verified proficiency.

## Tests

`npm test` covers the three schedulers, switching methods, new/due/sibling policy, session reveal/grade/undo/resume, metadata edits, deletion, JSON backup validation, local record migration and transactional IndexedDB.

Browser smoke test (requires an installed compatible Chromium/Playwright browser):

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4175
# second terminal:
npm run test:browser
# optionally set LEXORA_BROWSER_PATH to a compatible system Chromium executable
```

Covers mobile RTL review, all active response grades, pause+reload exact prompt, undo, word editing/search/category moves, IPA input, offline shell reopen, settings, IndexedDB persistence, and backup compatibility via isolated fixtures. Native bridge scenarios use mocks; native runtime remains unverified.

With the same production preview running, use `npm run test:stress` for synthetic decks up to 5,000 words, CPU-throttled review timings, and a 100-card offline session interrupted by a page close/reopen. For the two-build service worker update check, build the previous release separately and set `LEXORA_PREVIOUS_DIST` to its absolute `dist` path before running `node tests/pwa-update.mjs`. These browser checks do not replace testing installed native builds on physical devices.

## Scope

Mobile-only V3 UI, progressively disclosed details, listening/cloze, method-specific response options, settings and encrypted private recovery. No deployment, paid external API, analytics tracking, store submission or signed build is included.
