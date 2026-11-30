/**
 * 관리 콘솔(공방) 쪽 클라이언트 — 서비스의 관리 API를 한 모양으로 부른다.
 *
 * - 키는 서버에서만 읽는다(브라우저로 보내지 않는다). 로그에 요청 객체를 찍지 않는다(헤더에 키).
 * - ⚠️ 실패를 0건 · 빈 목록으로 바꾸지 않는다 — `{ ok: false, reason, message }`로 돌려주고 화면이 사유를 말한다.
 */

export type GongbangFailReason =
  | "no_key"
  | "unauthenticated"
  | "forbidden"
  | "bad_request"
  | "not_found"
  | "conflict"
  | "mismatch"
  | "rate_limited"
  | "not_configured"
  | "server"
  | "timeout"
  | "network"
  | "bad_response";

export type GongbangResult<T> = { ok: true; data: T } | { ok: false; reason: GongbangFailReason; message: string };

/** 서비스 이름을 넣은 기본 실패 문구. */
export function defaultFailLabels(service: string): Record<GongbangFailReason, string> {
  return {
    no_key: `공방에 ${service} 키가 없습니다(환경변수 미설정)`,
    unauthenticated: `${service}이(가) 키를 거부했습니다(401 — 키가 틀렸거나 바뀜)`,
    forbidden: "키 범위가 맞지 않습니다(403)",
    bad_request: "요청이 잘못됐습니다(400)",
    not_found: `${service}에서 대상을 찾지 못했습니다(404)`,
    conflict: `같은 작업을 ${service}이(가) 아직 처리 중이거나 충돌했습니다(409) — 잠시 뒤 다시 시도하세요`,
    mismatch: "같은 작업 키로 다른 내용을 보냈습니다(422) — 내용을 바꿨다면 새로 보내세요",
    rate_limited: `${service} 관리 API 요청 한도를 넘었습니다(429) — 잠시 뒤 다시 시도하세요`,
    not_configured: `${service} 서버에 공방 키가 설정되지 않았습니다(503)`,
    server: `${service} 서버 오류`,
    timeout: `${service} 응답이 제시간에 오지 않았습니다`,
    network: `${service}에 연결하지 못했습니다`,
    bad_response: `${service} 응답 모양이 계약과 다릅니다`,
  };
}

/** 콘솔 자신의 API 라우트가 돌려줄 HTTP 코드 — 서비스 쪽 키 문제는 콘솔 입장에서 상위 실패(502). */
export const DEFAULT_FAIL_HTTP: Record<GongbangFailReason, number> = {
  no_key: 503,
  unauthenticated: 502,
  forbidden: 502,
  bad_request: 502,
  not_found: 404,
  conflict: 409,
  mismatch: 422,
  rate_limited: 429,
  not_configured: 502,
  server: 502,
  timeout: 504,
  network: 502,
  bad_response: 502,
};

const STATUS_REASON: Record<number, GongbangFailReason> = {
  400: "bad_request",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  422: "mismatch",
  429: "rate_limited",
  503: "not_configured",
};

export interface GongbangClientOptions {
  /** 화면 문구에 쓰는 서비스 이름 */
  service: string;
  /** 예: `https://svc.example.com/api/gongbang` (끝 `/` 없이) */
  baseUrl: string;
  readKey: () => string | undefined;
  writeKey: () => string | undefined;
  fetch?: typeof fetch;
  /** 기본 5초 */
  readTimeoutMs?: number;
  /** 기본 28초 */
  writeTimeoutMs?: number;
  labels?: Partial<Record<GongbangFailReason, string>>;
  failHttp?: Partial<Record<GongbangFailReason, number>>;
}

export interface CallInit extends Omit<RequestInit, "headers"> {
  timeoutMs?: number;
  /** `Idempotency-Key` 같은 추가 헤더(Authorization은 덮어쓸 수 없다) */
  headers?: Record<string, string>;
  query?: Record<string, string | number | undefined>;
}

export interface GongbangClient {
  /** 조회 키로 부른다. */
  read<T>(path: string, init?: CallInit): Promise<GongbangResult<T>>;
  /** 수정 키로 부른다. 기본 POST. */
  write<T>(path: string, init?: CallInit): Promise<GongbangResult<T>>;
  /** 실패 사유 → 콘솔 API 라우트 HTTP 코드 */
  httpStatus(reason: GongbangFailReason): number;
  labels: Record<GongbangFailReason, string>;
}

export function createGongbangClient(options: GongbangClientOptions): GongbangClient {
  const labels = { ...defaultFailLabels(options.service), ...options.labels };
  const failHttp = { ...DEFAULT_FAIL_HTTP, ...options.failHttp };
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const failWith = (reason: GongbangFailReason, detail?: string): { ok: false; reason: GongbangFailReason; message: string } => ({
    ok: false,
    reason,
    message: detail ? `${labels[reason]} — ${detail}` : labels[reason],
  });

  async function call<T>(path: string, key: string | undefined, defaultTimeout: number, init: CallInit = {}): Promise<GongbangResult<T>> {
    if (!key) return failWith("no_key");
    const { timeoutMs = defaultTimeout, headers = {}, query, ...rest } = init;
    let url = `${options.baseUrl}${path}`;
    if (query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined) qs.set(k, String(v));
      const s = qs.toString();
      if (s) url += `${url.includes("?") ? "&" : "?"}${s}`;
    }
    try {
      const res = await doFetch(url, {
        ...rest,
        headers: { "Content-Type": "application/json", ...headers, Authorization: `Bearer ${key}` },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      type Envelope = { success?: unknown; data?: unknown; message?: unknown };
      let body: Envelope | null = null;
      try {
        body = (await res.json()) as Envelope | null;
      } catch {
        body = null;
      }
      const msg = typeof body?.message === "string" && body.message ? body.message : undefined;
      if (!res.ok) return failWith(STATUS_REASON[res.status] ?? "server", msg ?? `HTTP ${res.status}`);
      if (!body || body.success !== true || body.data == null) return failWith("bad_response", msg);
      return { ok: true, data: body.data as T };
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "TimeoutError" || name === "AbortError") return failWith("timeout");
      // ⚠️ 메시지만 — 요청 객체(헤더에 키)는 찍지 않는다
      console.error(`[gongbang:${options.service}] 호출 실패:`, path, err instanceof Error ? err.message : String(err));
      return failWith("network");
    }
  }

  return {
    labels,
    httpStatus: (reason) => failHttp[reason],
    read: (path, init) => call(path, options.readKey(), options.readTimeoutMs ?? 5_000, { method: "GET", ...init }),
    write: (path, init) => call(path, options.writeKey(), options.writeTimeoutMs ?? 28_000, { method: "POST", ...init }),
  };
}
