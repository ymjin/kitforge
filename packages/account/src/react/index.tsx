/**
 * @ymjin/account/react — 약관 렌더러와 동의 게이트. 스타일은 `className` · `classNames`로 서비스가 정한다.
 */
import type { ReactNode } from "react";
import type { LegalBlock, LegalDoc } from "../legal/index.js";
import { consentGateAction, type ConsentStatus } from "../consent/index.js";
import { useEffect } from "react";

export interface LegalDocumentLabels {
  /** 「확인 필요」 칸 앞에 붙는 말. 기본 `확인 필요:` */
  todo: string;
  /** 시행일 앞에 붙는 말. 기본 `시행일` */
  effective: string;
}

export interface LegalDocumentProps {
  doc: LegalDoc;
  labels?: Partial<LegalDocumentLabels>;
  /** 문서 위 안내(초안 표시 등) */
  notice?: ReactNode;
  /** 안내를 감싸는 태그. 기본 `div` — 글 한 줄이면 `p` */
  noticeAs?: "div" | "p";
  /** 버전 · 시행일 줄을 숨긴다 */
  hideMeta?: boolean;
  className?: string;
  /** `effectiveTodo`는 시행일 줄 안의 「확인 필요」 — 없으면 `todo`를 쓴다. */
  classNames?: Partial<Record<"notice" | "meta" | "section" | "title" | "paragraph" | "list" | "todo" | "effectiveTodo", string>>;
  /** 각 `section`에 `id`(조 번호 링크용)를 붙인다. 기본 true */
  sectionIds?: boolean;
  /** 최상위 `data-testid` */
  testId?: string;
  /** 안내(`notice`)의 `data-testid`. 기본 `legal-notice` */
  noticeTestId?: string;
}

function Block({ b, labels, classNames }: { b: LegalBlock; labels: LegalDocumentLabels; classNames: LegalDocumentProps["classNames"] }) {
  if (typeof b === "string") return <p className={classNames?.paragraph}>{b}</p>;
  if ("list" in b)
    return (
      <ul className={classNames?.list}>
        {b.list.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    );
  return (
    <p className={classNames?.todo} data-testid="legal-todo">
      {labels.todo} {b.todo}
    </p>
  );
}

export function LegalDocument({ doc, labels: l, notice, noticeAs: Notice = "div", hideMeta, className, classNames, sectionIds = true, testId, noticeTestId = "legal-notice" }: LegalDocumentProps) {
  const labels: LegalDocumentLabels = { todo: "확인 필요:", effective: "시행일", ...l };
  return (
    <article className={className} data-testid={testId}>
      {notice ? (
        <Notice className={classNames?.notice} data-testid={noticeTestId}>
          {notice}
        </Notice>
      ) : null}
      {hideMeta ? null : (
        <p className={classNames?.meta}>
          {doc.version} · {labels.effective}{" "}
          {typeof doc.effectiveDate === "string" ? doc.effectiveDate : <span className={classNames?.effectiveTodo ?? classNames?.todo}>{labels.todo} {doc.effectiveDate.todo}</span>}
        </p>
      )}
      {doc.sections.map((s) => (
        <section key={s.id} id={sectionIds ? s.id : undefined} className={classNames?.section} data-testid="legal-section">
          <h2 className={classNames?.title}>{s.title}</h2>
          {s.blocks.map((b, i) => (
            <Block key={i} b={b} labels={labels} classNames={classNames} />
          ))}
        </section>
      ))}
    </article>
  );
}

export interface ConsentGateProps {
  status: ConsentStatus;
  /** 동의 없이 여는 화면인가(`isOpenPath(pathname, OPEN)` 등) */
  open: boolean;
  /** 막아야 할 때 한 번 부른다(예: `router.replace("/welcome")`). */
  onBlocked: () => void;
  children: ReactNode;
}

/**
 * 판정 중 · 이동 중에는 `hidden`으로 숨긴다. 그리지 않고 `null`을 돌려주면 프레임워크의 화면 미리 렌더에서
 * 그 화면이 빠지므로, 감싼 채 숨긴다.
 */
export function ConsentGate({ status, open, onBlocked, children }: ConsentGateProps) {
  const action = consentGateAction(status, open);
  useEffect(() => {
    if (action === "redirect") onBlocked();
  }, [action, onBlocked]);
  return <div hidden={action !== "show"}>{children}</div>;
}
