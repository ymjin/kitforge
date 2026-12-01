# @ymjin/account

## 0.3.0

### Minor Changes

- dfd5e66: react: `LegalDocument` takes `noticeAs="p"` to wrap the notice in a `<p>` instead of the default `<div>`. Defaults are unchanged.

## 0.2.0

### Minor Changes

- cc7143c: react: `LegalDocument` takes `classNames.effectiveTodo` for the 「확인 필요」 inside the effective-date line (falls back to `todo`), and `sectionIds={false}` to leave `id` off each `section`. Defaults are unchanged.

## 0.1.0

### Minor Changes

- 99eb9da: `@ymjin/account` 첫 릴리스입니다. 인증 방식과 상관없이 쓰는 계정 흐름을 담았습니다.

  - `legal`: 약관·처리방침 문서 모델(`LegalDoc`, 정해지지 않은 칸은 `todo`), `todoCount`, `legalText`(옮기기 전후 문구 비교용), `legalDocFromSections`
  - `consent`: 동의 상태 판정(`loading`·`missing`·`outdated`·`granted`), 게이트 동작, 열린 경로 판정
  - `withdrawal`: 탈퇴 유예 상태기계(기본 7일, 재신청해도 예정일 유지), 철회 가능 판정, 배치 기준과 대상별 실패를 격리하는 실행기, `WithdrawalPendingError`
  - `notice`: 닫은 공지 기억(키·값 저장소 주입, 예전 단건 키 흡수, 깨진 저장값 허용)
  - `react`: `LegalDocument`, `ConsentGate`
