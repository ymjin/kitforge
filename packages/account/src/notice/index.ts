/**
 * 닫은 공지 기억 — 키 · 값 저장소(localStorage · AsyncStorage · 서버 아무거나)에 id 배열로 둔다.
 *
 * - 여러 공지를 한 번에 닫을 수 있게 배열로 저장하고, 닫을 때 **더한다**(덮어쓰지 않는다).
 * - 저장 형식이 깨져 있어도 던지지 않는다 — 공지 하나 더 보이는 것이 화면이 막히는 것보다 낫다.
 * - 예전 단건 키(`legacyKey`)도 함께 읽는다(업데이트 뒤 이미 닫은 공지가 다시 뜨지 않게).
 */

export interface KeyValueStore {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
}

export type NoticeId = number | string;

/** 저장된 문자열 → id 목록. 숫자 모드면 숫자와 숫자 문자열만(`null`이 0이 되지 않게). */
export function parseIdList(raw: string | null | undefined, idType: "number" | "string" = "number"): NoticeId[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: NoticeId[] = [];
  for (const v of parsed) {
    if (idType === "string") {
      if (typeof v === "string" || typeof v === "number") out.push(String(v));
      continue;
    }
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

export interface NoticeDismissalsOptions {
  store: KeyValueStore;
  /** 기본 `dismissedNoticeIds` */
  key?: string;
  /** 예전 단건 키(읽기만) */
  legacyKey?: string;
  idType?: "number" | "string";
}

export function createNoticeDismissals(options: NoticeDismissalsOptions) {
  const key = options.key ?? "dismissedNoticeIds";
  const idType = options.idType ?? "number";
  const norm = (v: NoticeId): NoticeId | null => {
    if (idType === "string") return String(v);
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };

  async function get(): Promise<Set<NoticeId>> {
    const ids = new Set<NoticeId>();
    try {
      for (const id of parseIdList(await options.store.getItem(key), idType)) ids.add(id);
    } catch {
      /* 읽기 실패 — 빈 집합 */
    }
    if (options.legacyKey) {
      try {
        const legacy = await options.store.getItem(options.legacyKey);
        if (legacy !== null && legacy !== "") {
          const id = norm(legacy);
          if (id !== null) ids.add(id);
        }
      } catch {
        /* 무시 */
      }
    }
    return ids;
  }

  return {
    get,
    /** 닫음으로 기록(기존에 더한다). 저장 실패는 삼킨다 — 다음에 다시 뜰 뿐. */
    async dismiss(noticeIds: readonly NoticeId[]): Promise<void> {
      if (noticeIds.length === 0) return;
      try {
        const merged = await get();
        for (const id of noticeIds) {
          const n = norm(id);
          if (n !== null) merged.add(n);
        }
        await options.store.setItem(key, JSON.stringify([...merged]));
      } catch {
        /* 무시 */
      }
    },
    /** 아직 닫지 않은 공지만 */
    filter<T extends { id: NoticeId }>(notices: readonly T[], dismissed: Set<NoticeId>): T[] {
      return notices.filter((n) => {
        const id = norm(n.id);
        return id === null || !dismissed.has(id);
      });
    },
  };
}
