# CLAUDE.md

Start with the [official Android/Firebase README](README.md) and the [Android build guide](android/README.md). The default Gradle build targets Firebase Spark.

## Official product design

Both Firebase clients use the matchday design: black, white and one gold, the bundled Nunito and Barlow Condensed fonts, and drawn icons instead of interface emoji. Task and reward emoji are family content and stay. Edit `frontend/src/official/ui/` (mounted by `frontend/src/official/App.tsx`) so the Android WebView and the website receive the same change. Do not restyle the shared components in `frontend/src/components/` or `frontend/src/original/` for the official app: the original-design demo uses them, and CI pixel-compares the demo. Keep the bottom navigation for Hoje, Prêmios and Notícias. [Official design reference and verification](docs/android/official-design.md) · [Design spec: tokens, measurements and states](docs/android/redesign-instructions.md)

Pronto is the design source. `pronto/DESIGN.md` declares the official palette, radii and type scale, and `pronto/ir.html` and `pronto/acceptance.md` describe the screens. Change a colour in `DESIGN.md` and run `pronto/generate.py`: Tailwind reads `pronto/generated-spark/design.json`. When a screen or state changes, update the brief, IR, acceptance criteria and `program.cue` together; `generate.py --check` compares them. [Pronto program](pronto/README.md)

## Architecture

Firebase Spark has no server code: `firebase/firestore.rules` is the only authority for access, star balances, approvals, rewards and invitations. Every balance change must commit with exactly one new ledger entry.

- `spark-web/` — website (vanilla JS + Firebase JS SDK, Vite). `src/main.js` runs the session and commands, `src/family.js` the Firestore listeners, `src/parent*.js` the parent panel. It mounts `frontend/src/official/mount.tsx`.
- `frontend/` — React 19 + TypeScript + Tailwind. `src/official/` is the official UI (`npm run build:official` for the Android WebView). `build:original` is the original-design demo, which reuses `src/components`, `src/pages` and `src/lib` with in-memory data from `src/original/data.ts`.
- `android/spark/` — Kotlin host for the official UI: native Firebase Auth and Firestore, encrypted offline queue (`SparkOfflineStore.kt`), parent PIN, photo proof. `android/original/` packages the demo.
- `firebase/` — rules, rule tests, the shared transaction library `task-commands.mjs`, and operator scripts (Admin SDK) for enrollment, publishing, news and backups (`ops/`).
- `scripts/` — `galo-matches.mjs` (club news and fixtures readers used by the Firebase publishers), the read-only legacy history preview, the Android release signer and the Hosting build.

The family calendar is São Paulo time. The rules use a fixed UTC−3 offset.

## Tests

```bash
npm --prefix firebase run test:emulator          # rules and operator scripts (needs Java 21)
npm --prefix spark-web test                      # web unit tests
firebase/node_modules/.bin/firebase emulators:exec --config firebase.json --project demo-galo-spark \
  --only auth,firestore 'npm --prefix spark-web run test:browser'   # web end-to-end
cd frontend && npx vitest --run                  # React unit tests
cd frontend && npm run build:original && npx playwright test --config playwright.original.config.ts  # demo pixel comparison (see ci.yml)
cd android && ./gradlew assembleDebug lintDebug testDebugUnitTest
python3 pronto/generate.py --check && python3 pronto/test_program.py
python3 scripts/test-preview-spark-history.py && node --test scripts/galo-matches.test.mjs
```

## Retired

The self-hosted Express/SQLite server, its PWA and the paired Android app were removed. Their last release is the `android-1.0.0-rc.1` tag. `scripts/preview-spark-history.py` still reads a SQLite backup of that server for migration.
