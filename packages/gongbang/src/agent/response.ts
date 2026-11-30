/**
 * 응답 봉투 — 성공 `{ success: true, data, message: "" }` · 오류 `{ success: false, data: null, message, code }`.
 * 모든 응답에 `Cache-Control: private, no-store`(개인정보가 섞일 수 있어 캐시 금지).
 */

export type GongbangErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "UNPROCESSABLE"
  | "RATE_LIMITED"
  | "INTERNAL"
  | "NOT_CONFIGURED";

export const GONGBANG_STATUS: Record<GongbangErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  NOT_CONFIGURED: 503,
};

export const DEFAULT_MESSAGES: Record<GongbangErrorCode, string> = {
  VALIDATION: "요청 값을 확인해 주세요.",
  UNAUTHENTICATED: "키가 없거나 맞지 않습니다.",
  FORBIDDEN: "이 키로는 할 수 없는 요청입니다.",
  NOT_FOUND: "대상을 찾을 수 없습니다.",
  CONFLICT: "다른 요청과 충돌했습니다. 잠시 뒤 다시 시도해 주세요.",
  UNPROCESSABLE: "같은 요청 키로 다른 내용을 보냈습니다.",
  RATE_LIMITED: "요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.",
  INTERNAL: "서버 오류가 발생했습니다.",
  NOT_CONFIGURED: "서버에 관리 API 키가 설정되지 않았습니다.",
};

export const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/** 핸들러가 던지면 그 코드의 응답이 된다. `message`가 없으면 기본 문구. */
export class GongbangError extends Error {
  constructor(
    readonly code: GongbangErrorCode,
    message?: string,
    readonly headers?: Record<string, string>,
  ) {
    super(message ?? DEFAULT_MESSAGES[code]);
    this.name = "GongbangError";
  }
  get status(): number {
    return GONGBANG_STATUS[this.code];
  }
}

export type GongbangBody<T> =
  | { success: true; data: T; message: "" }
  | { success: false; data: null; message: string; code: GongbangErrorCode };

const json = (body: unknown, status: number, extra?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...NO_STORE, ...extra } });

export function ok<T>(data: T): Response {
  return json({ success: true, data, message: "" } satisfies GongbangBody<T>, 200);
}

/**
 * 오류 응답. `fail(400, "limit must be 1~100")`처럼 상태와 문구로, 또는 `fail(new GongbangError("NOT_FOUND"))`.
 * 상태만 주면 코드를 상태에서 고른다.
 */
export function fail(status: number, message?: string, code?: GongbangErrorCode): Response;
export function fail(error: GongbangError): Response;
export function fail(a: number | GongbangError, message?: string, code?: GongbangErrorCode): Response {
  if (a instanceof GongbangError) {
    return json({ success: false, data: null, message: a.message, code: a.code }, a.status, a.headers);
  }
  const c = code ?? codeForStatus(a);
  return json({ success: false, data: null, message: message ?? DEFAULT_MESSAGES[c], code: c }, a);
}

function codeForStatus(status: number): GongbangErrorCode {
  const hit = (Object.entries(GONGBANG_STATUS) as [GongbangErrorCode, number][]).find(([, s]) => s === status);
  return hit ? hit[0] : status >= 500 ? "INTERNAL" : "VALIDATION";
}

/** 예상 못 한 오류 → 500. 내부 메시지는 로그에만(응답에 싣지 않는다). */
export function serverError(tag: string, err: unknown): Response {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[gongbang] ${tag} 실패: ${message}`);
  return fail(new GongbangError("INTERNAL"));
}

/** 정수 쿼리 값 — 없으면 기본값, 숫자가 아니거나 범위 밖이면 `null`(400 대상). */
export function parseIntParam(raw: string | null | undefined, fallback: number, min: number, max: number): number | null {
  if (raw == null || raw === "") return fallback;
  if (!/^-?\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}
