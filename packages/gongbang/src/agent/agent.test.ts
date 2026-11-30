import { createRateLimiter, memoryStore } from "@ymjin/core/rate-limit";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bearerToken,
  createGongbang,
  createGongbangEndpoints,
  fail,
  DEFAULT_MESSAGES,
  GongbangError,
  gongbangAuthorized,
  gongbangKeysFromEnv,
  maskEmail,
  ok,
  parseIntParam,
  serverError,
  type GongbangKeys,
} from "./index.js";

const R = "r".repeat(40);
const R2 = "q".repeat(40);
const W = "w".repeat(40);
const KEYS: GongbangKeys = { read: [R, R2], write: [W, undefined] };
const req = (key?: string, path = "/api/gongbang/x") =>
  new Request(`https://svc.test${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
const body = async (res: Response) => res.json() as Promise<Record<string, unknown>>;

afterEach(() => vi.restoreAllMocks());

describe("gongbangKeysFromEnv", () => {
  it("reads current and _NEXT keys with a prefix", () => {
    const env = { GONGBANG_READ_KEY: "a", GONGBANG_READ_KEY_NEXT: "b", GONGBANG_WRITE_KEY: "c", X_READ_KEY: "x" };
    expect(gongbangKeysFromEnv(env)).toEqual({ read: ["a", "b"], write: ["c", undefined] });
    expect(gongbangKeysFromEnv(env, "X").read).toEqual(["x", undefined]);
  });
});

describe("bearerToken", () => {
  it("accepts case-insensitive Bearer with whitespace", () => {
    expect(bearerToken(`bearer   ${R} `)).toBe(R);
    expect(bearerToken(R)).toBeNull();
    expect(bearerToken("Bearer a b")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe("gongbangAuthorized (strict by default)", () => {
  it("accepts the matching scope, including _NEXT", () => {
    expect(gongbangAuthorized(`Bearer ${R}`, KEYS, "read")).toBe("ok");
    expect(gongbangAuthorized(`Bearer ${R2}`, KEYS, "read")).toBe("ok");
    expect(gongbangAuthorized(`Bearer ${W}`, KEYS, "write")).toBe("ok");
  });
  it("rejects the other scope's key with forbidden", () => {
    expect(gongbangAuthorized(`Bearer ${R}`, KEYS, "write")).toBe("forbidden");
    expect(gongbangAuthorized(`Bearer ${W}`, KEYS, "read")).toBe("forbidden");
  });
  it("lets the write key read when writeCanRead", () => {
    expect(gongbangAuthorized(`Bearer ${W}`, KEYS, "read", { writeCanRead: true })).toBe("ok");
  });
  it("is unauthenticated for missing or wrong keys", () => {
    expect(gongbangAuthorized(null, KEYS, "read")).toBe("unauthenticated");
    expect(gongbangAuthorized(`Bearer ${"z".repeat(40)}`, KEYS, "read")).toBe("unauthenticated");
    expect(gongbangAuthorized(`Bearer ${R.slice(0, 39)}`, KEYS, "read")).toBe("unauthenticated");
  });
  it("treats short or missing server keys as unconfigured", () => {
    expect(gongbangAuthorized(`Bearer ${R}`, { read: [], write: [W] }, "read")).toBe("unconfigured");
    expect(gongbangAuthorized(`Bearer short`, { read: ["short"], write: [] }, "read")).toBe("unconfigured");
    expect(gongbangAuthorized(`Bearer ${R}`, { read: [R], write: ["tooshort"] }, "write")).toBe("unconfigured");
  });
  it("treats an over-long server key as unusable", () => {
    const long = "l".repeat(513);
    expect(gongbangAuthorized(`Bearer ${long}`, { read: [long], write: [] }, "read")).toBe("unconfigured");
  });
});

describe("responses", () => {
  it("ok wraps data with no-store", async () => {
    const res = ok({ n: 1 });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await body(res)).toEqual({ success: true, data: { n: 1 }, message: "" });
  });
  it("fail by status picks a code; by error keeps headers", async () => {
    expect(await body(fail(400, "limit must be 1~100"))).toEqual({ success: false, data: null, message: "limit must be 1~100", code: "VALIDATION" });
    const res = fail(new GongbangError("RATE_LIMITED", undefined, { "Retry-After": "5" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("5");
    expect((await body(res)).code).toBe("RATE_LIMITED");
  });
  it("serverError hides the internal message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = serverError("users", new Error("db password=hunter2"));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await body(res))).not.toContain("hunter2");
    expect(log).toHaveBeenCalledOnce();
  });
  it("parseIntParam", () => {
    expect(parseIntParam(null, 50, 1, 100)).toBe(50);
    expect(parseIntParam("", 50, 1, 100)).toBe(50);
    expect(parseIntParam("20", 50, 1, 100)).toBe(20);
    expect(parseIntParam("0", 50, 1, 100)).toBeNull();
    expect(parseIntParam("2.5", 50, 1, 100)).toBeNull();
    expect(parseIntParam("abc", 50, 1, 100)).toBeNull();
  });
});

describe("createGongbang().route", () => {
  const gb = (extra = {}) => createGongbang({ keys: KEYS, limiter: false, ...extra });

  it("runs only after auth", async () => {
    const run = vi.fn(async () => ({ total: 3 }));
    expect((await gb().route(req(), "read", run)).status).toBe(401);
    expect((await gb().route(req(W), "read", run)).status).toBe(403);
    expect(run).not.toHaveBeenCalled();
    const res = await gb().route(req(R), "read", run);
    expect(await body(res)).toEqual({ success: true, data: { total: 3 }, message: "" });
  });

  it("returns 503 NOT_CONFIGURED when the server has no usable key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await createGongbang({ keys: { read: [], write: [] }, limiter: false }).route(req(R), "read", () => 1);
    expect(res.status).toBe(503);
    expect((await body(res)).code).toBe("NOT_CONFIGURED");
  });

  it("maps thrown errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    class AppError extends Error {
      constructor(readonly code: string) {
        super(code);
      }
    }
    const g = gb({ mapError: (e: unknown) => (e instanceof AppError && e.code === "NOT_FOUND" ? { code: "NOT_FOUND" as const } : undefined) });
    expect((await g.route(req(R), "read", () => { throw new GongbangError("CONFLICT", "busy"); })).status).toBe(409);
    expect((await g.route(req(R), "read", () => { throw new AppError("NOT_FOUND"); })).status).toBe(404);
    expect((await g.route(req(R), "read", () => { throw new Error("boom"); })).status).toBe(500);
  });

  it("rate-limits per scope with Retry-After", async () => {
    let t = 0;
    const limiter = createRateLimiter({ store: memoryStore(), now: () => t });
    const g = createGongbang({ keys: KEYS, limiter, limits: { read: { name: "r", max: 2, windowMs: 60_000 } } });
    await g.route(req(R), "read", () => 1);
    await g.route(req(R), "read", () => 1);
    t = 10_000;
    const res = await g.route(req(R), "read", () => 1);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("50");
    expect((await g.route(req(W), "write", () => 1)).status).toBe(200);
  });

  it("does not count rejected keys against the limit", async () => {
    const g = createGongbang({ keys: KEYS, limits: { read: { name: "r2", max: 1, windowMs: 60_000 } } });
    for (let i = 0; i < 5; i++) await g.route(req("x".repeat(40)), "read", () => 1);
    expect((await g.route(req(R), "read", () => 1)).status).toBe(200);
  });

  it("messages: replaces guard, mapped and 500 wording but not thrown GongbangError wording", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const messages = { UNAUTHENTICATED: "a", FORBIDDEN: "b", RATE_LIMITED: "c", NOT_CONFIGURED: "d", NOT_FOUND: "e", INTERNAL: "f", CONFLICT: "g" };
    const limiter = createRateLimiter({ store: memoryStore() });
    const g = createGongbang({ keys: KEYS, limiter, limits: { read: { name: "m", max: 1, windowMs: 60_000 } }, messages, mapError: () => ({ code: "NOT_FOUND" as const }) });
    const msg = async (res: Response) => [res.status, (await body(res)).message];
    expect(await msg(await g.route(req(), "read", () => 1))).toEqual([401, "a"]);
    expect(await msg(await g.route(req(W), "read", () => 1))).toEqual([403, "b"]);
    expect(await msg(await g.route(req(R), "read", () => { throw new Error("x"); }))).toEqual([404, "e"]);
    expect(await msg(await g.route(req(R), "read", () => 1))).toEqual([429, "c"]);
    expect(await msg(await g.route(req(W), "write", () => { throw new GongbangError("CONFLICT"); }))).toEqual([409, DEFAULT_MESSAGES.CONFLICT]);
    const nc = createGongbang({ keys: { read: [], write: [] }, limiter: false, messages });
    expect(await msg(await nc.route(req(R), "read", () => 1))).toEqual([503, "d"]);
    const internal = createGongbang({ keys: KEYS, limiter: false, messages });
    expect(await msg(await internal.route(req(R), "read", () => { throw new Error("secret"); }))).toEqual([500, "f"]);
    expect(err).toHaveBeenCalled();
    // 옵션이 없으면 기본 문구
    expect((await body(await gb().route(req(), "read", () => 1))).message).toBe(DEFAULT_MESSAGES.UNAUTHENTICATED);
  });

  it("reads keys lazily from a function", async () => {
    let keys: GongbangKeys = { read: [], write: [] };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const g = createGongbang({ keys: () => keys, limiter: false });
    expect((await g.route(req(R), "read", () => 1)).status).toBe(503);
    keys = KEYS;
    expect((await g.route(req(R), "read", () => 1)).status).toBe(200);
  });
});

describe("createGongbangEndpoints", () => {
  const gongbang = createGongbang({ keys: KEYS, limiter: false });
  const now = () => new Date("2026-11-30T00:00:00Z");

  it("health and summary add generatedAt", async () => {
    const ep = createGongbangEndpoints({ health: () => ({ status: "ok", checks: { db: { ok: true } } }), summary: async () => ({ users: { total: 3 }, metrics: { notes: 9 } }) }, { gongbang, now });
    expect((await body(await ep.health(req(R)))).data).toEqual({ status: "ok", checks: { db: { ok: true } }, generatedAt: "2026-11-30T00:00:00.000Z" });
    expect((await body(await ep.summary(req(R)))).data).toEqual({ users: { total: 3 }, metrics: { notes: 9 }, generatedAt: "2026-11-30T00:00:00.000Z" });
  });

  it("users parses the query and masks emails by default", async () => {
    const users = vi.fn(async () => ({ items: [{ id: "1", email: "someone@gmail.com", createdAt: "2026-01-01T00:00:00Z" }, { id: "2", email: null, createdAt: "x" }], total: 2 }));
    const ep = createGongbangEndpoints({ users }, { gongbang });
    const res = await ep.users(req(R, "/api/gongbang/users?q=%20so%20&limit=10&offset=20"));
    expect(users).toHaveBeenCalledWith({ q: "so", limit: 10, offset: 20 });
    const items = ((await body(res)).data as { items: { email: string | null }[] }).items;
    expect(items.map((u) => u.email)).toEqual(["so•••@gmail.com", null]);
  });

  it("users keeps full emails only when asked", async () => {
    const ep = createGongbangEndpoints({ users: async () => ({ items: [{ id: "1", email: "a@b.c", createdAt: "x" }], total: 1 }) }, { gongbang, emailMode: "full" });
    expect(((await body(await ep.users(req(R)))).data as { items: { email: string }[] }).items[0]!.email).toBe("a@b.c");
  });

  it("rejects bad paging with 400 and missing sources with 404", async () => {
    const ep = createGongbangEndpoints({ users: async () => ({ items: [], total: 0 }) }, { gongbang });
    const bad = await ep.users(req(R, "/api/gongbang/users?limit=500"));
    expect(bad.status).toBe(400);
    expect((await body(bad)).code).toBe("VALIDATION");
    expect((await ep.pushHistory(req(R))).status).toBe(404);
  });

  it("still requires the read key", async () => {
    const ep = createGongbangEndpoints({ summary: async () => ({ users: { total: 0 }, metrics: {} }) }, { gongbang });
    expect((await ep.summary(req())).status).toBe(401);
  });
});

describe("maskEmail", () => {
  it("keeps two leading characters and the domain", () => {
    expect(maskEmail("someone@gmail.com")).toBe("so•••@gmail.com");
    expect(maskEmail("ab@x.io")).toBe("a•••@x.io");
    expect(maskEmail("a@x.io")).toBe("a•••@x.io");
    expect(maskEmail("noatsign")).toBe("no•••");
  });
});
