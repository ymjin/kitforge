/**
 * 계약 테스트 — 서비스의 관리 API가 규격을 지키는지 확인한다. 배포된 주소나 로컬 서버에 돌린다.
 *
 * 확인: 키 없음 401 · 틀린 키 401 · 조회 키 200 + 봉투 + `no-store` · 리다이렉트 없음 ·
 * 수정 키로 조회 403(엄격 규칙일 때) · 조회 키로 수정 403.
 * ⚠️ 수정 엔드포인트는 **조회 키로만** 부른다(거절돼야 정상) — 실제로 데이터를 바꾸지 않는다.
 */

export interface ContractOptions {
  /** 예: `https://svc.example.com/api/gongbang` */
  baseUrl: string;
  readKey: string;
  writeKey?: string;
  /** 조회 엔드포인트 경로(예: `["/health", "/summary"]`) */
  read: string[];
  /** 수정 엔드포인트 — 조회 키로 불러 403인지만 본다 */
  write?: { path: string; method?: string; body?: unknown }[];
  /** 서비스가 `writeCanRead: true`면 수정 키 조회 검사를 건너뛴다. */
  writeCanRead?: boolean;
  fetch?: typeof fetch;
}

export interface ContractCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface ContractReport {
  ok: boolean;
  checks: ContractCheck[];
}

/** 어느 서버에도 맞을 수 없는 키(48자 무작위). */
function wrongKey(): string {
  const a = new Uint8Array(24);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyGongbangContract(o: ContractOptions): Promise<ContractReport> {
  const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const checks: ContractCheck[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const hit = (path: string, key: string | null, init: { method?: string; body?: unknown } = {}) =>
    f(`${o.baseUrl}${path}`, {
      method: init.method ?? "GET",
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      redirect: "manual",
      cache: "no-store",
    });
  const expectStatus = async (name: string, res: Response, want: number) => {
    add(name, res.status === want, `HTTP ${res.status} (기대 ${want})`);
    await res.body?.cancel();
  };

  for (const path of o.read) {
    await expectStatus(`${path} 키 없음 → 401`, await hit(path, null), 401);
    await expectStatus(`${path} 틀린 키 → 401`, await hit(path, wrongKey()), 401);
    const res = await hit(path, o.readKey);
    const redirect = res.status >= 300 && res.status < 400;
    add(`${path} 리다이렉트 없음`, !redirect, `HTTP ${res.status}`);
    add(`${path} 조회 키 → 200`, res.status === 200, `HTTP ${res.status}`);
    const cc = res.headers.get("cache-control") ?? "";
    add(`${path} Cache-Control no-store`, /no-store/.test(cc) && /private/.test(cc), cc || "(없음)");
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* 아래에서 실패로 기록 */
    }
    const b = body as { success?: unknown; data?: unknown; message?: unknown } | null;
    add(`${path} 봉투 { success: true, data, message }`, !!b && b.success === true && b.data != null && typeof b.message === "string", JSON.stringify(body)?.slice(0, 120) ?? "(본문 없음)");
    if (o.writeKey && !o.writeCanRead) await expectStatus(`${path} 수정 키로 조회 → 403`, await hit(path, o.writeKey), 403);
  }
  for (const w of o.write ?? []) {
    await expectStatus(`${w.method ?? "POST"} ${w.path} 조회 키로 수정 → 403`, await hit(w.path, o.readKey, { method: w.method ?? "POST", body: w.body }), 403);
  }
  return { ok: checks.every((c) => c.ok), checks };
}
