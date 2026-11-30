---
"@ymjin/gongbang": minor
---

agent: `createGongbang({ messages })` sets the response wording per error code — for guard errors (401 · 403 · 429 · 503), `mapError` results without a message, and 500. Messages a handler passes to `GongbangError` are kept. Defaults are unchanged.
