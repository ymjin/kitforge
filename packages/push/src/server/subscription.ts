/** 구독 입력 검증 · 알림 경로 · 오래된 구독 정리 기준 */

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

/**
 * 브라우저가 보낸 구독 JSON(`PushSubscription.toJSON()` 모양)을 검증한다 — 신뢰 경계 입력.
 * 푸시 서비스 주소는 `https`만 받는다(임의 URL로 서버가 요청을 보내게 두지 않는다 — SSRF).
 */
export function parseSubscription(body: unknown, userAgent: string | null = null): PushSubscriptionInput | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const { endpoint } = b;
  const p256dh = b.keys?.p256dh;
  const auth = b.keys?.auth;
  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string") return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || endpoint.length > 1000 || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint, p256dh, auth, userAgent: userAgent?.slice(0, 300) ?? null };
}

/** 같은 출처 경로만(`/path`). `//evil.com` 같은 프로토콜 상대 주소나 절대 URL이면 `fallback`. */
export function safeNotificationUrl(url: string | undefined | null, fallback = "/"): string {
  return url && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : fallback;
}

/** 이 시각보다 오래 안 쓴 구독은 지워도 된다(`lastSeenAt < cutoff`). 기본 180일. */
export function staleCutoff(now: Date, days = 180): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}
