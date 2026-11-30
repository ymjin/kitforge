/**
 * Web Push 발송기 — `web-push` 모듈을 주입받는다(의존성으로 묶지 않는다).
 *
 * ```ts
 * import webpush from "web-push";
 * const send = webPushSender(webpush, { vapid: { subject, publicKey, privateKey } });
 * ```
 */
import type { PushPayload, SendResult, WebPushTarget } from "./types.js";

/** `web-push`에서 쓰는 부분만 */
export interface WebPushLike {
  sendNotification(subscription: WebPushTarget, payload?: string | null, options?: Record<string, unknown>): Promise<unknown>;
}

export interface VapidDetails {
  /** `mailto:` 또는 `https://` 연락처 */
  subject: string;
  publicKey: string;
  privateKey: string;
}

export interface WebPushSenderOptions {
  /** VAPID 키. 없으면(`null`·빈 값) 발송하지 않고 `not_configured` 실패를 돌려준다. */
  vapid: VapidDetails | null | undefined;
  /** 기기가 꺼져 있을 때 보관 시간(초). 기본 하루. */
  ttl?: number;
  /** 기본 `high` — 절전 중인 기기에서도 바로 뜨게. */
  urgency?: "very-low" | "low" | "normal" | "high";
  /** 푸시 서비스 응답 대기(ms). 기본 5초. */
  timeoutMs?: number;
  /** 본문 직렬화. 기본은 `{ title, body, url, icon, tag, data }`(빈 값 제외)의 JSON. */
  serialize?: (payload: PushPayload) => string;
  /** 구독을 지울 실패인가. 기본 `isDeadWebPush`(404 · 410 · JWT가 아닌 400). 404 · 410만 지우려면 `(s) => s === 404 || s === 410`. */
  isDead?: (statusCode: number | null, body: string) => boolean;
}

/** 오류 객체에서 상태 코드 · 응답 본문을 꺼낸다. */
export function readWebPushError(err: unknown): { statusCode: number | null; body: string; message: string } {
  const e = err && typeof err === "object" ? (err as { statusCode?: unknown; body?: unknown }) : {};
  return {
    statusCode: typeof e.statusCode === "number" ? e.statusCode : null,
    body: typeof e.body === "string" ? e.body : "",
    message: err instanceof Error ? err.message : String(err),
  };
}

/**
 * 구독을 지워야 하는 실패인가.
 * - 404 · 410: 구독 만료 · 없음
 * - 400: 구독 자체가 잘못됨(예: Apple `BadDeviceToken` · `VapidPkHashMismatch`) — 재시도해도 회복 불가.
 *   단 본문에 JWT 오류가 있으면 **서버 VAPID 서명 문제**라 모든 구독이 같은 오류를 받는다 → 지우지 않는다(대량 오삭제 방지).
 */
export function isDeadWebPush(statusCode: number | null | undefined, body = ""): boolean {
  if (statusCode === 404 || statusCode === 410) return true;
  if (statusCode === 400) return !/jwt/i.test(body);
  return false;
}

const compact = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

export const defaultWebPushBody = (p: PushPayload): string =>
  JSON.stringify(compact({ title: p.title, body: p.body, url: p.url, icon: p.icon, tag: p.tag, data: p.data }));

export function webPushSender(webpush: WebPushLike, options: WebPushSenderOptions): (target: WebPushTarget, payload: PushPayload) => Promise<SendResult> {
  const serialize = options.serialize ?? defaultWebPushBody;
  return async (target, payload) => {
    const v = options.vapid;
    if (!v?.publicKey || !v.privateKey || !v.subject) {
      return { ok: false, dead: false, statusCode: null, code: "not_configured", message: "VAPID 키 미설정" };
    }
    try {
      await webpush.sendNotification({ endpoint: target.endpoint, keys: target.keys }, serialize(payload), {
        vapidDetails: { subject: v.subject, publicKey: v.publicKey, privateKey: v.privateKey },
        TTL: options.ttl ?? 60 * 60 * 24,
        urgency: options.urgency ?? "high",
        timeout: options.timeoutMs ?? 5_000,
      });
      return { ok: true };
    } catch (err) {
      const { statusCode, body } = readWebPushError(err);
      // ⚠️ 오류 메시지에 endpoint(기기 주소)가 들어갈 수 있어 상태 코드와 응답 본문 앞부분만 남긴다
      const reason = body ? ` — ${body.slice(0, 120)}` : "";
      return {
        ok: false,
        dead: (options.isDead ?? isDeadWebPush)(statusCode, body),
        statusCode,
        code: statusCode ? String(statusCode) : null,
        message: statusCode ? `푸시 서비스 ${statusCode}${reason}` : "푸시 서비스 연결 실패",
      };
    }
  };
}
