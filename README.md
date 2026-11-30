# kitforge

A personal, reusable toolkit: a monorepo of independently published
`@ymjin/*` packages. A project installs only the parts it needs, and every
package shares **one source of truth** for design (the tokens). Every package
works on the web. Most also run in React Native (Expo) apps.

## Packages

| Package | npm | What it is | Web | React Native |
|---------|-----|-----------|:---:|:---:|
| [`@ymjin/core`](packages/core) | [![npm](https://img.shields.io/npm/v/@ymjin/core)](https://www.npmjs.com/package/@ymjin/core) | KST date, number/won formatting, rate limiting (pluggable store), ids | ✅ | ✅ |
| [`@ymjin/account`](packages/account) | [![npm](https://img.shields.io/npm/v/@ymjin/account)](https://www.npmjs.com/package/@ymjin/account) | Legal documents, consent gate, withdrawal grace period, notice dismissal | ✅ | ✅ (logic) |
| [`@ymjin/push`](packages/push) | [![npm](https://img.shields.io/npm/v/@ymjin/push)](https://www.npmjs.com/package/@ymjin/push) | Web Push + FCM delivery with injected storage, browser subscription, Capacitor FCM | ✅ | ✅ `/capacitor` |
| [`@ymjin/gongbang`](packages/gongbang) | [![npm](https://img.shields.io/npm/v/@ymjin/gongbang)](https://www.npmjs.com/package/@ymjin/gongbang) | Admin-console management API: key-scoped guard, standard endpoints, Lambda adapter, console client, contract test | ✅ | — |
| [`@ymjin/auth`](packages/auth) | [![npm](https://img.shields.io/npm/v/@ymjin/auth)](https://www.npmjs.com/package/@ymjin/auth) | Social login (Google · Kakao · Naver · Apple · Naver Works) + node/next/react/native/vercel adapters | ✅ | ✅ `/native` |
| [`@ymjin/tokens`](packages/tokens) | [![npm](https://img.shields.io/npm/v/@ymjin/tokens)](https://www.npmjs.com/package/@ymjin/tokens) | Design tokens → TS, CSS vars, Tailwind preset | ✅ | ✅ (JS values + preset) |
| [`@ymjin/ui`](packages/ui) | [![npm](https://img.shields.io/npm/v/@ymjin/ui)](https://www.npmjs.com/package/@ymjin/ui) | 31 accessible React components (React Aria + tokens) | ✅ | — |
| [`@ymjin/ui-native`](packages/ui-native) | [![npm](https://img.shields.io/npm/v/@ymjin/ui-native)](https://www.npmjs.com/package/@ymjin/ui-native) | 13 React Native components (NativeWind + tokens) | — | ✅ |
| [`@ymjin/storage`](packages/storage) | [![npm](https://img.shields.io/npm/v/@ymjin/storage)](https://www.npmjs.com/package/@ymjin/storage) | Object storage over GCS · S3 · Naver · Supabase · local | ✅ | ✅ |
| [`@ymjin/maps`](packages/maps) | [![npm](https://img.shields.io/npm/v/@ymjin/maps)](https://www.npmjs.com/package/@ymjin/maps) | One map API over Google + Naver (web) / Google + Apple (native) | ✅ | ✅ `/native` |
| [`@ymjin/naver-works`](packages/naver-works) | [![npm](https://img.shields.io/npm/v/@ymjin/naver-works)](https://www.npmjs.com/package/@ymjin/naver-works) | Naver Works (LINE WORKS) OAuth token management + Drive API | ✅ (Node) | — |

Each package's README (also shown on its npm page) has full setup and usage.
Release history is in each package's `CHANGELOG.md`.

## Which package do I need?

Before you write it yourself, check this table.

| You need… | Use | Import from |
|---|---|---|
| Dates shown in Korea time that read the same on server, browser and app | core | `@ymjin/core/date` — `formatKst(v, "yyyy.MM.dd HH:mm")`, `todayKst`, `kstDayRange` |
| A form value (`datetime-local`) read as Korea time | core | `@ymjin/core/date` — `parseKstDateTime` |
| `1,234원`, `12.3만`, amount inputs with commas, file sizes | core | `@ymjin/core/number` |
| Rate limiting for login, search or APIs (memory / Firestore / Postgres) | core | `@ymjin/core/rate-limit` |
| Increasing waits after failed logins, without locking the account | core | `@ymjin/core/rate-limit` — `backoffVerdict` |
| UUIDs that also work in Hermes | core | `@ymjin/core/id` |
| Terms / privacy pages with "to be decided" placeholders | account | `@ymjin/account/legal`, `@ymjin/account/react` |
| Send users to a consent screen until they agree (or when the version changes) | account | `@ymjin/account/consent`, `@ymjin/account/react` |
| Account deletion with a grace period, cancel, and a daily batch | account | `@ymjin/account/withdrawal` |
| Remember which notices a user closed | account | `@ymjin/account/notice` |
| Web Push or FCM delivery with dead-subscription cleanup | push | `@ymjin/push` |
| Browser "turn on notifications" (iOS home-screen aware) | push | `@ymjin/push/client` |
| FCM token in a Capacitor app | push | `@ymjin/push/capacitor` |
| Expose a management API to the admin console | gongbang | `@ymjin/gongbang/agent` (`/lambda` on API Gateway) |
| Call services' management APIs from the admin console | gongbang | `@ymjin/gongbang/client` |
| Social login | auth | see [auth README](packages/auth) |
| Shared colors, spacing and type | tokens | `@ymjin/tokens` (+ `/css`, `/tailwind`) |
| Accessible web components | ui | `@ymjin/ui` |
| React Native components | ui-native | `@ymjin/ui-native` (+ `/slider`, `/date-picker`) |
| File upload / download across cloud storages | storage | `@ymjin/storage` |
| One map component for several providers | maps | `@ymjin/maps` |

### Design rules you can rely on

- **No secrets in the library.** Keys come from your env and are passed in.
- **No storage lock-in.** Packages that persist anything take an adapter or plain functions (`RateStore`, `PushDeps`, `KeyValueStore`, `TokenAdapter`). For Firestore and Postgres, ready-made adapters are included where it helps.
- **SDKs are passed in, not bundled.** `web-push`, `firebase-admin`, cloud SDKs and RN libraries are peers or structural types. Use the version you already have.
- **Platform-neutral where possible.** `core`, `account` (logic), `push` (server) and `gongbang` use no Node-only or locale-dependent APIs.

## Install only what you need

```bash
npm i @ymjin/core                                  # KST date · number · rate limit · id
npm i @ymjin/account                               # legal · consent · withdrawal · notice
npm i @ymjin/push                                  # Web Push · FCM
npm i @ymjin/gongbang                              # admin-console management API
npm i @ymjin/auth                                  # social login
npm i @ymjin/tokens                                # design tokens
npm i @ymjin/tokens @ymjin/ui                      # web components
npm i @ymjin/tokens @ymjin/ui-native nativewind    # React Native components
npm i @ymjin/storage                               # object storage
npm i @ymjin/maps                                  # maps
npm i @ymjin/naver-works                           # Naver Works token + Drive (Node)
```

Tokens are the shared foundation: the same values feed CSS variables (web) and
the NativeWind preset (native), so `bg-primary-500` is identical everywhere.

## Adopting in an existing app

If your app already has its own version of something here, replace it with
**the smallest possible change**:

1. **Keep your module, change its body (shim).** Leave the file path and its
   exported names as they are, and make the body call the kit. Call sites don't
   change.

   ```ts
   // lib/format.ts — same exports as before
   import { formatKst } from "@ymjin/core/date";
   export const formatDate = (v: string | Date) => formatKst(v, "yyyy. M. d.");   // keeps your current output
   export const formatTime = (v: string | Date) => formatKst(v, "a h:mm");
   ```

2. **Compare outputs before you switch.** Run your old function and the shim on
   the same inputs (edge times like 15:00 UTC, empty and invalid values) and
   diff the results. Most kit functions take options or patterns that reproduce
   your current behavior. Where you choose the kit's default instead, note the
   change.
3. **Keep app-specific rules in the app.** Domain helpers, wording and storage
   stay where they are. The kit only takes over the generic part.
4. **Read the CHANGELOG before upgrading.** Breaking changes are called out
   there (for example, `ui-native` 0.2.0 moved `Slider` and `DatePicker` to
   subpaths).

## Develop

```bash
pnpm install
pnpm build        # every package, in dependency order (tsup → ESM + CJS + .d.ts)
pnpm typecheck    # run after build — internal deps resolve through dist
pnpm test         # vitest
```

> pnpm 11 may print `ERR_PNPM_IGNORED_BUILDS` for transitive native tooling
> (sharp / msgpackr). These are acknowledged in `pnpm-workspace.yaml` and don't
> affect the build.

## Release management

Versioning and changelogs are handled by [Changesets](https://github.com/changesets/changesets):

1. **For each change**, add a markdown file in `.changeset/` that declares which
   packages bump and how (`major`/`minor`/`patch`), with a summary.
2. **Merging to `main`** makes the release workflow open (or update) a
   "Version Packages" PR. That PR bumps versions and writes each `CHANGELOG.md`.
3. **Merging that PR** publishes the changed packages to npm and pushes git tags.

```bash
pnpm changeset            # author a changeset for your change
```

## Tooling

- **pnpm workspaces**: package linking (`workspace:*` is rewritten on publish) and `pnpm -r` task runs
- **tsup**: bundling (ESM + CJS + declaration files)
- **Vitest**: unit tests
- **Changesets** + GitHub Actions: semver versioning and publishing to public npm
- **License**: MIT
