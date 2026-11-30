# 0004 — kitforge ships logic, not look

- **Status**: accepted
- **Date**: 2026-11-30
- **Supersedes**: ADR-0002; the UI part of ADR-0003

## Context

kitforge's apps each have their own visual concept: brand colors, type,
density and component style. A shared token set and shared styled components
(`@ymjin/tokens`, `@ymjin/ui`, `@ymjin/ui-native`) push every app toward one
look, and an app that wants its own look ends up working around the kit. The
cost (bridging an app's brand onto the shared tokens, keeping two component
libraries in step, verifying NativeWind builds) is high. What apps actually
duplicate, and get wrong in different ways, is logic: KST dates, number
formatting, rate limiting, push delivery, the admin-console contract, consent
and withdrawal rules.

## Decision

kitforge contains only things **without a look**:

- **Pure logic**: `core`, `push`, `gongbang`, `account`, `auth`, `storage`,
  `naver-works`.
- **Unstyled behavior components** stay in, when the app decides all styling:
  `account/react` (`className` / `classNames`), `auth/react` (context + hooks),
  and `maps` (map providers behind one API; the app sizes and styles the
  container).

Not in kitforge: design tokens, styled components, screen patterns (confirm
dialogs, empty states, admin layouts, tables, sheets, banners).

`@ymjin/tokens`, `@ymjin/ui` and `@ymjin/ui-native` are **frozen**. They get no
new features, are marked deprecated on npm and are removed from this repo
(removed 2026-11-30; source stays at their last release tags).
Published versions stay installable, so apps pinned to them keep working. An
app that wants to change those components copies the source into the app and
owns it from then on.

## Consequences

- Each app owns its look completely. Visual consistency across apps is no
  longer a kit goal.
- A new component belongs in kitforge only if it has real behavior and takes
  all of its styling from the app (no default classes, no theme). If it needs a
  look to be useful, it belongs in the app.
- Native work is about logic too (e.g. using `core` in Expo apps), not shared
  RN components.
- ADR-0003's rule still holds for auth and maps: share *data*, keep *flow*
  separate per platform.
