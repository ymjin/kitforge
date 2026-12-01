// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ConsentGate, LegalDocument } from "./index.js";
import type { LegalDoc } from "../legal/index.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DOC: LegalDoc = { version: "v1", effectiveDate: { todo: "날짜" }, sections: [{ id: "a", title: "제1조", blocks: ["본문", { list: ["x"] }, { todo: "연락처" }] }] };

describe("LegalDocument", () => {
  it("noticeAs wraps the notice in a p instead of the default div", () => {
    expect(renderToStaticMarkup(<LegalDocument doc={DOC} notice="초안" noticeAs="p" classNames={{ notice: "n" }} />)).toContain('<p class="n" data-testid="legal-notice">초안</p>');
    expect(renderToStaticMarkup(<LegalDocument doc={DOC} notice="초안" classNames={{ notice: "n" }} />)).toContain('<div class="n" data-testid="legal-notice">초안</div>');
  });

  it("effectiveTodo styles the date todo apart from block todos; sectionIds can be turned off", () => {
    const html = renderToStaticMarkup(<LegalDocument doc={DOC} classNames={{ todo: "box", effectiveTodo: "ink" }} sectionIds={false} />);
    expect(html).toContain('<span class="ink">확인 필요: 날짜</span>');
    expect(html).toContain('<p class="box" data-testid="legal-todo">');
    expect(html).toContain('<section data-testid="legal-section">');
    expect(html).not.toContain('class="box">확인 필요: 날짜');
    // 기본: effectiveTodo가 없으면 todo, section id 있음
    const def = renderToStaticMarkup(<LegalDocument doc={DOC} classNames={{ todo: "box" }} />);
    expect(def).toContain('<span class="box">확인 필요: 날짜</span>');
    expect(def).toContain('<section id="a"');
  });

  it("renders sections, lists and todo blocks", () => {
    const html = renderToStaticMarkup(<LegalDocument doc={DOC} testId="screen-TERMS" notice="초안입니다" classNames={{ todo: "todo" }} />);
    expect(html).toContain('data-testid="screen-TERMS"');
    expect(html).toContain("초안입니다");
    expect(html).toContain("v1 · 시행일");
    expect(html).toContain('<section id="a" data-testid="legal-section"><h2>제1조</h2><p>본문</p><ul><li>x</li></ul><p class="todo" data-testid="legal-todo">확인 필요: 연락처</p></section>');
  });
  it("lets the notice test id be renamed", () => {
    expect(renderToStaticMarkup(<LegalDocument doc={DOC} notice="n" noticeTestId="legal-draft" />)).toContain('data-testid="legal-draft"');
  });
  it("honors labels and hideMeta", () => {
    const html = renderToStaticMarkup(<LegalDocument doc={DOC} hideMeta labels={{ todo: "TODO" }} />);
    expect(html).not.toContain("시행일");
    expect(html).toContain("TODO 연락처");
  });
});

describe("ConsentGate", () => {
  function mount(el: React.ReactElement) {
    const div = document.createElement("div");
    const root = createRoot(div);
    act(() => root.render(el));
    return { div, rerender: (e: React.ReactElement) => act(() => root.render(e)) };
  }
  it("hides while loading, redirects when missing, shows when granted or open", () => {
    const onBlocked = vi.fn();
    const m = mount(<ConsentGate status="loading" open={false} onBlocked={onBlocked}>안</ConsentGate>);
    expect(m.div.firstElementChild!.hasAttribute("hidden")).toBe(true);
    expect(onBlocked).not.toHaveBeenCalled();
    m.rerender(<ConsentGate status="missing" open={false} onBlocked={onBlocked}>안</ConsentGate>);
    expect(onBlocked).toHaveBeenCalledOnce();
    expect(m.div.firstElementChild!.hasAttribute("hidden")).toBe(true);
    m.rerender(<ConsentGate status="granted" open={false} onBlocked={onBlocked}>안</ConsentGate>);
    expect(m.div.firstElementChild!.hasAttribute("hidden")).toBe(false);
    m.rerender(<ConsentGate status="missing" open onBlocked={onBlocked}>안</ConsentGate>);
    expect(m.div.firstElementChild!.hasAttribute("hidden")).toBe(false);
    expect(onBlocked).toHaveBeenCalledOnce();
  });
});
