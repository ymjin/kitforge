/**
 * 묶음 발송 — 대상 조회 · 발송 · 기록 · 정리를 주입받아 실행한다(DB를 모른다).
 *
 * 규칙
 * - 기기 하나의 실패가 나머지를 막지 않는다(`send`가 던져도 그 기기만 실패).
 * - 회복 불가(`dead`)는 `removeIds`로 지우고, 그 밖의 실패는 남겨 건수로만 알린다.
 * - 정리 · 기록도 await 한다(서버리스에서 사라지지 않게). 정리가 실패해도 발송은 이미 나갔으니 요약을 돌려준다.
 * - `maxTargets`를 주면 상한 + 1개를 읽어 초과 여부를 안다.
 */
import type { PushPayload, SendResult, SendSummary } from "./types.js";

export interface PushDeps<T extends { id: Id }, Id = T["id"]> {
  /** 보낼 대상. `limit`은 `maxTargets + 1`(상한이 없으면 `Infinity`). */
  loadTargets(limit: number): Promise<T[]>;
  send(target: T, payload: PushPayload): Promise<SendResult>;
  removeIds(ids: Id[]): Promise<void>;
  markSuccess?(ids: Id[]): Promise<void>;
  /** 기기별 결과 기록(발송 이력 등). */
  record?(target: T, result: SendResult): Promise<void>;
}

export interface SendOptions {
  maxTargets?: number;
  /** 동시에 보낼 수. 기본 10. */
  concurrency?: number;
  /** 정리 · 기록 실패 로그. 기본 `console.error`. */
  onError?: (stage: "record" | "cleanup", err: unknown) => void;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return out;
}

const errMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function sendToTargets<T extends { id: Id }, Id = T["id"]>(payload: PushPayload, deps: PushDeps<T, Id>, options: SendOptions = {}): Promise<SendSummary> {
  const max = options.maxTargets ?? Infinity;
  const onError = options.onError ?? ((stage, err) => console.error(`[push] ${stage === "record" ? "이력 기록" : "구독 정리"} 실패`, errMessage(err)));
  const loaded = await deps.loadTargets(Number.isFinite(max) ? max + 1 : Infinity);
  const overLimit = loaded.length > max;
  const targets = overLimit ? loaded.slice(0, max) : loaded;

  const results = await mapLimit(targets, options.concurrency ?? 10, async (t): Promise<SendResult> => {
    let r: SendResult;
    try {
      r = await deps.send(t, payload);
    } catch (err) {
      r = { ok: false, dead: false, statusCode: null, code: null, message: errMessage(err).slice(0, 200) };
    }
    if (deps.record) {
      try {
        await deps.record(t, r);
      } catch (err) {
        onError("record", err);
      }
    }
    return r;
  });

  const okIds: Id[] = [];
  const dead: Id[] = [];
  let failed = 0;
  results.forEach((r, i) => {
    const id = targets[i]!.id;
    if (r.ok) okIds.push(id);
    else if (r.dead) dead.push(id);
    else failed++;
  });
  try {
    await Promise.all([dead.length ? deps.removeIds(dead) : undefined, okIds.length && deps.markSuccess ? deps.markSuccess(okIds) : undefined]);
  } catch (err) {
    onError("cleanup", err);
  }
  return { targets: targets.length, sent: okIds.length, removed: dead.length, failed, overLimit };
}
