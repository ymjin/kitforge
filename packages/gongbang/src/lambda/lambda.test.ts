import { describe, expect, it } from "vitest";
import { toLambdaHandler, toRequest } from "./index.js";

const echo = async (req: Request) =>
  Response.json({ method: req.method, url: req.url, auth: req.headers.get("authorization"), body: req.method === "GET" ? null : await req.text() }, { headers: { "Cache-Control": "private, no-store" } });

describe("toRequest", () => {
  it("maps a REST API (v1) event", async () => {
    const r = toRequest({
      httpMethod: "GET",
      path: "/gongbang/users",
      headers: { Host: "api.test", Authorization: "Bearer k" },
      multiValueQueryStringParameters: { q: ["a b"], tag: ["x", "y"] },
    });
    expect(r.url).toBe("https://api.test/gongbang/users?q=a+b&tag=x&tag=y");
    expect(r.headers.get("authorization")).toBe("Bearer k");
  });
  it("maps an HTTP API (v2) event with a base64 body", async () => {
    const r = toRequest({
      version: "2.0",
      rawPath: "/gongbang/push",
      rawQueryString: "dry=1",
      headers: { authorization: "Bearer k" },
      requestContext: { http: { method: "POST" }, domainName: "v2.test" },
      body: btoa(unescape(encodeURIComponent('{"t":"안녕"}'))),
      isBase64Encoded: true,
    });
    expect(r.url).toBe("https://v2.test/gongbang/push?dry=1");
    expect(await r.json()).toEqual({ t: "안녕" });
  });
});

describe("toLambdaHandler", () => {
  it("returns status, headers and text body", async () => {
    const h = toLambdaHandler(echo);
    const out = await h({ httpMethod: "POST", path: "/p", headers: { host: "h.test", authorization: "Bearer z" }, body: "hi" });
    expect(out.statusCode).toBe(200);
    expect(out.headers["cache-control"]).toBe("private, no-store");
    expect(JSON.parse(out.body)).toEqual({ method: "POST", url: "https://h.test/p", auth: "Bearer z", body: "hi" });
    expect(out.isBase64Encoded).toBe(false);
  });
});
