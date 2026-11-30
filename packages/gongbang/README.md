# @ymjin/gongbang

관리 콘솔이 각 서비스를 관리할 때 쓰는 **관리 API 연동 규격**입니다.

- 서비스 쪽(agent): 키 범위 가드, 응답 봉투, 표준 엔드포인트
- AWS Lambda 어댑터
- 콘솔 쪽 클라이언트
- 계약 테스트

```bash
npm i @ymjin/gongbang
```

| 서브패스 | 쓰는 곳 | 내용 |
|---|---|---|
| `@ymjin/gongbang/agent` | 서비스 (Next route handler · Fetch `Request`/`Response`) | `gongbangRoute`, `gongbangGuard`, `createGongbang`, `ok`/`fail`/`serverError`, `GongbangError`, `parseIntParam`, `createGongbangEndpoints` |
| `@ymjin/gongbang/lambda` | 서비스 (API Gateway REST v1 · HTTP v2) | `toLambdaHandler` |
| `@ymjin/gongbang/client` | 콘솔 | `createGongbangClient` |
| `@ymjin/gongbang/contract` | 서비스 테스트 · CI | `verifyGongbangContract` |

## 규칙

- **인증:** `Authorization: Bearer <키>`입니다. 서비스 env는 `GONGBANG_READ_KEY`, `GONGBANG_WRITE_KEY`이고, 키를 교체하는 동안에는 `_NEXT`도 받습니다.
- **범위:** 기본은 엄격입니다. 조회 키로 수정할 수 없고(403), 수정 키로 조회할 수도 없습니다(403). 수정 키로 조회를 허용하려면 `writeCanRead: true`를 줍니다.
- **키 최소 길이:** 32자입니다. 더 짧거나 비어 있으면 서버에 키가 없는 것으로 보고 **503 `NOT_CONFIGURED`**를 돌려줍니다.
- **응답:** 성공은 `{ success: true, data, message: "" }`, 오류는 `{ success: false, data: null, message, code }`입니다. 모든 응답에 `Cache-Control: private, no-store`가 붙습니다.
- **오류 코드:** `VALIDATION` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `UNPROCESSABLE` 422, `RATE_LIMITED` 429(`Retry-After` 포함), `INTERNAL` 500, `NOT_CONFIGURED` 503
- **레이트 리밋:** 기본으로 켜져 있습니다. 조회는 1분 60회, 수정은 1시간 60회이고 기본 저장소는 메모리입니다(`@ymjin/core/rate-limit`). 키가 맞는 요청만 셉니다.
- **키 비교:** 고정 길이 상수 시간으로 비교합니다. Node `crypto` 없이 Node, edge, Lambda에서 똑같이 동작합니다.

## 서비스: 라우트 감싸기

```ts
// app/api/gongbang/summary/route.ts
import { gongbangRoute } from "@ymjin/gongbang/agent";
export const GET = (req: Request) => gongbangRoute(req, "read", () => getSummary());
```

설정을 바꿀 때:

```ts
import { createGongbang, GongbangError } from "@ymjin/gongbang/agent";
import { createRateLimiter, firestoreRateStore } from "@ymjin/core/rate-limit";

export const gongbang = createGongbang({
  writeCanRead: false,
  limiter: createRateLimiter({ store: firestoreRateStore(db), hashKeys: true }),
  mapError: (e) => (e instanceof AppError ? { code: e.code, message: e.userMessage } : undefined),
  // 선택: 코드별 응답 문구(가드의 401 · 403 · 429 · 503, 문구 없는 mapError 결과, 500). 공방은 code로 판정한다.
  messages: { UNAUTHENTICATED: "인증이 필요합니다." },
});

export const POST = (req: Request) =>
  gongbang.route(req, "write", async () => {
    const input = await req.json();
    if (!input.id) throw new GongbangError("VALIDATION", "id가 필요합니다.");
    return resolve(input);
  });
```

가드만 쓰고 응답은 직접 만들 수도 있습니다.

```ts
const denied = await gongbangGuard(req, "read");
if (denied) return denied;
return ok(await listUsers());
```

## 서비스: 표준 엔드포인트

데이터 함수만 쓰면 경로 파일은 한 줄로 끝납니다.

```ts
// lib/gongbang.ts
import { createGongbangEndpoints } from "@ymjin/gongbang/agent";
export const endpoints = createGongbangEndpoints({
  health: async () => ({ status: "ok", checks: { db: { ok: await pingDb() } } }),
  summary: async () => ({ users: { total: await countUsers() }, metrics: { posts: await countPosts() } }),
  users: ({ q, limit, offset }) => listUsers(q, limit, offset),        // { items, total }
  pushHistory: ({ limit, offset }) => listPushLogs(limit, offset),     // { items, total }
});

// app/api/gongbang/users/route.ts
export const GET = endpoints.users;
```

| 엔드포인트 | `data` |
|---|---|
| `GET /health` | `{ status, checks, version?, generatedAt }` |
| `GET /summary` | `{ users: { total, active7d?, new7d? }, metrics, generatedAt }` |
| `GET /users?q&limit&offset` | `{ items: [{ id, displayName?, email?, createdAt, lastActiveAt?, status? }], total }` |
| `GET /push-history?limit&offset` | `{ items: [{ id, sentAt, title, targets, sent, failed, removed }], total }` |

- `users`의 이메일은 기본적으로 가립니다(`so•••@gmail.com`). 원문이 꼭 필요할 때만 `emailMode: "full"`을 줍니다.
- `limit`은 1부터 100까지(기본 50), `offset`은 0 이상입니다. 범위를 벗어나면 400입니다.

## 서비스: AWS Lambda

```ts
import { toLambdaHandler } from "@ymjin/gongbang/lambda";
export const handler = toLambdaHandler(endpoints.users);
```

## 콘솔: 클라이언트

```ts
import { createGongbangClient } from "@ymjin/gongbang/client";

const svc = createGongbangClient({
  service: "서비스A",
  baseUrl: "https://a.example.com/api/gongbang",
  readKey: () => process.env.SVC_A_READ_KEY,
  writeKey: () => process.env.SVC_A_WRITE_KEY,
});

const r = await svc.read<{ items: User[]; total: number }>("/users", { query: { q, limit: 20 } });
if (!r.ok) return Response.json({ message: r.message }, { status: svc.httpStatus(r.reason) });
```

- 실패를 0건이나 빈 목록으로 바꾸지 않습니다. `{ ok: false, reason, message }`를 돌려줍니다. `reason`은 `no_key`, `unauthenticated`, `forbidden`, `bad_request`, `not_found`, `conflict`, `mismatch`, `rate_limited`, `not_configured`, `server`, `timeout`, `network`, `bad_response` 중 하나입니다.
- 조회 제한 시간은 5초, 수정은 28초입니다. 리다이렉트는 따라가지 않고, 로그에 요청 헤더(키)를 남기지 않습니다.
- 문구와 콘솔 HTTP 코드는 `labels`, `failHttp`로 바꿀 수 있습니다.

## 계약 테스트

```ts
import { verifyGongbangContract } from "@ymjin/gongbang/contract";

const report = await verifyGongbangContract({
  baseUrl: "https://a.example.com/api/gongbang",
  readKey: process.env.GONGBANG_READ_KEY!,
  writeKey: process.env.GONGBANG_WRITE_KEY!,
  read: ["/health", "/summary", "/users"],
  write: [{ path: "/push", body: {} }],   // 조회 키로만 불러서 403인지 확인합니다. 데이터는 바뀌지 않습니다.
});
expect(report.checks.filter((c) => !c.ok)).toEqual([]);
```
