# @ymjin/core

## 0.2.0

### Minor Changes

- cc7143c: rate-limit: `firestoreRateStore(db, { stopAtLimit: true })` stops writing once a window has reached its limit — same verdicts, one fewer write per blocked request, and the stored `count` never exceeds `max`. `RateStore.increment` now receives the limit's `max` as an optional fourth argument (existing stores keep working).

## 0.1.0

### Minor Changes

- 09a0a27: `@ymjin/core` 첫 릴리스입니다. 플랫폼 중립(Node · 브라우저 · edge · Hermes) 유틸을 담았습니다.

  - `date`: KST(UTC+9) 표시를 위한 `formatKst` 패턴과 프리셋, `todayKst`, `kstDayRange`, `addDays`, `shiftMonth`, `daysUntil`, `formatRelative`, `parseKstDateTime`. 오프셋 없는 일시는 `toDate`/`formatKst`에서 UTC로 읽고, 폼 입력값은 `parseKstDateTime`으로 KST로 읽습니다.
  - `number`: 로케일과 무관한 `formatNumber`(기본 소수 3자리, `toLocaleString`과 같음), `won`, `shortWon`, `formatAmountInput`/`parseAmountInput`, `formatBytes`.
  - `rate-limit`: `createRateLimiter` + `RateStore` 어댑터(`memoryStore` · `firestoreRateStore` · `sqlRateStore`), `hashKeys`(SHA-256), 단계별 대기 `backoffVerdict`, `clientIp`(Fetch Request와 Node 헤더 모두 지원).
  - `id`: `newId`(UUID v4, Hermes 대체 경로 포함), `nowIso`.
