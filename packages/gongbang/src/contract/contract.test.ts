import { describe, expect, it, vi } from "vitest";
import { createGongbang, createGongbangEndpoints } from "../agent/index.js";
import { verifyGongbangContract } from "./index.js";

const R = "r".repeat(40);
const W = "w".repeat(40);

function server(opts: { writeCanRead?: boolean; brokenHeader?: boolean } = {}) {
  const gongbang = createGongbang({ keys: { read: [R], write: [W] }, limiter: false, writeCanRead: opts.writeCanRead });
  const ep = createGongbangEndpoints({ summary: async () => ({ users: { total: 1 }, metrics: {} }), health: async () => ({ status: "ok", checks: {} }) }, { gongbang });
  const routes: Record<string, (r: Request) => Promise<Response>> = {
    "GET /api/gongbang/summary": ep.summary,
    "GET /api/gongbang/health": opts.brokenHeader ? async () => Response.json({ success: true, data: {}, message: "" }) : ep.health,
    "POST /api/gongbang/send": (r) => gongbang.route(r, "write", () => ({ sent: 1 })),
  };
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const h = routes[`${req.method} ${new URL(req.url).pathname}`];
    return h ? h(req) : new Response(null, { status: 404 });
  });
}

describe("verifyGongbangContract", () => {
  it("passes a compliant service and never calls write endpoints with the write key", async () => {
    const f = server();
    const report = await verifyGongbangContract({ baseUrl: "https://svc.test/api/gongbang", readKey: R, writeKey: W, read: ["/summary", "/health"], write: [{ path: "/send" }], fetch: f as unknown as typeof fetch });
    expect(report.checks.filter((c) => !c.ok)).toEqual([]);
    expect(report.ok).toBe(true);
    const writeCalls = f.mock.calls.map(([i, init]) => new Request(i, init)).filter((r) => r.method === "POST");
    expect(writeCalls.every((r) => r.headers.get("authorization") === `Bearer ${R}`)).toBe(true);
  });

  it("reports violations", async () => {
    const report = await verifyGongbangContract({ baseUrl: "https://svc.test/api/gongbang", readKey: R, writeKey: W, read: ["/health"], fetch: server({ brokenHeader: true }) as unknown as typeof fetch });
    expect(report.ok).toBe(false);
    expect(report.checks.filter((c) => !c.ok).map((c) => c.name)).toEqual(["/health 키 없음 → 401", "/health 틀린 키 → 401", "/health Cache-Control no-store", "/health 수정 키로 조회 → 403"]);
  });

  it("skips the write-key-read check for writeCanRead services", async () => {
    const report = await verifyGongbangContract({ baseUrl: "https://svc.test/api/gongbang", readKey: R, writeKey: W, writeCanRead: true, read: ["/summary"], fetch: server({ writeCanRead: true }) as unknown as typeof fetch });
    expect(report.ok).toBe(true);
    expect(report.checks.some((c) => c.name.includes("수정 키로 조회"))).toBe(false);
  });
});
