---
"@ymjin/core": minor
---

rate-limit: `firestoreRateStore(db, { stopAtLimit: true })` stops writing once a window has reached its limit — same verdicts, one fewer write per blocked request, and the stored `count` never exceeds `max`. `RateStore.increment` now receives the limit's `max` as an optional fourth argument (existing stores keep working).
