# @ymjin/account

인증 방식과 상관없이 쓸 수 있는 **계정 흐름**을 담았습니다. 약관 문서 모델과 렌더러, 동의 게이트, 탈퇴 유예 상태기계, 공지 닫기 기억입니다.

- 저장(DB, 로컬 저장소)은 서비스가 맡습니다. 키트는 판정과 계산만 합니다.
- React 컴포넌트는 `@ymjin/account/react`에 있습니다. react는 선택 peer입니다.

```bash
npm i @ymjin/account
```

| 서브패스 | 내용 |
|---|---|
| `@ymjin/account/legal` | `LegalDoc`·`LegalSection`·`LegalBlock` 타입, `todoCount`, `legalText`, `legalDocFromSections` |
| `@ymjin/account/consent` | `consentStatus`, `consentGateAction`, `isOpenPath` |
| `@ymjin/account/withdrawal` | `withdrawalState`, `requestWithdrawal`, `canCancelWithdrawal`, `withdrawalDueCutoff`, `processDueWithdrawals`, `WithdrawalPendingError`, `sameIdSet` |
| `@ymjin/account/notice` | `createNoticeDismissals`, `parseIdList` |
| `@ymjin/account/react` | `LegalDocument`, `ConsentGate` |

## legal: 약관과 처리방침

```ts
import type { LegalDoc } from "@ymjin/account/legal";

export const TERMS: LegalDoc = {
  version: "1.0",
  effectiveDate: { todo: "시행일 — 법률 검토 뒤 정함" },   // 정해지지 않은 값은 지어내지 않고 todo로 둡니다
  sections: [{ id: "service", title: "제1조 서비스", blocks: ["본문", { list: ["항목"] }, { todo: "문의처" }] }],
};
```

- `todoCount(doc)`: 남은 「확인 필요」 칸 수입니다. 배포 전 점검이나 테스트에 씁니다.
- `legalText(doc)`: 문서를 평문으로 펼칩니다. 법적 문서를 다른 곳으로 옮길 때 **옮기기 전후 문구가 같은지** 비교하는 데 씁니다.
- `legalDocFromSections(sections, { version, effectiveDate })`: `{ title, body: string[] }[]` 모양의 본문을 `LegalDoc`으로 바꿉니다.

```tsx
import { LegalDocument } from "@ymjin/account/react";
<LegalDocument doc={TERMS} notice="초안입니다" classNames={{ title: "font-bold", todo: "text-accent" }} testId="screen-TERMS" />
```

- `classNames.effectiveTodo`: 시행일 줄 안의 「확인 필요」만 따로 꾸밉니다(없으면 `todo`를 씁니다).
- `noticeAs="p"`: 안내(`notice`)를 `div` 대신 `p`로 감쌉니다(기본 `div`).
- `sectionIds={false}`: `section`에 `id`를 붙이지 않습니다(기본은 붙임 — 조 번호 링크용).

## consent: 동의 게이트

```tsx
import { consentStatus, isOpenPath } from "@ymjin/account/consent";
import { ConsentGate } from "@ymjin/account/react";

const status = consentStatus(record, "2026-11");        // loading · missing · outdated · granted
<ConsentGate status={status} open={isOpenPath(pathname, ["/welcome", "/auth", "/privacy"])} onBlocked={() => router.replace("/welcome")}>
  {children}
</ConsentGate>
```

- 동의 기록을 읽는 중(`undefined`)이거나 다른 화면으로 보내는 중에는 내용을 `hidden`으로 숨깁니다. `null`을 돌려주지 않는 이유는, 프레임워크가 화면을 미리 렌더할 때 그 화면이 빠지기 때문입니다.
- `requiredVersion`을 주면 예전 버전에 동의한 사용자를 다시 동의 화면으로 보냅니다(`outdated`).

## withdrawal: 탈퇴 유예

저장소에는 `requestedAt` 시각 하나만 둡니다. `null`이면 정상 계정입니다.

```ts
import { requestWithdrawal, canCancelWithdrawal, withdrawalDueCutoff, processDueWithdrawals, WithdrawalPendingError, withdrawalState } from "@ymjin/account/withdrawal";

// 신청 — 이미 신청한 계정이면 처음 시각을 유지합니다. 다시 눌러도 예정일이 밀리지 않습니다.
const r = requestWithdrawal(user.withdrawalRequestedAt);
if (!r.alreadyRequested) await db.user.update({ withdrawalRequestedAt: r.requestedAt });

// 로그인할 때
const s = withdrawalState(user.withdrawalRequestedAt);
if (s.status === "pending") throw new WithdrawalPendingError(s.scheduledDeletionAt.toISOString());

// 철회
if (canCancelWithdrawal(user.withdrawalRequestedAt).ok) await db.user.update({ withdrawalRequestedAt: null });

// 하루 한 번 실행하는 배치 — 대상마다 따로 지웁니다. 하나가 실패해도 나머지는 계속합니다.
const due = await db.user.findMany({ where: { withdrawalRequestedAt: { lte: withdrawalDueCutoff() } } });
await processDueWithdrawals(due.map((u) => u.id), deleteUserPermanently);
```

유예 기간 기본값은 7일입니다. 바꾸려면 모든 함수의 마지막 인자로 `graceMs`를 넘깁니다.

## notice: 닫은 공지 기억

```ts
import { createNoticeDismissals } from "@ymjin/account/notice";
const dismissals = createNoticeDismissals({ store: localStorage, legacyKey: "dismissedNoticeId" });
const visible = dismissals.filter(notices, await dismissals.get());
await dismissals.dismiss(visible.map((n) => n.id));
```

- id를 배열로 저장하고, 닫을 때마다 기존 목록에 **더합니다.**
- 저장값이 깨져 있으면 빈 목록으로 봅니다. 공지가 하나 더 보이는 편이 화면이 막히는 것보다 낫기 때문입니다.
- `store`는 `getItem`과 `setItem`만 있으면 동기든 비동기든 받습니다(localStorage, AsyncStorage 등).
