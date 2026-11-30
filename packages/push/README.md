# @ymjin/push

Web Push와 FCM 발송, 브라우저 구독, Capacitor 앱 토큰 등록을 담았습니다.

- `web-push`와 `firebase-admin`은 **의존성으로 넣지 않았습니다.** 서비스가 가진 인스턴스를 넘깁니다. 구조적 타입이라 버전과 상관없이 쓸 수 있습니다.
- 구독과 토큰 저장도 강제하지 않습니다. 대상 조회, 정리, 기록 함수를 서비스가 주입합니다.

```bash
npm i @ymjin/push
```

| 서브패스 | 실행 위치 | 내용 |
|---|---|---|
| `@ymjin/push` (= `/server`) | 서버 | `sendToTargets`, `webPushSender`, `fcmSender`, `isDeadWebPush`, `isDeadFcm`, `defaultFcmMessage`, `parseSubscription`, `safeNotificationUrl`, `staleCutoff` |
| `@ymjin/push/client` | 브라우저 | `getPushSupport`, `isIOS`, `isIOSStandalone`, `subscribeWebPush`, `unsubscribeWebPush`, `hasActiveSubscription`, `refreshPushSubscription`, `shouldRefreshPush`, `urlBase64ToUint8Array`, `isServerKeyMismatch` |
| `@ymjin/push/capacitor` | Capacitor 앱 | `registerCapacitorFcm`, `unregisterCapacitorFcm` (`@capacitor/core`와 `@capacitor-firebase/messaging`는 선택 peer) |

## 서버: 묶음 발송

```ts
import webpush from "web-push";
import { sendToTargets, webPushSender } from "@ymjin/push";

const send = webPushSender(webpush, {
  vapid: { subject: "https://example.com", publicKey: process.env.VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! },
});

const summary = await sendToTargets(
  { title: "새 알림", body: "확인해 보세요", url: "/inbox" },
  {
    loadTargets: (limit) => db.subscriptions.findMany({ take: limit }),       // [{ id, endpoint, keys }]
    send: (t, payload) => send(t, payload),
    removeIds: (ids) => db.subscriptions.deleteMany({ where: { id: { in: ids } } }),
    markSuccess: (ids) => db.subscriptions.updateMany({ where: { id: { in: ids } }, data: { lastSuccessAt: new Date() } }),
    record: (t, r) => db.pushHistory.create({ data: { subscriptionId: t.id, ok: r.ok, code: r.ok ? null : r.code } }),
  },
  { maxTargets: 500, concurrency: 10 },
);
// { targets, sent, removed, failed, overLimit }
```

- 기기 하나가 실패하거나 `send`가 예외를 던져도 나머지 기기에는 계속 보냅니다.
- 회복 불가(`dead`)인 구독은 `removeIds`로 지웁니다. 나머지 실패는 지우지 않고 `failed` 건수에만 셉니다.
- 정리와 기록이 실패해도 요약은 돌려줍니다. 실패는 `onError`로 알립니다.
- `maxTargets`를 주면 상한보다 1개 더 읽어서 초과 여부(`overLimit`)를 알려 줍니다.

### 만료 판정

- Web Push `isDeadWebPush`: 404와 410, 그리고 JWT가 아닌 400(Apple `BadDeviceToken`, `VapidPkHashMismatch` 등)일 때 지웁니다. 400 본문에 JWT 오류가 있으면 서버 VAPID 서명 문제라 지우지 않습니다. 모든 구독이 같은 오류를 받기 때문에, 지우면 한꺼번에 사라집니다. 규칙을 바꾸려면 `webPushSender(..., { isDead })`를 씁니다.
- FCM `isDeadFcm`: `registration-token-not-registered`, `invalid-registration-token`, `mismatched-credential`, 그리고 APNs 원시 토큰(64자리 hex)일 때 지웁니다.

## 서버: FCM

```ts
import { getMessaging } from "firebase-admin/messaging";
import { fcmSender } from "@ymjin/push";

const sendFcm = fcmSender(() => getMessaging(), {
  // 기본 메시지를 서비스 규칙에 맞게 고칩니다(채널, 소리, 배지, 우선순위 등)
  customize: (m) => ({ ...m, android: { ...m.android, notification: { ...m.android?.notification, channelId: "default" } } }),
});
await sendFcm(token, { title: "알림", body: "내용", url: "/x", badge: 3 });
```

기본 메시지 구성:
- `notification`: `{ title, body }`
- `data`: `{ url, icon, tag, ...data }` (빈 값은 뺍니다)
- APNs: 소리 기본, `badge`를 줬을 때만 배지
- Android: 우선순위 high, 소리 기본, `badge`를 줬을 때만 `notificationCount`. `badge`를 주지 않으면 기기의 기존 배지를 건드리지 않습니다.

## 브라우저

```ts
import { subscribeWebPush, unsubscribeWebPush, refreshPushSubscription, SUBSCRIBE_MESSAGES } from "@ymjin/push/client";

// 「알림 켜기」 버튼의 클릭 핸들러 안에서
const r = await subscribeWebPush({ vapidPublicKey, register: (sub) => saveSubscription(sub), requestPermission: true });
toast(r.ok ? SUBSCRIBE_MESSAGES.ok : r.message);

// 앱 시작 시: 하루 한 번 기존 구독을 서버에 다시 등록합니다(새로 만들거나 권한을 묻지 않음)
refreshPushSubscription({ register: saveSubscription, storageKey: "myapp:push-refreshed-at" });
```

- 권한 요청은 **사용자가 탭한 핸들러 안에서만** 합니다. iOS 홈 화면 웹 앱은 그 밖에서 한 요청을 거절합니다. 그래서 기본값은 권한을 묻지 않는 것입니다.
- iOS에서 홈 화면 앱이 아니면 `ios-not-standalone` 실패를 돌려줍니다.
- 다른 VAPID 키로 만든 예전 구독은 해지하고 새로 구독합니다.

## Capacitor

```ts
import { registerCapacitorFcm, unregisterCapacitorFcm } from "@ymjin/push/capacitor";
await registerCapacitorFcm({ register: ({ token, platform }) => saveToken(token, platform) });
await unregisterCapacitorFcm({ unregister: (token) => deleteToken(token) });
```

- 웹과 PWA에서는 아무것도 하지 않습니다(`not-native`). 네이티브 SDK는 동적으로 가져옵니다.
- 해제할 때는 토큰을 **먼저 읽고 나서** 지웁니다. 지운 직후 `getToken()`을 부르면 새 토큰이 발급되기 때문입니다.
- 알림 수신과 클릭 리스너는 앱이 시작될 때 한 번만 다세요. 이 함수는 「켤 때」에만 불립니다.
