import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defaultFcmMessage,
  fcmSender,
  isDeadWebPush,
  parseSubscription,
  readFcmErrorCode,
  safeNotificationUrl,
  sendToTargets,
  staleCutoff,
  webPushSender,
  type PushDeps,
  type SendResult,
  type WebPushLike,
} from "./index.js";

afterEach(() => vi.restoreAllMocks());

const VAPID = { subject: "https://svc.test", publicKey: "pub", privateKey: "priv" };
const T = { endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" } };
const P = { title: "제목", body: "내용", url: "/notes/1", tag: "t1" };
const err = (statusCode: number, body = "") => Object.assign(new Error(`status ${statusCode} https://push.example/abc`), { statusCode, body });

describe("isDeadWebPush", () => {
  it("removes 404/410 and non-JWT 400", () => {
    expect(isDeadWebPush(404)).toBe(true);
    expect(isDeadWebPush(410)).toBe(true);
    expect(isDeadWebPush(400, '{"reason":"BadDeviceToken"}')).toBe(true);
    expect(isDeadWebPush(400, "invalid JWT provided")).toBe(false);
    expect(isDeadWebPush(429)).toBe(false);
    expect(isDeadWebPush(500)).toBe(false);
    expect(isDeadWebPush(null)).toBe(false);
  });
});

describe("webPushSender", () => {
  it("sends serialized payload with VAPID, TTL, urgency, timeout", async () => {
    const wp = { sendNotification: vi.fn(async () => ({})) } satisfies WebPushLike;
    expect(await webPushSender(wp, { vapid: VAPID })(T, P)).toEqual({ ok: true });
    const [sub, body, opts] = wp.sendNotification.mock.calls[0] as unknown as [unknown, string, Record<string, unknown>];
    expect(sub).toEqual(T);
    expect(JSON.parse(body)).toEqual({ title: "제목", body: "내용", url: "/notes/1", tag: "t1" });
    expect(opts).toMatchObject({ vapidDetails: VAPID, TTL: 86400, urgency: "high", timeout: 5000 });
  });
  it("does not send without VAPID keys", async () => {
    const wp = { sendNotification: vi.fn() };
    expect(await webPushSender(wp, { vapid: null })(T, P)).toMatchObject({ ok: false, dead: false, code: "not_configured" });
    expect(await webPushSender(wp, { vapid: { ...VAPID, privateKey: "" } })(T, P)).toMatchObject({ ok: false, code: "not_configured" });
    expect(wp.sendNotification).not.toHaveBeenCalled();
  });
  it("classifies failures and keeps the endpoint out of the message", async () => {
    const cases: [Error, boolean][] = [[err(410), true], [err(400, "BadDeviceToken"), true], [err(400, "JWT expired"), false], [err(500), false]];
    for (const [e, dead] of cases) {
      const r = await webPushSender({ sendNotification: async () => { throw e; } }, { vapid: VAPID })(T, P);
      expect(r).toMatchObject({ ok: false, dead });
      if (!r.ok) expect(r.message).not.toContain("push.example");
    }
    const r = await webPushSender({ sendNotification: async () => { throw new TypeError("network"); } }, { vapid: VAPID })(T, P);
    expect(r).toMatchObject({ ok: false, dead: false, statusCode: null, message: "푸시 서비스 연결 실패" });
  });
  it("accepts a custom dead rule", async () => {
    const send = webPushSender({ sendNotification: async () => { throw err(400, "BadDeviceToken"); } }, { vapid: VAPID, isDead: (s) => s === 404 || s === 410 });
    expect(await send(T, P)).toMatchObject({ ok: false, dead: false, statusCode: 400 });
  });
  it("accepts a custom serializer", async () => {
    const wp = { sendNotification: vi.fn(async () => ({})) };
    await webPushSender(wp, { vapid: VAPID, serialize: (p) => p.title })(T, P);
    expect(wp.sendNotification.mock.calls[0]![1]).toBe("제목");
  });
});

describe("fcm", () => {
  it("builds the default message; badge only when given", () => {
    expect(defaultFcmMessage("tok", P)).toEqual({
      token: "tok",
      notification: { title: "제목", body: "내용" },
      data: { url: "/notes/1", tag: "t1" },
      apns: { payload: { aps: { sound: "default" } } },
      android: { priority: "high", notification: { sound: "default" } },
    });
    const m = defaultFcmMessage("tok", { title: "a", body: "b", badge: 7, data: { kind: "x" } });
    expect(m.apns!.payload!.aps).toEqual({ sound: "default", badge: 7 });
    expect(m.android!.notification).toEqual({ sound: "default", notificationCount: 7 });
    expect(m.data).toEqual({ kind: "x" });
    expect("data" in defaultFcmMessage("t", { title: "a", body: "b" })).toBe(false);
  });
  it("reads error codes from code or errorInfo.code", () => {
    expect(readFcmErrorCode({ code: "messaging/x" })).toBe("messaging/x");
    expect(readFcmErrorCode({ errorInfo: { code: "messaging/y" } })).toBe("messaging/y");
    expect(readFcmErrorCode("boom")).toBeNull();
  });
  it("sends, applies customize, and classifies dead tokens", async () => {
    const send = vi.fn(async () => "id");
    const s = fcmSender(() => ({ send }), { customize: (m) => ({ ...m, android: { ...m.android, notification: { ...m.android!.notification, channelId: "default" } } }) });
    expect(await s("tok", P)).toEqual({ ok: true });
    expect((send.mock.calls[0] as unknown as [{ android: { notification: { channelId: string } } }])[0].android.notification.channelId).toBe("default");
    for (const [code, dead] of [["messaging/registration-token-not-registered", true], ["messaging/invalid-registration-token", true], ["messaging/mismatched-credential", true], ["messaging/internal-error", false]] as const) {
      const r = await fcmSender({ send: async () => { throw Object.assign(new Error(code), { errorInfo: { code } }); } })("tok", P);
      expect(r).toMatchObject({ ok: false, dead, code });
    }
  });
  it("rejects raw APNs tokens without calling FCM", async () => {
    const send = vi.fn();
    expect(await fcmSender({ send })("a".repeat(64), P)).toMatchObject({ ok: false, dead: true, code: "apns-token" });
    expect(send).not.toHaveBeenCalled();
    expect((await fcmSender({ send: async () => "id" }, { rejectApnsTokens: false })("a".repeat(64), P)).ok).toBe(true);
  });
});

type Row = { id: number; endpoint: string };
const rows = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, endpoint: `e${i + 1}` }));

describe("sendToTargets", () => {
  const deps = (targets: Row[], send: (t: Row) => Promise<SendResult>, extra: Partial<PushDeps<Row>> = {}) => {
    const d = {
      loadTargets: vi.fn(async (limit: number) => targets.slice(0, limit)),
      send: vi.fn(send),
      removeIds: vi.fn(async (_ids: number[]) => {}),
      markSuccess: vi.fn(async (_ids: number[]) => {}),
      ...extra,
    };
    return d;
  };
  const dead: SendResult = { ok: false, dead: true, statusCode: 410, code: "410", message: "" };
  const soft: SendResult = { ok: false, dead: false, statusCode: 500, code: "500", message: "" };

  it("summarizes sent, removed and failed and cleans up", async () => {
    const d = deps(rows(4), async (t) => (t.id === 2 ? dead : t.id === 3 ? soft : { ok: true }));
    expect(await sendToTargets(P, d)).toEqual({ targets: 4, sent: 2, removed: 1, failed: 1, overLimit: false });
    expect(d.removeIds).toHaveBeenCalledWith([2]);
    expect(d.markSuccess).toHaveBeenCalledWith([1, 4]);
  });

  it("applies maxTargets by loading max + 1", async () => {
    const d = deps(rows(25), async () => ({ ok: true }));
    const s = await sendToTargets(P, d, { maxTargets: 20 });
    expect(d.loadTargets).toHaveBeenCalledWith(21);
    expect(s).toMatchObject({ targets: 20, sent: 20, overLimit: true });
    expect(d.send).toHaveBeenCalledTimes(20);
  });

  it("treats a throwing send as a soft failure and keeps going", async () => {
    const d = deps(rows(3), async (t) => { if (t.id === 1) throw new Error("boom"); return { ok: true }; });
    expect(await sendToTargets(P, d)).toMatchObject({ sent: 2, failed: 1, removed: 0 });
  });

  it("records each result and survives record/cleanup errors", async () => {
    const onError = vi.fn();
    const record = vi.fn(async (t: Row) => { if (t.id === 1) throw new Error("db"); });
    const d = deps(rows(2), async () => dead, { record, removeIds: async () => { throw new Error("db down"); } });
    expect(await sendToTargets(P, d, { onError })).toMatchObject({ removed: 2 });
    expect(record).toHaveBeenCalledTimes(2);
    expect(onError.mock.calls.map((c) => c[0])).toEqual(["record", "cleanup"]);
  });

  it("limits concurrency", async () => {
    let active = 0;
    let peak = 0;
    const d = deps(rows(12), async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return { ok: true };
    });
    await sendToTargets(P, d, { concurrency: 3 });
    expect(peak).toBe(3);
  });

  it("skips cleanup calls when nothing to clean and handles no targets", async () => {
    const d = deps([], async () => ({ ok: true }));
    expect(await sendToTargets(P, d)).toEqual({ targets: 0, sent: 0, removed: 0, failed: 0, overLimit: false });
    expect(d.removeIds).not.toHaveBeenCalled();
    expect(d.markSuccess).not.toHaveBeenCalled();
  });
});

describe("subscription helpers", () => {
  it("parseSubscription accepts https endpoints only", () => {
    const ok = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } };
    expect(parseSubscription(ok, "UA".repeat(200))).toEqual({ endpoint: ok.endpoint, p256dh: "p", auth: "a", userAgent: "UA".repeat(150) });
    expect(parseSubscription({ ...ok, endpoint: "http://internal/x" })).toBeNull();
    expect(parseSubscription({ ...ok, endpoint: "not a url" })).toBeNull();
    expect(parseSubscription({ endpoint: ok.endpoint, keys: {} })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });
  it("safeNotificationUrl keeps same-origin paths only", () => {
    expect(safeNotificationUrl("/notes/1")).toBe("/notes/1");
    expect(safeNotificationUrl("//evil.com", "/home")).toBe("/home");
    expect(safeNotificationUrl("/\\evil.com")).toBe("/");
    expect(safeNotificationUrl("https://evil.com")).toBe("/");
    expect(safeNotificationUrl(undefined, "/dashboard")).toBe("/dashboard");
  });
  it("staleCutoff", () => {
    expect(staleCutoff(new Date("2026-11-30T00:00:00Z")).toISOString()).toBe("2026-06-03T00:00:00.000Z");
    expect(staleCutoff(new Date("2026-11-30T00:00:00Z"), 30).toISOString()).toBe("2026-10-31T00:00:00.000Z");
  });
});
