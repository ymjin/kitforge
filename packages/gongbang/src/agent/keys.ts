/**
 * 관리 API 키 — `Authorization: Bearer <키>`, 조회 키와 수정 키로 범위를 나눈다.
 *
 * - 서버에 키가 없거나 `GONGBANG_KEY_MIN`(32자)보다 짧으면 그 키는 없는 것으로 본다(빈 키 · 약한 키 통과 방지).
 * - 교체 중에는 `_NEXT` 키도 받는다(무중단 교체).
 * - 기본은 **엄격**: 수정 키로 조회할 수 없다(키가 새도 피해 범위가 좁다). `writeCanRead: true`면 수정 키가 조회도 한다.
 * - 비교는 고정 길이 상수 시간 — 걸린 시간으로 키 길이나 범위를 알 수 없게. Node `crypto` 없이 동작한다.
 */

export type GongbangScope = "read" | "write";
export type GongbangKeys = { read: (string | undefined)[]; write: (string | undefined)[] };
export type GongbangAuth = "ok" | "forbidden" | "unauthenticated" | "unconfigured";

export const GONGBANG_KEY_MIN = 32;
/** 비교 길이 상한 — 이보다 긴 키는 쓰지 않는다. */
export const GONGBANG_KEY_MAX = 512;

type Env = Record<string, string | undefined>;
const processEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};

/** `<prefix>_READ_KEY` · `<prefix>_READ_KEY_NEXT` · `<prefix>_WRITE_KEY` · `<prefix>_WRITE_KEY_NEXT` (기본 prefix `GONGBANG`). */
export function gongbangKeysFromEnv(env: Env = processEnv(), prefix = "GONGBANG"): GongbangKeys {
  return {
    read: [env[`${prefix}_READ_KEY`], env[`${prefix}_READ_KEY_NEXT`]],
    write: [env[`${prefix}_WRITE_KEY`], env[`${prefix}_WRITE_KEY_NEXT`]],
  };
}

const usable = (k: string | undefined): k is string => typeof k === "string" && k.length >= GONGBANG_KEY_MIN && k.length <= GONGBANG_KEY_MAX;

/** 길이와 무관하게 늘 `GONGBANG_KEY_MAX`번 비교한다. */
function sameKey(provided: string, key: string): boolean {
  let diff = provided.length ^ key.length;
  for (let i = 0; i < GONGBANG_KEY_MAX; i++) {
    diff |= (provided.charCodeAt(i) || 0) ^ (key.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/** `Bearer <키>`에서 키만. 형식이 아니면 `null`. */
export function bearerToken(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header?.trim() ?? "");
  return m ? m[1]! : null;
}

export interface AuthorizeOptions {
  /** 수정 키로 조회도 허용(계층형). 기본 false(엄격). */
  writeCanRead?: boolean;
}

/**
 * - `ok`: 그 범위의 키
 * - `forbidden`: 다른 범위의 맞는 키(조회 키로 수정 등)
 * - `unauthenticated`: 키 없음 · 틀림
 * - `unconfigured`: 서버에 그 범위의 쓸 수 있는 키가 없음(→ 503)
 */
export function gongbangAuthorized(header: string | null | undefined, keys: GongbangKeys, need: GongbangScope, options: AuthorizeOptions = {}): GongbangAuth {
  const readKeys = keys.read.filter(usable);
  const writeKeys = keys.write.filter(usable);
  const accepted = need === "write" ? writeKeys : options.writeCanRead ? [...readKeys, ...writeKeys] : readKeys;
  if (accepted.length === 0) return "unconfigured";
  const token = bearerToken(header);
  if (!token) return "unauthenticated";
  // 두 범위를 모두 비교한다(먼저 맞았다고 멈추지 않는다 — 시간으로 범위를 알 수 없게)
  const readHit = readKeys.map((k) => sameKey(token, k)).some(Boolean);
  const writeHit = writeKeys.map((k) => sameKey(token, k)).some(Boolean);
  if (need === "write") return writeHit ? "ok" : readHit ? "forbidden" : "unauthenticated";
  if (readHit || (options.writeCanRead && writeHit)) return "ok";
  return writeHit ? "forbidden" : "unauthenticated";
}
