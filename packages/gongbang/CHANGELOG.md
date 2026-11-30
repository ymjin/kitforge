# @ymjin/gongbang

## 0.2.0

### Minor Changes

- cc7143c: agent: `createGongbang({ messages })` sets the response wording per error code — for guard errors (401 · 403 · 429 · 503), `mapError` results without a message, and 500. Messages a handler passes to `GongbangError` are kept. Defaults are unchanged.

### Patch Changes

- Updated dependencies [cc7143c]
  - @ymjin/core@0.2.0

## 0.1.0

### Minor Changes

- 5e229cd: `@ymjin/gongbang` 첫 릴리스입니다. 관리 콘솔과 서비스 사이의 관리 API 연동 규격을 담았습니다.

  - `agent`
    - 조회 키와 수정 키로 범위를 나누는 가드(`gongbangRoute`, `gongbangGuard`, `createGongbang`). 기본은 엄격이고 `writeCanRead` 옵션이 있습니다.
    - 키는 32자 이상만 받고 교체용 `_NEXT` 키를 지원합니다. 서버에 키가 없으면 503 `NOT_CONFIGURED`입니다.
    - 응답 봉투, `GongbangError`, 레이트 리밋 기본 적용, 표준 엔드포인트 팩토리(`health`, `summary`, `users`(이메일 가림), `push-history`)
  - `lambda`: API Gateway REST v1과 HTTP v2 어댑터
  - `client`: 실패 사유와 문구, 콘솔 HTTP 코드 매핑을 담은 콘솔용 클라이언트
  - `contract`: 배포된 서비스를 대상으로 돌리는 계약 테스트

### Patch Changes

- Updated dependencies [09a0a27]
  - @ymjin/core@0.1.0
