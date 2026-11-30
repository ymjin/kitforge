/**
 * AWS Lambda(API Gateway) 어댑터 — Fetch 핸들러(`(req: Request) => Promise<Response>`)를 Lambda 핸들러로.
 * REST API(v1, `httpMethod`)와 HTTP API(v2, `requestContext.http`) 이벤트를 모두 받는다.
 *
 * ```ts
 * export const handler = toLambdaHandler(endpoints.users);
 * ```
 */

export interface ApiGatewayV1Event {
  httpMethod: string;
  path: string;
  headers?: Record<string, string | undefined> | null;
  multiValueHeaders?: Record<string, string[] | undefined> | null;
  queryStringParameters?: Record<string, string | undefined> | null;
  multiValueQueryStringParameters?: Record<string, string[] | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
}

export interface ApiGatewayV2Event {
  version: "2.0";
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  cookies?: string[];
  requestContext: { http: { method: string }; domainName?: string };
  body?: string;
  isBase64Encoded?: boolean;
}

export type ApiGatewayEvent = ApiGatewayV1Event | ApiGatewayV2Event;

export interface LambdaResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  isBase64Encoded: false;
}

const isV2 = (e: ApiGatewayEvent): e is ApiGatewayV2Event => (e as ApiGatewayV2Event).version === "2.0";

function decodeBody(body: string | null | undefined, base64: boolean | undefined): string | undefined {
  if (body == null) return undefined;
  if (!base64) return body;
  const bin = atob(body);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** API Gateway 이벤트 → Fetch `Request`. */
export function toRequest(event: ApiGatewayEvent): Request {
  const headers = new Headers();
  let method: string;
  let path: string;
  let query: string;
  if (isV2(event)) {
    method = event.requestContext.http.method;
    path = event.rawPath;
    query = event.rawQueryString ?? "";
    for (const [k, v] of Object.entries(event.headers ?? {})) if (v != null) headers.set(k, v);
    if (event.cookies?.length) headers.set("cookie", event.cookies.join("; "));
  } else {
    method = event.httpMethod;
    path = event.path;
    const qs = new URLSearchParams();
    const multi = event.multiValueQueryStringParameters;
    if (multi) for (const [k, vs] of Object.entries(multi)) for (const v of vs ?? []) qs.append(k, v);
    else for (const [k, v] of Object.entries(event.queryStringParameters ?? {})) if (v != null) qs.append(k, v);
    query = qs.toString();
    const mh = event.multiValueHeaders;
    if (mh) for (const [k, vs] of Object.entries(mh)) for (const v of vs ?? []) headers.append(k, v);
    else for (const [k, v] of Object.entries(event.headers ?? {})) if (v != null) headers.set(k, v);
  }
  const host = headers.get("host") ?? (isV2(event) ? event.requestContext.domainName : undefined) ?? "lambda.local";
  const url = `https://${host}${path}${query ? `?${query}` : ""}`;
  const body = method === "GET" || method === "HEAD" ? undefined : decodeBody(event.body, event.isBase64Encoded);
  return new Request(url, { method, headers, body });
}

/** Fetch `Response` → Lambda 결과(본문은 텍스트). */
export async function fromResponse(res: Response): Promise<LambdaResult> {
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => (headers[k] = v));
  return { statusCode: res.status, headers, body: await res.text(), isBase64Encoded: false };
}

export function toLambdaHandler(handler: (req: Request) => Promise<Response>): (event: ApiGatewayEvent) => Promise<LambdaResult> {
  return async (event) => fromResponse(await handler(toRequest(event)));
}
