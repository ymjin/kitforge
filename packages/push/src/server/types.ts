/** 알림 한 건의 내용 — Web Push와 FCM이 같이 쓴다. */
export interface PushPayload {
  title: string;
  body: string;
  /** 알림을 누르면 열 경로. 같은 출처 경로만 쓰려면 `safeNotificationUrl()`로 거른다. */
  url?: string;
  icon?: string;
  tag?: string;
  /** 앱이 읽는 추가 값(FCM `data` · Web Push 본문 `data`). 값은 문자열. */
  data?: Record<string, string>;
  /** 앱 아이콘 배지 수(FCM). 생략하면 배지를 건드리지 않는다. */
  badge?: number;
}

/** 브라우저 Web Push 구독 */
export interface WebPushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * 기기 하나에 보낸 결과. 실패는 던지지 않고 돌려준다 — 호출자가 기기별로 판정한다.
 * `dead`: 구독 · 토큰이 회복 불가(지워야 함).
 */
export type SendResult =
  | { ok: true }
  | { ok: false; dead: boolean; statusCode: number | null; code: string | null; message: string };

/** 묶음 발송 요약 */
export interface SendSummary {
  /** 실제로 보낸 대상 수(상한 적용 뒤) */
  targets: number;
  sent: number;
  /** 회복 불가로 지운 수 */
  removed: number;
  /** 그 밖의 실패(남겨 둠) */
  failed: number;
  /** 대상이 `maxTargets`를 넘어 일부만 보냈는가 */
  overLimit: boolean;
}
