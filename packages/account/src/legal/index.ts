/**
 * 약관 · 개인정보 처리방침 문서 모델.
 *
 * - 값이 정해지지 않은 칸은 `{ todo }`로 남긴다 — 지어내지 않는다. 화면에 「확인 필요」로 보이고 `todoCount`로 센다.
 * - ⚠️ 법적 문서라 다른 곳으로 옮길 때 **문구가 그대로인지** `legalText()`로 전후를 비교한다.
 */

export type LegalBlock = string | { list: string[] } | { todo: string };
export type LegalSection = { id: string; title: string; blocks: LegalBlock[] };
export type LegalDoc = {
  /** 문서 버전(초안 번호 또는 시행 버전) */
  version: string;
  effectiveDate: { todo: string } | string;
  sections: LegalSection[];
};

const isTodo = (b: LegalBlock): b is { todo: string } => typeof b === "object" && "todo" in b;

/** 남은 「확인 필요」 칸 수(시험 · 배포 전 점검용). */
export function todoCount(doc: LegalDoc): number {
  const inBlocks = doc.sections.flatMap((s) => s.blocks).filter(isTodo).length;
  return inBlocks + (typeof doc.effectiveDate === "object" ? 1 : 0);
}

/** `{ title, body: string[] }[]` 모양의 본문을 `LegalDoc`으로. `id`는 순번(`s1` …). */
export function legalDocFromSections(
  sections: readonly { title: string; body: readonly string[]; id?: string }[],
  meta: { version: string; effectiveDate: LegalDoc["effectiveDate"] },
): LegalDoc {
  return {
    version: meta.version,
    effectiveDate: meta.effectiveDate,
    sections: sections.map((s, i) => ({ id: s.id ?? `s${i + 1}`, title: s.title, blocks: [...s.body] })),
  };
}

/**
 * 문서를 사람이 읽는 순서의 평문으로 — 옮기기 전후 문구가 같은지 비교하는 데 쓴다.
 * 형식: 섹션 제목 → 블록(목록은 `- ` 접두, todo는 `[확인 필요] `)을 한 줄씩.
 */
export function legalText(doc: LegalDoc, options: { includeMeta?: boolean } = {}): string {
  const lines: string[] = [];
  if (options.includeMeta) {
    lines.push(doc.version, typeof doc.effectiveDate === "string" ? doc.effectiveDate : `[확인 필요] ${doc.effectiveDate.todo}`);
  }
  for (const s of doc.sections) {
    lines.push(s.title);
    for (const b of s.blocks) {
      if (typeof b === "string") lines.push(b);
      else if ("list" in b) lines.push(...b.list.map((x) => `- ${x}`));
      else lines.push(`[확인 필요] ${b.todo}`);
    }
  }
  return lines.join("\n");
}
