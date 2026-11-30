/**
 * 동의 게이트 판정 — 동의 기록이 없거나 필요한 버전보다 낮으면 막는다.
 * 저장(로컬 DB · 서버)은 서비스 몫이다. 화면은 `@ymjin/account/react`의 `ConsentGate`.
 */

export interface ConsentRecord {
  /** 동의한 문서 버전. 버전을 따지지 않는 서비스면 비워 둔다. */
  version?: string | null;
  acceptedAt?: string | null;
}

/**
 * - `loading`: 아직 읽는 중(`undefined`)
 * - `missing`: 기록 없음(`null`)
 * - `outdated`: `requiredVersion`과 다른 버전에 동의함(새 버전 첫 실행)
 * - `granted`: 통과
 */
export type ConsentStatus = "loading" | "missing" | "outdated" | "granted";

export function consentStatus(record: ConsentRecord | boolean | null | undefined, requiredVersion?: string | null): ConsentStatus {
  if (record === undefined) return "loading";
  if (record === null || record === false) return "missing";
  if (record === true) return requiredVersion ? "outdated" : "granted";
  if (requiredVersion && record.version !== requiredVersion) return "outdated";
  return "granted";
}

/** 동의 없이 열어 두는 경로인가 — 정확히 같거나 `prefix/`로 시작(`/auth` → `/auth/action`). `exact: true`면 같을 때만. */
export function isOpenPath(pathname: string, openPaths: readonly string[], options: { exact?: boolean } = {}): boolean {
  return openPaths.some((p) => pathname === p || (!options.exact && p !== "/" && pathname.startsWith(`${p}/`)));
}

/** 게이트가 할 일 — 막아야 하면 `redirect`, 판정 중이면 `hide`, 아니면 `show`. */
export function consentGateAction(status: ConsentStatus, open: boolean): "show" | "hide" | "redirect" {
  if (open || status === "granted") return "show";
  if (status === "loading") return "hide";
  return "redirect";
}
