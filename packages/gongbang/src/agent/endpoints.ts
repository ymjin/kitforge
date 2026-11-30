/**
 * 표준 엔드포인트 — 서비스는 데이터 함수만 쓰고, 경로 파일은 한 줄로 끝낸다.
 *
 * ```ts
 * // lib/gongbang.ts
 * export const endpoints = createGongbangEndpoints({ health, summary, users: listUsers, pushHistory });
 * // app/api/gongbang/users/route.ts
 * export const GET = endpoints.users;
 * ```
 */
import { parseIntParam, GongbangError } from "./response.js";
import { createGongbang, type Gongbang } from "./route.js";

export interface HealthData {
  status: "ok" | "degraded";
  checks: Record<string, { ok: boolean; detail?: string }>;
  version?: string;
}

export interface SummaryData {
  users: { total: number; active7d?: number; new7d?: number };
  /** 서비스 고유 숫자(이름 → 값) */
  metrics: Record<string, number>;
}

export interface GongbangUser {
  id: string;
  displayName?: string | null;
  email?: string | null;
  createdAt: string;
  lastActiveAt?: string | null;
  status?: string | null;
}

export interface PushHistoryItem {
  id: string;
  sentAt: string;
  title: string;
  targets: number;
  sent: number;
  failed: number;
  removed: number;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface UsersQuery {
  /** 이메일 · 이름 부분 일치(최대 100자, 앞뒤 공백 제거) */
  q: string;
  limit: number;
  offset: number;
}

export interface PageQuery {
  limit: number;
  offset: number;
}

export interface EndpointSources {
  health?: () => HealthData | Promise<HealthData>;
  summary?: () => SummaryData | Promise<SummaryData>;
  users?: (query: UsersQuery) => Page<GongbangUser> | Promise<Page<GongbangUser>>;
  pushHistory?: (query: PageQuery) => Page<PushHistoryItem> | Promise<Page<PushHistoryItem>>;
}

export interface EndpointOptions {
  /** 가드 설정. 기본 `createGongbang()`. */
  gongbang?: Gongbang;
  /** `users`의 이메일: 기본 `"masked"`(`so•••@gmail.com`). 원문이 꼭 필요할 때만 `"full"`. */
  emailMode?: "masked" | "full";
  /** 목록 기본 · 최대 개수. 기본 50 · 100. */
  pageSize?: { default: number; max: number };
  /** `generatedAt`에 쓰는 시각(테스트). */
  now?: () => Date;
}

type Handler = (req: Request) => Promise<Response>;

/** 각 표준 엔드포인트의 Fetch 핸들러. 데이터 함수를 주지 않은 엔드포인트는 404. */
export interface GongbangEndpoints {
  health: Handler;
  summary: Handler;
  users: Handler;
  pushHistory: Handler;
}

/** `so•••@gmail.com` — 앞 2자만 남긴다. `@`가 없으면 앞 2자 + `•••`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  const local = at < 0 ? email : email.slice(0, at);
  const head = local.slice(0, Math.min(2, Math.max(local.length - 1, 1)));
  return at < 0 ? `${head}•••` : `${head}•••${email.slice(at)}`;
}

function pageQuery(url: URL, size: { default: number; max: number }): PageQuery {
  const limit = parseIntParam(url.searchParams.get("limit"), size.default, 1, size.max);
  const offset = parseIntParam(url.searchParams.get("offset"), 0, 0, 1_000_000);
  if (limit === null || offset === null) throw new GongbangError("VALIDATION", `limit은 1~${size.max}, offset은 0 이상이어야 합니다.`);
  return { limit, offset };
}

export function createGongbangEndpoints(
  sources: EndpointSources,
  options: EndpointOptions = {},
): GongbangEndpoints {
  const gb = options.gongbang ?? createGongbang();
  const size = options.pageSize ?? { default: 50, max: 100 };
  const now = options.now ?? (() => new Date());
  const stamp = <T extends object>(data: T) => ({ ...data, generatedAt: now().toISOString() });
  const missing: Handler = async () => new Response(null, { status: 404 });

  return {
    health: sources.health ? (req) => gb.route(req, "read", async () => stamp(await sources.health!())) : missing,
    summary: sources.summary ? (req) => gb.route(req, "read", async () => stamp(await sources.summary!())) : missing,
    users: sources.users
      ? (req) =>
          gb.route(req, "read", async () => {
            const url = new URL(req.url);
            const { limit, offset } = pageQuery(url, size);
            const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
            const page = await sources.users!({ q, limit, offset });
            if (options.emailMode === "full") return page;
            return { ...page, items: page.items.map((u) => (u.email ? { ...u, email: maskEmail(u.email) } : u)) };
          })
      : missing,
    pushHistory: sources.pushHistory
      ? (req) => gb.route(req, "read", async () => sources.pushHistory!(pageQuery(new URL(req.url), size)))
      : missing,
  };
}
