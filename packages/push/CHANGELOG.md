# @ymjin/push

## 0.1.0

### Minor Changes

- d1eeaec: `@ymjin/push` 첫 릴리스입니다.

  - **server:** `sendToTargets`가 묶음 발송을 합니다. 대상 조회, 정리, 기록은 서비스가 주입하고, 상한, 동시 발송 수, 기기별 실패 격리를 지원합니다.
    - 발송기: `webPushSender`(web-push 주입, VAPID, TTL, urgency, timeout, `isDead`)와 `fcmSender`(firebase-admin 주입, `customize`)
    - 만료 판정: `isDeadWebPush`(404, 410, JWT가 아닌 400)와 `isDeadFcm`
    - 그 밖에 `parseSubscription`(https만 받음), `safeNotificationUrl`, `staleCutoff`
  - **client:** 지원 여부 판정, 구독(VAPID 키가 다르면 새로 구독), 해제, 하루 한 번 재등록, iOS 홈 화면 앱 판정
  - **capacitor:** FCM 토큰 등록과 해제(토큰을 읽고 나서 지움)
