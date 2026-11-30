import { describe, expect, it, vi } from "vitest";
import {
  canCancelWithdrawal,
  consentGateAction,
  consentStatus,
  createNoticeDismissals,
  isOpenPath,
  legalDocFromSections,
  legalText,
  parseIdList,
  processDueWithdrawals,
  requestWithdrawal,
  sameIdSet,
  todoCount,
  withdrawalDueCutoff,
  withdrawalState,
  WithdrawalPendingError,
  type KeyValueStore,
  type LegalDoc,
} from "./index.js";

const DOC: LegalDoc = {
  version: "초안 2",
  effectiveDate: { todo: "시행일" },
  sections: [
    { id: "a", title: "제1조", blocks: ["본문", { list: ["하나", "둘"] }, { todo: "연락처" }] },
    { id: "b", title: "제2조", blocks: ["끝"] },
  ],
};

describe("legal", () => {
  it("todoCount counts blocks and the effective date", () => {
    expect(todoCount(DOC)).toBe(2);
    expect(todoCount({ ...DOC, effectiveDate: "2026-12-01" })).toBe(1);
  });
  it("legalText flattens in reading order", () => {
    expect(legalText(DOC)).toBe("제1조\n본문\n- 하나\n- 둘\n[확인 필요] 연락처\n제2조\n끝");
    expect(legalText(DOC, { includeMeta: true }).split("\n").slice(0, 2)).toEqual(["초안 2", "[확인 필요] 시행일"]);
  });
  it("legalDocFromSections keeps text and numbers sections", () => {
    const doc = legalDocFromSections([{ title: "1. 저장", body: ["a", "b"] }, { title: "2. 목적", body: ["c"], id: "purpose" }], { version: "1", effectiveDate: "2026-11-26" });
    expect(doc.sections.map((s) => s.id)).toEqual(["s1", "purpose"]);
    expect(legalText(doc)).toBe("1. 저장\na\nb\n2. 목적\nc");
  });
});

describe("consent", () => {
  it("consentStatus", () => {
    expect(consentStatus(undefined)).toBe("loading");
    expect(consentStatus(null)).toBe("missing");
    expect(consentStatus(false)).toBe("missing");
    expect(consentStatus(true)).toBe("granted");
    expect(consentStatus(true, "2")).toBe("outdated");
    expect(consentStatus({ version: "1" }, "2")).toBe("outdated");
    expect(consentStatus({ version: "2" }, "2")).toBe("granted");
    expect(consentStatus({ acceptedAt: "x" })).toBe("granted");
  });
  it("isOpenPath matches exact paths and sub-paths", () => {
    const open = ["/welcome", "/auth", "/privacy"];
    expect(isOpenPath("/auth/action", open)).toBe(true);
    expect(isOpenPath("/auth/action", open, { exact: true })).toBe(false);
    expect(isOpenPath("/authx", open)).toBe(false);
    expect(isOpenPath("/anything", ["/"])).toBe(false);
    expect(isOpenPath("/", ["/"])).toBe(true);
  });
  it("consentGateAction", () => {
    expect(consentGateAction("missing", true)).toBe("show");
    expect(consentGateAction("granted", false)).toBe("show");
    expect(consentGateAction("loading", false)).toBe("hide");
    expect(consentGateAction("missing", false)).toBe("redirect");
    expect(consentGateAction("outdated", false)).toBe("redirect");
  });
});

describe("withdrawal", () => {
  const DAY = 86_400_000;
  const T0 = Date.UTC(2026, 10, 1);
  it("state moves active → pending → due", () => {
    expect(withdrawalState(null, T0)).toEqual({ status: "active" });
    const p = withdrawalState(T0, T0 + DAY);
    expect(p).toMatchObject({ status: "pending", remainingMs: 6 * DAY });
    expect(p.status !== "active" && p.scheduledDeletionAt.toISOString()).toBe("2026-11-08T00:00:00.000Z");
    expect(withdrawalState(T0, T0 + 7 * DAY).status).toBe("due");
    expect(withdrawalState("nonsense", T0).status).toBe("active");
  });
  it("requestWithdrawal is idempotent", () => {
    expect(requestWithdrawal(null, T0)).toEqual({ requestedAt: new Date(T0), scheduledDeletionAt: new Date(T0 + 7 * DAY), alreadyRequested: false });
    const again = requestWithdrawal(new Date(T0), T0 + 3 * DAY);
    expect(again).toEqual({ requestedAt: new Date(T0), scheduledDeletionAt: new Date(T0 + 7 * DAY), alreadyRequested: true });
    expect(requestWithdrawal(null, T0, DAY).scheduledDeletionAt).toEqual(new Date(T0 + DAY));
  });
  it("canCancelWithdrawal", () => {
    expect(canCancelWithdrawal(null, T0)).toEqual({ ok: false, reason: "not_requested" });
    expect(canCancelWithdrawal(T0, T0 + DAY)).toEqual({ ok: true });
    expect(canCancelWithdrawal(T0, T0 + 8 * DAY)).toEqual({ ok: false, reason: "expired" });
  });
  it("withdrawalDueCutoff", () => {
    expect(withdrawalDueCutoff(T0 + 7 * DAY)).toEqual(new Date(T0));
  });
  it("processDueWithdrawals isolates failures", async () => {
    const onError = vi.fn();
    const r = await processDueWithdrawals(["a", "b", "c"], async (id) => { if (id === "b") throw new Error("fk"); }, { onError });
    expect(r).toEqual({ processed: 2, failed: 1, failedIds: ["b"] });
    expect(onError).toHaveBeenCalledWith("b", expect.any(Error));
  });
  it("WithdrawalPendingError carries code and date", () => {
    const e = new WithdrawalPendingError("2026-11-08T00:00:00.000Z");
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("WITHDRAWAL_PENDING");
    expect(e.scheduledDeletionAt).toBe("2026-11-08T00:00:00.000Z");
  });
  it("sameIdSet", () => {
    expect(sameIdSet(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameIdSet(["a"], ["a", "b"])).toBe(false);
    expect(sameIdSet([], [])).toBe(true);
  });
});

function memoryKv(init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: async (k) => data[k] ?? null, setItem: async (k, v) => void (data[k] = v) };
}

describe("notice dismissals", () => {
  it("parseIdList tolerates junk and never turns null into 0", () => {
    expect(parseIdList('[1,"2",null,"x",3.5,""]')).toEqual([1, 2, 3.5]);
    expect(parseIdList("not json")).toEqual([]);
    expect(parseIdList('{"a":1}')).toEqual([]);
    expect(parseIdList('["a",1]', "string")).toEqual(["a", "1"]);
    expect(parseIdList(null)).toEqual([]);
  });
  it("merges dismissals and reads the legacy key", async () => {
    const kv = memoryKv({ dismissedNoticeId: "7" });
    const d = createNoticeDismissals({ store: kv, legacyKey: "dismissedNoticeId" });
    await d.dismiss([1, 2]);
    await d.dismiss([3]);
    expect([...(await d.get())].sort()).toEqual([1, 2, 3, 7]);
    expect(JSON.parse(kv.data.dismissedNoticeIds!)).toEqual(expect.arrayContaining([1, 2, 3, 7]));
    const set = await d.get();
    expect(d.filter([{ id: 1 }, { id: 4 }, { id: 7 }], set)).toEqual([{ id: 4 }]);
  });
  it("swallows storage failures", async () => {
    const broken: KeyValueStore = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("y"); } };
    const d = createNoticeDismissals({ store: broken });
    await expect(d.dismiss([1])).resolves.toBeUndefined();
    expect((await d.get()).size).toBe(0);
  });
  it("supports string ids and sync stores", async () => {
    const data: Record<string, string> = {};
    const d = createNoticeDismissals({ store: { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) }, idType: "string", key: "seen" });
    await d.dismiss(["n1", 2]);
    expect(d.filter([{ id: "n1" }, { id: "2" }, { id: "n3" }], await d.get())).toEqual([{ id: "n3" }]);
  });
});
