/**
 * 탈퇴 유예 — 신청 → 유예 기간(기본 7일) → 철회 또는 영구 삭제. 순수 함수 + 배치 실행기.
 * 저장소는 `requestedAt` 시각 하나만 들고 있으면 된다(`null` = 정상 계정).
 */

export const DEFAULT_WITHDRAWAL_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

type Time = Date | string | number;
const ms = (t: Time) => (t instanceof Date ? t.getTime() : typeof t === "number" ? t : Date.parse(t));

export type WithdrawalState =
  | { status: "active" }
  | { status: "pending" | "due"; requestedAt: Date; scheduledDeletionAt: Date; remainingMs: number };

export function withdrawalState(requestedAt: Time | null | undefined, now: Time = Date.now(), graceMs = DEFAULT_WITHDRAWAL_GRACE_MS): WithdrawalState {
  if (requestedAt == null) return { status: "active" };
  const r = ms(requestedAt);
  if (Number.isNaN(r)) return { status: "active" };
  const scheduled = r + graceMs;
  const remainingMs = Math.max(0, scheduled - ms(now));
  return { status: remainingMs === 0 ? "due" : "pending", requestedAt: new Date(r), scheduledDeletionAt: new Date(scheduled), remainingMs };
}

/**
 * 신청. 이미 신청돼 있으면 **그 시각을 유지**한다(다시 눌러도 예정일이 밀리지 않는다).
 * 반환한 `requestedAt`을 저장하면 된다(`alreadyRequested`면 저장할 필요 없음).
 */
export function requestWithdrawal(existingRequestedAt: Time | null | undefined, now: Time = Date.now(), graceMs = DEFAULT_WITHDRAWAL_GRACE_MS) {
  const keep = existingRequestedAt != null && !Number.isNaN(ms(existingRequestedAt));
  const requestedAt = new Date(keep ? ms(existingRequestedAt!) : ms(now));
  return { requestedAt, scheduledDeletionAt: new Date(requestedAt.getTime() + graceMs), alreadyRequested: keep };
}

/** 철회할 수 있는가. 신청 내역이 없으면 `not_requested`, 이미 삭제 시각이 지났으면 `expired`. */
export function canCancelWithdrawal(requestedAt: Time | null | undefined, now: Time = Date.now(), graceMs = DEFAULT_WITHDRAWAL_GRACE_MS): { ok: true } | { ok: false; reason: "not_requested" | "expired" } {
  const s = withdrawalState(requestedAt, now, graceMs);
  if (s.status === "active") return { ok: false, reason: "not_requested" };
  if (s.status === "due") return { ok: false, reason: "expired" };
  return { ok: true };
}

/** 이 시각 **이전(같음 포함)**에 신청한 계정이 영구 삭제 대상이다(`requestedAt <= cutoff`). */
export const withdrawalDueCutoff = (now: Time = Date.now(), graceMs = DEFAULT_WITHDRAWAL_GRACE_MS) => new Date(ms(now) - graceMs);

/** 탈퇴 예약 계정으로 로그인했을 때 던진다 — 화면이 「철회하시겠습니까?」를 보여 준다. */
export class WithdrawalPendingError extends Error {
  readonly code = "WITHDRAWAL_PENDING";
  constructor(
    readonly scheduledDeletionAt: string,
    message = "탈퇴 신청된 계정입니다. 철회하시겠습니까?",
  ) {
    super(message);
    this.name = "WithdrawalPendingError";
  }
}

/**
 * 배치 — 대상마다 따로 지운다. 하나가 실패해도 나머지는 계속한다.
 * 실패 로그에 사용자 식별자를 남길지는 `onError`가 정한다(기본은 개수만).
 */
export async function processDueWithdrawals<Id>(
  ids: readonly Id[],
  deleteOne: (id: Id) => Promise<void>,
  options: { onError?: (id: Id, err: unknown) => void } = {},
): Promise<{ processed: number; failed: number; failedIds: Id[] }> {
  let processed = 0;
  const failedIds: Id[] = [];
  for (const id of ids) {
    try {
      await deleteOne(id);
      processed++;
    } catch (err) {
      failedIds.push(id);
      options.onError?.(id, err);
    }
  }
  return { processed, failed: failedIds.length, failedIds };
}

/**
 * 확인받은 삭제 대상과 지금 실제로 지울 대상이 같은가.
 * 🔴 다르면 지우지 않는다 — 확인창을 띄운 뒤 상황이 바뀐 대상을 말없이 지우면 안 된다.
 */
export function sameIdSet<T>(a: readonly T[], b: readonly T[]): boolean {
  const x = new Set(a);
  const y = new Set(b);
  return x.size === y.size && [...x].every((v) => y.has(v));
}
