# CLAUDE.md — kitforge conventions

A monorepo of independently published `@ymjin/*` libraries (web + React
Native). **Logic, not look** (ADR-0004): nothing here ships colors, fonts,
layout or styled components. This file is the working guide; see
`docs/decisions/` for the "why".

## Layout

```
packages/
  core        platform-neutral utils: KST date, number/won, rate limit, id (no Node/Intl)
  gongbang    admin-console management API contract: agent guard/endpoints, lambda, client, contract test
  push        Web Push + FCM delivery (injected web-push/firebase-admin), browser subscribe, Capacitor FCM
  account     legal doc model/renderer, consent gate, withdrawal grace state machine, notice dismissal
  tokens · ui · ui-native   FROZEN (ADR-0004): no new work, to be removed
  auth        social login (Google/Kakao/Naver/Apple/NaverWorks) + node/next/react/native/vercel adapters
  storage     object storage (GCS/S3/Naver/Supabase/local)
  maps        Google+Naver (web) / Google+Apple (native)
  naver-works Naver Works OAuth token mgmt + Drive API (Node only, token store via adapter)
```

## Commands

```bash
pnpm install
pnpm build       # tsup → ESM + CJS + .d.ts (dependency order)
pnpm typecheck   # all packages (tsc -p per package) — run after build:
                 # internal deps (e.g. gongbang → core) resolve through dist
pnpm test        # vitest unit tests
```

## Conventions

- **Build**: tsup, `external` all peers (react, next, react-native, expo-\*,
  cloud SDKs). Never bundle peers. `sideEffects: false` (except ui's CSS).
- **No look** (ADR-0004). Don't add tokens, themes, default classes, styled
  components or screen patterns. A React/RN piece belongs here only if it has
  real behavior and takes all styling from the app (`className`/`classNames`/
  `style`, render props). If it needs a look to be useful, it stays in the app.
- **Frozen packages**: `tokens`, `ui`, `ui-native` take no features or
  refactors. Only a security fix, if ever needed.
- **Secrets are never in the library** — consumers inject keys from their env.
- **Web vs native**: share *data* (types, provider configs, profile mappers),
  separate *flow*. Avoid "same API, different data".
- **Ambient types** for uninstalled peers (RN, expo-\*) live in package
  `src/*.d.ts`; typecheck via `tsc -p tsconfig.json` so they're picked up.
- **Web-API packages** (auth) set `"types": []` and exclude `tsup.config.ts`
  from typecheck so Node globals don't shadow DOM types (e.g. `FormData`).

## Testing

- Unit tests live next to source as `*.test.ts`, run by vitest (node env;
  `// @vitest-environment jsdom` per file for DOM/component tests).
- Pure logic is unit-tested directly. React/SDK integration is verified with
  mocks.
- **Verify with the real build / `tsc -p tsconfig.json`** — ad-hoc `tsc` with
  hand-passed flags has missed real bugs (e.g. missing `override`, Node-vs-DOM
  `FormData`).
- **Discriminating checks.** A compatibility or type check must also prove it
  can fail: add a `@ts-expect-error` / wrong-input case next to the passing one.
- **Extracting code from an app.** When a package replaces logic an app already
  has, compare the app's current function and the kit (or its shim) on the same
  inputs — edge times, empty/invalid values, random cases — before shipping.
  Run that comparison **outside this repo** (this repo is public): don't copy
  app code, app names, paths or env names into code, tests, changesets, commit
  messages or PR bodies here. Keep app-specific options possible (patterns,
  `customize`, `isDead`-style hooks) so apps can keep their current behavior.

## Release (Changesets)

```bash
pnpm changeset            # author a changeset per change
pnpm changeset version    # bump versions + write CHANGELOG.md
npm login && pnpm changeset publish   # publish (needs npm auth — human step)
```

`workspace:*` internal deps are rewritten to real versions on publish.
