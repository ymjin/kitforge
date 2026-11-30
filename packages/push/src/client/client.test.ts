// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isServerKeyMismatch, shouldRefreshPush, subscribeWebPush, unsubscribeWebPush, urlBase64ToUint8Array, refreshPushSubscription, getPushSupport } from "./index.js";

const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

function fakeSub(keyBytes: Uint8Array | null) {
  return {
    endpoint: "https://push.example/e1",
    options: { applicationServerKey: keyBytes ? keyBytes.buffer : null },
    unsubscribe: vi.fn(async () => true),
    toJSON: () => ({ endpoint: "https://push.example/e1", keys: { p256dh: "p", auth: "a" } }),
  };
}

function install(opts: { permission?: NotificationPermission; existing?: ReturnType<typeof fakeSub> | null; ua?: string; standalone?: boolean }) {
  const sub = fakeSub(urlBase64ToUint8Array(KEY));
  const pushManager = { getSubscription: vi.fn(async () => opts.existing ?? null), subscribe: vi.fn(async () => sub) };
  Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({ pushManager }) }, configurable: true });
  Object.defineProperty(navigator, "userAgent", { value: opts.ua ?? "Mozilla/5.0 (Macintosh)", configurable: true });
  (window as unknown as { PushManager: unknown }).PushManager = function () {};
  const N = { permission: opts.permission ?? "granted", requestPermission: vi.fn(async () => "granted" as NotificationPermission) };
  (window as unknown as { Notification: unknown }).Notification = N;
  vi.stubGlobal("Notification", N);
  window.matchMedia = vi.fn(() => ({ matches: !!opts.standalone }) as MediaQueryList);
  return { pushManager, sub, N };
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("pure helpers", () => {
  it("urlBase64ToUint8Array decodes base64url", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
    expect(urlBase64ToUint8Array(KEY).length).toBe(65);
  });
  it("isServerKeyMismatch", () => {
    const k = new Uint8Array([1, 2, 3]);
    expect(isServerKeyMismatch(null, k)).toBe(false);
    expect(isServerKeyMismatch(new Uint8Array([1, 2, 3]).buffer, k)).toBe(false);
    expect(isServerKeyMismatch(new Uint8Array([1, 2, 4]).buffer, k)).toBe(true);
    expect(isServerKeyMismatch(new Uint8Array([1, 2]).buffer, k)).toBe(true);
  });
  it("shouldRefreshPush", () => {
    const base = { isNative: false, permission: "granted" as const, hasBrowserSubscription: true, lastRefreshAt: 0, now: 86_400_000 };
    expect(shouldRefreshPush(base)).toBe(true);
    expect(shouldRefreshPush({ ...base, lastRefreshAt: 1 })).toBe(false);
    expect(shouldRefreshPush({ ...base, lastRefreshAt: null })).toBe(true);
    expect(shouldRefreshPush({ ...base, lastRefreshAt: base.now + 1 })).toBe(true);
    expect(shouldRefreshPush({ ...base, isNative: true })).toBe(false);
    expect(shouldRefreshPush({ ...base, permission: "default" })).toBe(false);
    expect(shouldRefreshPush({ ...base, hasBrowserSubscription: false })).toBe(false);
  });
});

describe("subscribeWebPush", () => {
  it("subscribes and registers when permission is granted", async () => {
    const { pushManager } = install({});
    const register = vi.fn(async () => true);
    const r = await subscribeWebPush({ vapidPublicKey: KEY, register });
    expect(r).toEqual({ ok: true, subscription: { endpoint: "https://push.example/e1", keys: { p256dh: "p", auth: "a" }, userAgent: "Mozilla/5.0 (Macintosh)" } });
    expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) });
  });
  it("does not ask for permission unless requested", async () => {
    const { N } = install({ permission: "default" });
    expect(await subscribeWebPush({ vapidPublicKey: KEY, register: async () => true })).toMatchObject({ ok: false, reason: "not-granted" });
    expect(N.requestPermission).not.toHaveBeenCalled();
    expect((await subscribeWebPush({ vapidPublicKey: KEY, register: async () => true, requestPermission: true })).ok).toBe(true);
    expect(N.requestPermission).toHaveBeenCalledOnce();
  });
  it("replaces a subscription made with another VAPID key", async () => {
    const old = fakeSub(new Uint8Array([9, 9]));
    const { pushManager } = install({ existing: old });
    await subscribeWebPush({ vapidPublicKey: KEY, register: async () => true });
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalled();
  });
  it("reuses a matching subscription", async () => {
    const same = fakeSub(urlBase64ToUint8Array(KEY));
    const { pushManager } = install({ existing: same });
    await subscribeWebPush({ vapidPublicKey: KEY, register: async () => true });
    expect(same.unsubscribe).not.toHaveBeenCalled();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });
  it("blocks iOS outside a home-screen app, denied permission, missing key, failed registration", async () => {
    install({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" });
    expect(await subscribeWebPush({ vapidPublicKey: KEY, register: async () => true })).toMatchObject({ reason: "ios-not-standalone" });
    install({ ua: "Mozilla/5.0 (iPhone)", standalone: true });
    expect((await subscribeWebPush({ vapidPublicKey: KEY, register: async () => true })).ok).toBe(true);
    install({ permission: "denied" });
    expect(await subscribeWebPush({ vapidPublicKey: KEY, register: async () => true })).toMatchObject({ reason: "denied" });
    install({});
    expect(await subscribeWebPush({ vapidPublicKey: "", register: async () => true })).toMatchObject({ reason: "no-vapid-key" });
    expect(await subscribeWebPush({ vapidPublicKey: KEY, register: async () => ({ success: false, message: "서버 거절" }) })).toMatchObject({ reason: "register-failed", message: "서버 거절" });
  });
});

describe("unsubscribe and refresh", () => {
  it("unsubscribes then deletes on the server", async () => {
    const existing = fakeSub(urlBase64ToUint8Array(KEY));
    install({ existing });
    const unregister = vi.fn(async () => true);
    expect(await unsubscribeWebPush({ unregister })).toEqual({ ok: true, removed: true, message: undefined });
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledWith("https://push.example/e1");
  });
  it("refreshes at most once per interval and never creates a subscription", async () => {
    install({ existing: fakeSub(urlBase64ToUint8Array(KEY)) });
    const register = vi.fn(async () => true);
    expect(await refreshPushSubscription({ register, storageKey: "svc:push", now: 1_000 })).toBe(true);
    expect(await refreshPushSubscription({ register, storageKey: "svc:push", now: 2_000 })).toBe(false);
    expect(register).toHaveBeenCalledOnce();
    const { pushManager } = install({ existing: null });
    localStorage.clear();
    expect(await refreshPushSubscription({ register, storageKey: "svc:push" })).toBe(false);
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });
  it("reports ssr-safe support", () => {
    expect(getPushSupport().supported).toBe(true);
  });
});
