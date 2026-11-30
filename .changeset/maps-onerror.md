---
"@ymjin/maps": minor
---

Web `<Map>` now takes `onError`, called when the SDK script fails to load or the map can't be created (blocked script, bad key, offline). Before, that failure was an unhandled promise rejection and there was no way to show an error state. Without `onError` the error is logged with `console.error`. README covers loading and error states, provider-only options through `native`, and using SDK extras such as Naver's geocoder after `provider.load()`.
