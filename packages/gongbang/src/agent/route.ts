/**
 * 라우트 감싸기 — 키 확인 → 레이트 리밋 → 실행 → 봉투.
 *
 * ```ts
 * export const GET = (req: Request) => gongbangRoute(req, "read", () => summary());
 * ```
 */
import { createRateLimiter, memoryStore, type RateLimit, type RateLimiter } from "@ymjin/core/rate-limit";
import { GONGBANG_KEY_MIN, gongbangAuthorized, gongbangKeysFromEnv, type AuthorizeOptions, type GongbangKeys, type GongbangScope } from "./keys.js";
import { fail, GongbangError, ok, serverError, type GongbangErrorCode } from "./response.js";

export const DEFAULT_LIMITS: Record<GongbangScope, RateLimit> = {
  read: { name: "gongbang-read", max: 60, windowMs: 60_000 },
  write: { name: "gongbang-write", max: 60, windowMs: 3_600_000 },
};

export interface GongbangOptions extends AuthorizeOptions {
  /** 키. 함수면 요청마다 읽는다(env 교체 반영). 기본 `gongbangKeysFromEnv()`. */
  keys?: GongbangKeys | (() => GongbangKeys);
  /**
   * 레이트 리밋. 기본은 메모리 저장소(인스턴스마다 따로 센다) · 조회 1분 60회 · 수정 1시간 60회.
   * 영속 저장소가 있으면 `createRateLimiter({ store: firestoreRateStore(db) })`를 넘긴다. `false`면 끈다.
   */
  limiter?: RateLimiter | false;
  limits?: Partial<Record<GongbangScope, RateLimit>>;
  /** 서비스 자체 오류 클래스를 응답으로 바꾼다. `undefined`를 돌려주면 500. */
  mapError?: (err: unknown) => { code: GongbangErrorCode; message?: string } | undefined;
  /**
   * 오류 코드별 응답 문구. 가드가 만드는 오류(401 · 403 · 429 · 503), 문구 없는 `mapError` 결과, 500에 쓴다.
   * 핸들러가 직접 던진 `GongbangError`의 문구는 그대로 둔다. 공방은 `code`로 판정하므로 문구는 사람용이다.
   */
  messages?: Partial<Record<GongbangErrorCode, string>>;
  /** 예상 못 한 오류 로그 태그. 기본 `"route"`. */
  tag?: string;
}

export interface Gongbang {
  /** 통과하면 `null`, 아니면 오류 응답. 레이트 리밋도 여기서 센다. */
  guard(req: Request, scope: GongbangScope): Promise<Response | null>;
  /** 가드 → `run()` → `ok(data)`. `run`이 던지면 오류 응답. */
  route<T>(req: Request, scope: GongbangScope, run: () => T | Promise<T>): Promise<Response>;
  /** 오류를 응답으로 — `GongbangError` · `mapError` · 그 밖은 500. */
  toResponse(err: unknown): Response;
}

/** 공방 연결 대상. */
const ACTOR = "gongbang";

export function createGongbang(options: GongbangOptions = {}): Gongbang {
  const keysOf = () => (typeof options.keys === "function" ? options.keys() : options.keys ?? gongbangKeysFromEnv());
  const limiter = options.limiter === false ? null : options.limiter ?? createRateLimiter({ store: memoryStore() });
  const limits = { ...DEFAULT_LIMITS, ...options.limits };

  const error = (code: GongbangErrorCode, message?: string, headers?: Record<string, string>) =>
    fail(new GongbangError(code, message ?? options.messages?.[code], headers));

  const toResponse = (err: unknown): Response => {
    if (err instanceof GongbangError) return fail(err);
    const mapped = options.mapError?.(err);
    if (mapped) return error(mapped.code, mapped.message);
    if (!options.messages?.INTERNAL) return serverError(options.tag ?? "route", err);
    serverError(options.tag ?? "route", err); // 로그
    return error("INTERNAL");
  };

  const guard = async (req: Request, scope: GongbangScope): Promise<Response | null> => {
    const auth = gongbangAuthorized(req.headers.get("authorization"), keysOf(), scope, options);
    if (auth === "unconfigured") {
      console.warn(`[gongbang] ${scope} 키가 서버에 없거나 ${GONGBANG_KEY_MIN}자 미만 — 요청 거부`);
      return error("NOT_CONFIGURED");
    }
    if (auth === "forbidden") return error("FORBIDDEN");
    if (auth === "unauthenticated") return error("UNAUTHENTICATED");
    if (limiter) {
      const v = await limiter.check(limits[scope], ACTOR);
      if (!v.allowed) return error("RATE_LIMITED", undefined, { "Retry-After": String(v.retryAfter) });
    }
    return null;
  };

  return {
    guard,
    toResponse,
    async route(req, scope, run) {
      try {
        const denied = await guard(req, scope);
        if (denied) return denied;
        return ok(await run());
      } catch (err) {
        return toResponse(err);
      }
    },
  };
}

let fallback: Gongbang | undefined;
const shared = () => (fallback ??= createGongbang());

/** 기본 설정(env 키 · 메모리 레이트 리밋)으로 가드. 설정을 바꾸려면 `createGongbang()`. */
export const gongbangGuard = (req: Request, scope: GongbangScope) => shared().guard(req, scope);
/** 기본 설정으로 라우트를 감싼다. */
export const gongbangRoute = <T>(req: Request, scope: GongbangScope, run: () => T | Promise<T>) => shared().route(req, scope, run);
