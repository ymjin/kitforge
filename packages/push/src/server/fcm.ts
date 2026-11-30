/**
 * FCM 발송기 — firebase-admin `Messaging`을 주입받는다(의존성으로 묶지 않는다).
 *
 * ```ts
 * import { getMessaging } from "firebase-admin/messaging";
 * const send = fcmSender(() => getMessaging());
 * ```
 */
import type { PushPayload, SendResult } from "./types.js";

/** firebase-admin `Messaging`에서 쓰는 부분만 */
export interface MessagingLike {
  send(message: FcmMessage): Promise<string>;
}

/** firebase-admin `TokenMessage`의 부분 집합 */
export interface FcmMessage {
  token: string;
  notification?: { title?: string; body?: string; imageUrl?: string };
  data?: Record<string, string>;
  apns?: { payload?: { aps: Record<string, unknown> } & Record<string, unknown>; headers?: Record<string, string> };
  android?: { priority?: "high" | "normal"; notification?: Record<string, unknown>; ttl?: number; collapseKey?: string };
  webpush?: Record<string, unknown>;
}

export interface FcmSenderOptions {
  /** 기본 메시지를 서비스 규칙에 맞게 고친다(채널 · 소리 · 배지 · 우선순위 등). */
  customize?: (message: FcmMessage, payload: PushPayload) => FcmMessage;
  /** 기본 true — APNs 원시 토큰(64자리 hex)은 FCM이 받지 못하므로 무효로 본다. */
  rejectApnsTokens?: boolean;
}

/** 토큰을 지워야 하는 FCM 오류 코드 */
export const DEAD_FCM_CODES: ReadonlySet<string> = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/mismatched-credential",
]);

/** firebase-admin 오류에서 코드를 꺼낸다(`code` 또는 `errorInfo.code`). */
export function readFcmErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { code?: unknown; errorInfo?: { code?: unknown } };
  if (typeof e.code === "string") return e.code;
  if (typeof e.errorInfo?.code === "string") return e.errorInfo.code;
  return null;
}

export const isApnsToken = (token: string) => /^[0-9a-f]{64}$/i.test(token);

export function isDeadFcm(code: string | null, token?: string, rejectApnsTokens = true): boolean {
  return (code !== null && DEAD_FCM_CODES.has(code)) || (rejectApnsTokens && token !== undefined && isApnsToken(token));
}

/**
 * 기본 메시지: `notification { title, body }` · `data { url, icon, tag, ...data }`(빈 값 제외) ·
 * APNs 소리 기본 + `badge`가 있을 때만 배지 · Android 우선순위 high + 소리 기본 + `badge`가 있을 때만 `notificationCount`.
 */
export function defaultFcmMessage(token: string, p: PushPayload): FcmMessage {
  const data: Record<string, string> = { ...p.data };
  if (p.url) data.url = p.url;
  if (p.icon) data.icon = p.icon;
  if (p.tag) data.tag = p.tag;
  return {
    token,
    notification: { title: p.title, body: p.body },
    ...(Object.keys(data).length ? { data } : {}),
    apns: { payload: { aps: { sound: "default", ...(p.badge !== undefined ? { badge: p.badge } : {}) } } },
    android: { priority: "high", notification: { sound: "default", ...(p.badge !== undefined ? { notificationCount: p.badge } : {}) } },
  };
}

export function fcmSender(messaging: MessagingLike | (() => MessagingLike), options: FcmSenderOptions = {}): (token: string, payload: PushPayload) => Promise<SendResult> {
  const get = typeof messaging === "function" ? messaging : () => messaging;
  const reject = options.rejectApnsTokens ?? true;
  return async (token, payload) => {
    if (reject && isApnsToken(token)) {
      return { ok: false, dead: true, statusCode: null, code: "apns-token", message: "APNs 원시 토큰은 FCM으로 보낼 수 없음" };
    }
    try {
      const base = defaultFcmMessage(token, payload);
      await get().send(options.customize ? options.customize(base, payload) : base);
      return { ok: true };
    } catch (err) {
      const code = readFcmErrorCode(err);
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 200);
      return { ok: false, dead: isDeadFcm(code, token, reject), statusCode: null, code, message };
    }
  };
}
