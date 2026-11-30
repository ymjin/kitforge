import { afterEach, describe, expect, it, vi } from "vitest";
import { createGongbangClient } from "./index.js";

afterEach(() => vi.restoreAllMocks());

const respond = (status: number, body: unknown) => async () => new Response(body === undefined ? "not json" : JSON.stringify(body), { status });

function client(fetchImpl: typeof fetch, keys = { read: "rk", write: "wk" }) {
  return createGongbangClient({ service: "테스트", baseUrl: "https://svc.test/api/gongbang", readKey: () => keys.read, writeKey: () => keys.write, fetch: fetchImpl });
}

describe("createGongbangClient", () => {
  it("returns data and sends the right key, method and query", async () => {
    const f = vi.fn(respond(200, { success: true, data: { total: 1 }, message: "" }));
    const c = client(f as unknown as typeof fetch);
    expect(await c.read("/users", { query: { q: "a", limit: 10, offset: undefined } })).toEqual({ ok: true, data: { total: 1 } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://svc.test/api/gongbang/users?q=a&limit=10");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer rk");
    expect(init.redirect).toBe("error");
    await c.write("/push", { body: "{}", headers: { "Idempotency-Key": "k1", Authorization: "Bearer evil" } });
    const [, w] = f.mock.calls[1] as unknown as [string, RequestInit];
    expect(w.method).toBe("POST");
    expect(w.headers).toMatchObject({ Authorization: "Bearer wk", "Idempotency-Key": "k1" });
  });

  it("maps status codes to reasons and keeps the server message", async () => {
    const cases: [number, string][] = [[400, "bad_request"], [401, "unauthenticated"], [403, "forbidden"], [404, "not_found"], [409, "conflict"], [422, "mismatch"], [429, "rate_limited"], [503, "not_configured"], [500, "server"], [502, "server"]];
    for (const [status, reason] of cases) {
      const r = await client(respond(status, { success: false, data: null, message: "사유", code: "X" }) as unknown as typeof fetch).read("/x");
      expect(r).toMatchObject({ ok: false, reason });
      if (!r.ok) expect(r.message).toContain("사유");
    }
  });

  it("flags envelope violations as bad_response", async () => {
    for (const b of [{ success: false, data: 1 }, { success: true, data: null }, undefined]) {
      expect(await client(respond(200, b) as unknown as typeof fetch).read("/x")).toMatchObject({ ok: false, reason: "bad_response" });
    }
  });

  it("does not call without a key", async () => {
    const f = vi.fn();
    expect(await client(f as unknown as typeof fetch, { read: "", write: "w" }).read("/x")).toMatchObject({ ok: false, reason: "no_key" });
    expect(f).not.toHaveBeenCalled();
  });

  it("separates timeout and network failures without logging the key", async () => {
    const timeout = async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); };
    expect(await client(timeout as unknown as typeof fetch).read("/x")).toMatchObject({ reason: "timeout" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const net = async () => { throw new TypeError("fetch failed"); };
    expect(await client(net as unknown as typeof fetch).read("/x")).toMatchObject({ reason: "network" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("rk");
  });

  it("allows label and status overrides", async () => {
    const c = createGongbangClient({ service: "S", baseUrl: "u", readKey: () => "k", writeKey: () => "k", fetch: respond(409, {}) as unknown as typeof fetch, labels: { conflict: "처리 중" }, failHttp: { not_found: 502 } });
    expect(await c.read("/x")).toMatchObject({ reason: "conflict", message: "처리 중 — HTTP 409" });
    expect(c.httpStatus("not_found")).toBe(502);
    expect(c.httpStatus("timeout")).toBe(504);
  });
});
