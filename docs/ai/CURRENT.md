## 2026-12-03~04 블로그 기본 기능 보완 (dev)

- 공개 글이 늘어날 때도 끝까지 찾을 수 있도록 목록을 12개씩 표시한다. 검색어·카테고리·태그·발행 월·페이지·보기 방식이 주소에 남는다. 글에서 관련 글과 발행 순서의 이웃 글을 읽은 뒤 원래 목록으로 돌아갈 수 있다.
- 글과 보관함의 첫 HTML에 공개 내용을 담았다. 자바스크립트 없이도 글 읽기와 목록 검색·이동이 가능하다. 글 주소 복사, 공유 미리보기, 최신 글 20개의 RSS, 홈과 공개 글 전체의 사이트맵을 제공한다. 없는 글과 비공개 글에는 HTTP 404를 반환한다.
- 작성기는 PNG·JPEG·정적 WebP 이미지와 대체 텍스트를 지원한다. 비공개 전환을 확정하면 편집 내용이 초안에 저장되고 공개 글과 첨부 이미지 접근이 함께 닫힌다. 재발행하면 기존 글 주소를 사용한다. 이미지 저장용 마이그레이션은 `apps/server/migrations/003_post_images.sql`이다.
- 검증은 로컬 PostgreSQL 17.9, Nginx 1.29.4, Chromium에서 수행했다. 기존 공개 글 32개, 비공개 상태 3종, RSS 20개와 사이트맵 33개 주소를 확인했다. 별도 DB에서 공개 글 72개가 6페이지에 중복·누락 없이 표시됐고, 백업을 새 DB로 복원한 뒤 글의 상태와 이미지 바이트가 일치했다.
- 브라우저에서 검색·목록 복귀, 필터 목록 새로고침 시 중복 조회 0회, 이미지 초안→발행→비공개→같은 주소로 재발행을 확인했다. 320px와 390px에서 가로 넘침이 없었다. 화면 캡처는 로컬 `output/playwright/`에 `01-public-archive.png`와 `02-mobile-reader.png`로 저장했다.
- 서버 테스트 99개와 웹 테스트 43개, 타입 검사, 빌드, 린트, 포맷, 브랜치별 인증 계약, 개발·운영 Compose 구성 검사를 통과했다. React Router 패치 업데이트 후 운영 의존성 감사 결과는 취약점 0건이었다.
- 이번 변경의 대상 브랜치는 `dev`다. 운영 반영 시에는 기존 ARM64 이미지 검증 절차와 실제 SSO 연동 확인이 남아 있다. 기능과 사용법은 [README](../../README.md), 백업 범위는 [운영 문서](../OPERATIONS.md)에 정리했다.

---

## 2026-11-12 main/dev policy migration

- User-authorized scope: preserve the latest production main and migrate implementation/local execution to dev; do not publish or deploy this policy change to main.
- Current contract: main=sso, dev=local; other branches fail closed. CI validates both branches, and production publishing/deployment is main-only. Earlier dated tool-branch/dev-retirement notes below are historical, not current operating instructions.
- Preservation: all remote refs were saved in a verified Git bundle outside the repository before changes. Original worktrees and dirty/untracked files were not overwritten; staging uses a separate dev checkout. Dependabot proposals remain archived, not merged.
- Local verification: Canonical resolver matrix and main-local-run rejection passed; author/deployment contract 61 tests and server typecheck passed. The final deployment smoke fixture change passed its 3 deployment tests, Bash syntax, changed-test lint, formatting and diff checks.
- Validation and remote commit evidence are recorded outside Git under ~/.local/share/cks-main-dev-migration/2026-11-12/Blog/. Original-worktree checkout/retirement is coordinated separately after preservation checks.

---

# 현재 작업 — 라이브러리 성능·낭비 개선 (2026-11-12)

- 목표/범위: 실제 의존성 사용 경로를 조사하고 계산·다운로드 낭비와 발견된 결함을 개선한다. 2026-11-12 후속 요청으로 실제 브라우저 검증, 발견 문제 수정, 커밋·푸시·main 반영·운영 배포까지 승인받았다. dev/cursor와 다른 앱은 변경하지 않는다.
- 구현: `highlight.js/lib/common`으로 36개 문법만 로드하고, 언어 미지정·미지원 또는 16,384 UTF-16 코드 단위 초과 코드 블록은 HTML escape만 한다. 전체 언어 자동 판별을 제거했다. `marked`, `marked-highlight`, `sanitize-html`, `cheerio`는 유지한다.
- 구현: 발행 검증과 저장의 Markdown 렌더링을 2회에서 1회로 줄이고 DB 연결·행 잠금 전에 처리한다. `AuthorEditor`와 전용 CSS는 React lazy/Suspense로 글쓰기 진입 때 로드한다. 나란히↔미리보기 전환 시 중복 서버 요청을 제거하고 편집 내용 직렬화·날짜 formatter를 재사용한다. 사용하지 않는 `@fontsource/gowun-batang`을 제거했다.
- 발견된 결함: 반복 제목의 ID가 자연스러운 숫자 접미사 제목과 충돌하던 경우를 수정했다(예: `A`, `A`, `A-2`). 의존성 audit에서 high 1/moderate 1/low 1이 보고되어 `zod` 4.1.5→4.6.7, `sanitize-html` 2.17.7→2.18.2와 필요한 전이 의존성을 갱신했다. 이는 패키지 공지 기준이며 이 앱에서 실제 공격 가능성을 재현했다는 뜻은 아니다.
- 유지 결정: Framer Motion은 카테고리 layout 전환·크기 보정·exit/focus 계약에 사용되므로 전면 재구현의 회귀 위험이 크다. React/Router, Fastify/pg/Helmet, YAML/Zod/HTML 파서는 기존 역할을 유지한다. 아이콘은 정적 named import라 전체 아이콘을 브라우저로 보내는 경로가 없고, 미사용 글꼴 제거는 설치 공간 절감이다.
- 검증 완료: 보안 버전 갱신 후 서버 전체 85개(격리 PostgreSQL 17.9 통합 14개 포함), 웹 전체 31개, 서버/웹 타입 검사와 production 빌드, 제품 소스 ESLint(`.runtime/**` 제외), 변경 파일 Prettier, 인증 분기 계약, `git diff --check` 통과. 운영 의존성 `npm audit --omit=dev --audit-level=high` 취약점 0개. 발행 렌더링 1회, 미리보기와 공개 HTML 일치, 화면 배치 변경 시 요청 재사용, 지연 로딩 후 목록 복귀를 회귀 테스트로 확인했다.
- 검증 중 실패: 새 웹 테스트의 fake timer가 읽기 전용 requestAnimationFrame stub을 덮어쓰려던 오류는 setTimeout/clearTimeout만 모의 처리해 수정했다. 병렬 벤치마크/서버 테스트와 겹친 화면 전환 timeout은 CPU 작업을 분리한 전체 웹 재실행에서 해소됐다. 제품 테스트 기준·timeout은 완화하지 않았다.
- 환경: Node 22.23.2. macOS dataless 상태의 잠금 파일·설정·스크립트·정적 파일을 현재 HEAD `ebcd9b6b9729beba8c7096630e864fa425e85906`의 동일 Git blob SHA를 검증해 복원하고 `npm ci`로 의존성을 설치했다. 운영 DB/원본 콘텐츠는 변경하지 않는다. 테스트 PostgreSQL은 loopback 55487, 경로는 무시된 `.runtime/library-postgres-path`에 있다.
- 측정: baseline과 변경 후 Vite 빌드에서 초기 JS 474.03→457.27 kB(gzip 152.64→148.18), CSS 50.70→40.19 kB(gzip 12.73→10.88). 편집기 JS 18.51 kB/CSS 10.50 kB는 글쓰기 전용 청크다. 글꼴 제거로 브라우저 다운로드가 줄었다는 의미는 아니다(원래 import되지 않음).
- CPU 근거: Node 22.23.2/macOS, 언어 미지정 코드 10블록·9,428자, 예열 1회 후 5회 중앙값, 별도 프로세스에서 순차 실행. 기존 렌더러 182.546ms → 변경 렌더러 2.261ms(약 98.8% 감소). 양쪽은 동일한 갱신 후 의존성을 사용해 렌더러 변경 효과를 비교했다. 인위적인 표본이며 운영 지연시간을 보장하지 않는다. 기존 seed Markdown의 code token 168개 모두 언어 미지정인 것을 lexer로 확인했다. 전체 로드 문법은 192→36개다. 원본·측정 도구·출력은 무시된 `.runtime/library-*`에 있다.
- 근거 문서: [Highlight.js API](https://highlightjs.readthedocs.io/en/latest/api.html), [Zod 공지](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), [sanitize-html 공지](https://github.com/advisories/GHSA-374f-7chj-9948). 현재 소스 버전의 구현·타입과 함께 확인했다.
- 브라우저: production 빌드를 코덱스 내장 브라우저에서 실제 API와 격리 DB(`blog_library_browser`, loopback 55487)에 연결해 검증했다. 목록/타일, 분류 유지, 검색/Escape/포커스 복원, 편집기 청크 지연 로딩, 입력→미리보기→초안→발행→공개 글, 수정 초안의 비공개 유지, 미저장 이동 취소와 입력 보존을 확인했다. 미리보기/공개 HTML 완전 일치, 코드 색상/escape와 제목 ID 유일성 확인. 390px 상세 및 320px 편집기 가로 넘침 0px, 모바일 목차/Index 정상, console warn/error 0개. 제품 결함은 추가로 발견되지 않았다. 증빙은 `output/playwright/library-browser-{desktop,mobile}.jpg`, `library-browser-checks.json`에 있다.
- 릴리스: 원격 main/codex 기준 SHA는 모두 `ebcd9b6b9729beba8c7096630e864fa425e85906`, main/cursor 작업 트리 clean 확인. 검증된 변경을 codex에서 커밋하고 main으로 fast-forward한 뒤 기존 Validate→ARM64 image smoke→RPi 배포 흐름을 사용한다. 최종 SHA/Actions/운영 응답은 무시된 `.runtime/library-release-status.json`에 기록해 구현 기록과 구분한다.
- 상태: 로컬 구현·자동·브라우저 검증 완료, 커밋·배포 진행 단계. 기존 seed/DB의 저장된 HTML을 일괄 재생성하지 않았으며 렌더링 변경은 미리보기·새 발행·콘텐츠 가져오기에 적용된다. 운영 서버 부하 측정은 수행하지 않았다.

# 이전 작업 — Markdown 작성·발행

- 목표: 기존 UI에 Markdown 작성·미리보기, `.md` 가져오기·내보내기, 초안 저장·발행·기존 글 수정을 연결한다. Bonifacio 중앙 사용자 `cks`만 작성할 수 있어야 한다.
- 권한: 2026-10-20 후속 요청으로 Blog·Bonifacio 변경의 커밋·푸시·main 반영·운영 배포와 실제 `cks` 로그인 작성 검증이 승인되었다. 운영 호스트 설정은 사용자가 지정할 서버 Codex 작업으로 전달하는 방식도 승인되었다. 다른 앱·계정의 권한이나 데이터는 변경하지 않는다.
- 설계: 공개본 `posts`와 편집 중인 `post_drafts`를 분리한다. 편집한 글은 `editor_managed`로 표시해 seed 재실행이 덮어쓰지 않게 하고 `edit_version`으로 탭 간 충돌을 감지한다.
- 인증: 중앙 SSO의 검증된 Remote-User와 Blog 전용 edge secret을 함께 검사한다. 소유자와 일치하지 않으면 거부한다. 개발용 작성은 명시적 opt-in과 loopback에서만 허용한다.
- 상태: 2026-10-20 로컬 구현·검증 완료. `/blog/write`의 원문/나란히/미리보기, 제목·소개·분류·태그, `.md` 가져오기·내보내기, 초안 저장, 발행, 저장한 글 목록, 기존 Markdown 글 편집을 제공한다. HTML/text 원본과 격리된 글은 임의 변환하지 않는다. 파일의 `published` 값으로 자동 발행하지 않는다.
- 데이터 보존: `002_authoring.sql`과 `author-repository.ts`에서 초안/공개본을 분리하고, 행 잠금·버전 비교로 오래된 편집본을 409로 거절한다. `seed.ts`는 웹에서 저장한 글을 건너뛴다. 미저장 이동·뒤로 가기·새로고침 경고를 제공하며, 충돌·로그인 만료·통신 실패 후에도 입력을 유지하고 `.md`로 내보낼 수 있다. 비공개 본문은 브라우저 저장소에 복제하지 않는다.
- 관련 변경: Blog `codex` 작업 트리의 서버 작성/인증 모듈, 마이그레이션, 웹 에디터 및 라우터, Compose 구성과 문서. 별도 `/Users/cksmacbook/Desktop/Develop/Project/Bonifacio`에는 `ops/sso/` ACL·Nginx 작성 경로·Blog 전용 비밀 파일 공급 코드와 테스트를 추가했다. Bonifacio는 원격 main `1bd9355`의 새 커밋 15개를 보존해 통합했고, 해당 main 위의 작성 변경은 `2990047`에 있다. `dev`와 다른 작업 브랜치는 변경하지 않는다.
- 배포 전 호환 수정: 원격 Bonifacio의 실제 코드 계약은 v2(`user < admin < chief-admin`, 필수 `portfolio-v2`, 정렬된 앱 권한)였다. Blog의 이전 역할 검사를 v2로 교체하고 중앙 브로커의 작성 API 그룹 전달도 맞췄다. 계정 `cks`와 전용 비밀값 검사는 유지한다. 변경 후 인증 테스트 58개, DB 작성 통합 9개, 타입·관련 lint·포맷 검사 통과. Bonifacio 병합 후 Python 18개 중 17개 통과·Nginx 환경 의존 1개 skip, 브로커 테스트 5개 통과.
- 자동 검증: Node.js 22.23.2, 격리된 임시 PostgreSQL 17.9에서 서버 전체 60개 통과 후 실제 작성 경로의 권한 경계 테스트를 추가하고 작성 통합 9개를 다시 통과했다(현재 서버 테스트 총 61개). 웹 29개, 서버/웹 타입 검사와 production 빌드, 인증 분기 계약, 운영 의존성 audit(취약점 0개)을 통과했다. Bonifacio Python 계약 테스트 14개 중 13개 통과, Nginx 실행 테스트 1개는 로컬 Nginx/Docker 부재로 건너뛰었다. YAML 구성 의미 검사도 통과했다.
- 정적 검사: 최종 Prettier·`git diff --check` 통과. `npm run lint`는 이전 디자인 작업의 Git 제외 `.runtime/*.js` 임시 스크립트에서 49개 오류가 발생했다. 제품 소스와 설정은 `npx eslint . --ignore-pattern '.runtime/**'`로 통과했으며, 기존 임시 파일이나 ESLint 규칙은 변경하지 않았다.
- 브라우저 검증: 코덱스 내장 브라우저에서 작성→미리보기→초안 저장→발행→기존 글 수정 초안 저장, `.md` 가져오기·내보내기 원문 일치, 뒤로 가기 취소/확인과 입력 보존을 확인했다. 1280px·390px 화면과 320px 가로 넘침 0px를 확인했다. 결과 화면은 `output/playwright/markdown-editor-{desktop,mobile}.png`에 있다.
- 로컬 미리보기: 아래 이전 작업의 fixture API 대신 실제 개발 서버/API와 격리 DB를 사용한다. `http://127.0.0.1:5176/blog/write`를 열어 두었다. `BLOG_LOCAL_AUTHOR=true`, API 9176·웹 5176은 loopback 전용이며 운영 로그인 검증을 대체하지 않는다. 임시 PostgreSQL은 127.0.0.1:55476, 개발 DB `blog_author_preview`이고 데이터 디렉터리 경로는 무시된 `.runtime/editor-postgres-path`에 기록했다. 작성한 예시 2개는 검증용이다.
- 운영 진행: main CI·이미지 배포와 호스트 설정 연결을 진행한다. Mac의 공개 SSH 연결은 거절되며 같은 서버의 내부 주소에서도 현재 키로 관리 로그인이 되지 않았다. 사용자가 서버 Codex 전달 방식을 선택했으므로 대상 작업을 받은 뒤 호스트 설정을 전달한다. 사용자는 코덱스 브라우저에서 `cks` 로그인 완료를 알렸다. 실제 작성 성공은 배포 후 별도 확인해야 한다.
- 배포 중 발견·수정: Bonifacio `2990047`은 Actions `39437766370`에서 운영 배포 성공. Blog `ffaf36c`의 main 검증은 성공했으나 이미지 실행 검사 `39437959768`에서 `js-yaml` 누락으로 배포 전 중단되었다. npm은 해당 버전을 서버 workspace의 `node_modules`에 설치하지만 Dockerfile은 루트 의존성만 복사한 것이 원인이다. 서버 전용 운영 의존성도 최종 이미지에 복사하도록 보완했다. 기존 운영 Blog는 이 실패로 변경되지 않았다.
- 패키징 수정 검증: 임시 디렉터리에 잠금 파일 그대로 운영 의존성만 설치하고 수정된 이미지의 복사 구조를 재현했다. 운영 의존성 10개 모두 import 성공, `js-yaml` 5.5.0 및 Markdown 메타데이터 파싱 확인. 배포 계약 테스트 3개·문서 포맷·diff 검사 통과. 실제 ARM64 이미지 실행 검사는 수정 커밋의 CI가 수행한다.
- 다음 행동: 두 저장소 main을 푸시하고 CI 결과를 확인한다. 서버 작업은 Blog 전용 비밀값 공급, SSO ACL·Nginx 경로, 마이그레이션·백업을 실제 환경에서 검증한다. 절차는 `docs/AUTHOR_AUTH.md`, 데이터 백업과 이전 이미지 롤백 제한은 `docs/OPERATIONS.md`를 따른다. 최종 배포 SHA·Actions 결과·실제 작성 검증은 무시된 `.runtime/authoring-release-status.json`에 기록해 소스 구현과 구분한다.

# 이전 작업 — Bonifacio Notes 디자인 전환

- 날짜: 2026-10-20 KST
- 배포 실패 조치: 디자인 병합 커밋 `fa260a8`은 원격 codex/main에 반영됐으나 Validate `39369985773`의 운영 의존성 audit에서 높음 4개·보통 1개가 보고되어 배포 `39370179703`이 건너뛰어졌다. 사용자 후속 요청으로 실패 수정부터 main 운영 배포 완료까지 승인받았다.
- 의존성 수정: Fastify `5.12.7`, js-yaml `5.5.0`으로 고정 버전을 올리고 잠금 파일의 fast-uri `3.1.9`/`4.2.3`, source-map-js `1.2.2`, undici `7.30.1`을 갱신했다. js-yaml이 요구하는 argparse `3.0.3`도 함께 잠겼다. 자동 검증·배포 조건과 기존 디자인은 유지한다.
- 수정 후 로컬 검증: CI와 같은 Node.js `22.23.2`에서 운영 의존성 audit 0개, 서버 타입 검사·변경 manifest 포맷 검사 통과. 별도 loopback 포트의 임시 PostgreSQL에서 서버 테스트 15개(콘텐츠 7개, DB/API 통합 5개, 배포 계약 3개) 통과 후 임시 서버를 종료했다. 전체 테스트·빌드·ARM64 image 검증은 main CI가 수행한다.
- 배포 완료 판정: 원격 main/codex SHA 일치, 해당 SHA의 Validate·RPi 배포 성공, 공개 웹/API 응답을 확인한다. 실행 중·완료 후의 실제 관측값은 이 worktree의 `.runtime/release-status.json`에 기록하며, 원격 근거는 [검증 실행 목록](https://github.com/facio313/Blog/actions/workflows/ci.yml)과 [배포 실행 목록](https://github.com/facio313/Blog/actions/workflows/deploy.yml)이다. 이 문서의 구현 완료 기록만으로 운영 배포를 완료로 판단하지 않는다.
- 목표: 카테고리가 올라갈 때 글자도 자연스럽게 커지고 이전 항목은 작아지며 내려가게 한다. 카테고리 목록에서 글을 열 때 활성 항목이 아래로 내려갔다 다시 올라오는 현상을 없앤다. 기존 공통 컴포넌트, All notes의 `collection.`, 자동 화면 이동 제거, 소개 접힘 조건, 타일 디자인·모션을 유지한다.
- 완료 조건: 홈, 목록/타일, 글 상세, 검색, 모바일 인덱스가 일관되게 동작하고 프런트엔드 테스트·빌드 및 대표 화면 검증을 통과한다.
- 제약: 기존 공개 콘텐츠/API 계약·본문 sanitizer 유지. 2026-10-20 후속 요청으로 이번 디자인 변경의 커밋·푸시와 main 반영을 승인받았다. 운영 DB 직접 변경은 범위 밖이다. main에 먼저 들어간 Bonifacio 복귀 링크와 배포 설정을 보존하며 dev·cursor 브랜치는 변경하지 않는다.
- 구현: 기본 타일, `view=list`로 목록 선택(기존 `view=tiles` 호환). 가로로 이어지는 대형 제목, read/explore/search 세로 메뉴, 큰 분류·글 제목·검색 제목, 왼쪽 축 회전 및 시간차 진입. 표시용 글꼴은 Segoe UI Light/Helvetica Neue 계열, 타일은 기존 Manrope. 타일 전용 CSS 40개 블록과 PostList 마크업·모션은 보존했다. 관련 파일은 `apps/web/src/App.tsx`, `styles.css`, `App.test.tsx`, `main.tsx`.
- 소개와 경로: HomeIntro를 공통 제목 아래에 유지하며 0.72초 동안 높이(auto↔0)와 세로 위치(0%↔-100%)를 함께 전환한다. 접히는 즉시 inert·aria-hidden을 적용하고 동작 줄이기에서는 즉시 전환한다. 홈 카테고리는 `/?category=…`로 필터링하며 소개 영역을 유지하고, 게시글·읽기 목록에서는 `/notes?category=…`로 이동하며 접힘을 유지한다. All notes는 보기 방식을 유지하며 홈 `/`으로 돌아와 소개를 펼친다. 글↔목록에서는 공통 제목과 카테고리 메뉴 DOM을 유지한다.
- 최신 후속 수정: 홈과 읽기 화면 모두 CategoryLinks의 2행 grid와 위치 애니메이션을 사용한다. All notes에서는 윗줄에 `collection.`이 표시된다. 다른 분류를 누르면 같은 링크 DOM이 원래 자리에서 윗줄로 올라가고 이전 선택은 아랫줄로 돌아간다(0.55초). 홈의 별도 분류 제목은 제거했다. 모바일 메뉴만 세로 메뉴 배치를 유지한다. PanoramaHeading은 `s`의 절반과 점이 남도록 이동 거리를 측정하며 문구 순서와 기존 슬라이드를 유지한다.
- 글자 크기와 글 진입 보완: 링크의 위치 애니메이션 안에서 이름의 크기도 같은 0.55초 감속 곡선으로 전환한다. 건수는 크기를 유지하며 위치만 이동하고 동작 줄이기를 따른다. 글 진입 시 API 응답까지 활성 카테고리가 undefined가 되던 것이 왕복 모션의 원인이었다. 목록·타일·관련 글·검색 링크에서 이미 알려진 `post.category`를 라우터 state로 전달하고, 상세 응답을 받은 뒤에는 서버의 카테고리를 사용한다.
- 화면 위치: 카테고리 링크와 All notes에 `preserveScroll`을 전달하고 카테고리 선택 시 자동 세로·가로 스크롤을 제거했다. 목록 조회 중에는 직전 결과 높이를 유지해 로딩 순간의 화면 높이 축소를 막는다. 명시적인 read/explore 앵커와 일반 게시글 진입의 이동, 검색·모바일 메뉴의 키보드 포커스 복원은 유지한다.
- 공통 컴포넌트 정리: 홈·읽기 화면·모바일 메뉴는 원래도 CategoryLinks를 공유했다. 재사용 경계를 명확히 하도록 `apps/web/src/CategoryLinks.tsx`로 분리하고 호출부의 className/promoteActive 조합을 `variant="index" | "reading" | "menu"`로 통합했다. 활성 상태·건수·이동·모션과 All notes의 링크 마크업을 한곳에서 관리한다. URL 생성은 `navigation.ts`, 공통 감속 곡선은 `motion.ts`를 공유한다. 기존 표시와 동작은 유지하며 Vitest 17개, TypeScript/Vite 빌드, 변경 파일 ESLint를 다시 통과했다.
- 상태: 글자 크기 전환과 글 진입 시 선택 상태 유지 구현·검증 완료. 최종 Vitest 18개, TypeScript/Vite 빌드, 변경 TSX ESLint·Prettier 통과. 상세 응답을 지연한 회귀 테스트에서 글 진입 직후·로딩 중·응답 후 동일한 링크가 계속 활성화되어 있음을 확인한다. 코덱스 브라우저의 1280px 및 390px에서 새 글자의 점진적 확대와 이전 글자의 축소를 측정했다. Homebrew→DesignPattern→Front Controller의 글 전환 표본 모두 DesignPattern 활성 상태·크기를 유지했다. console error/warn 0, 모바일 가로 넘침 0px. CSS와 타일 모션은 변경하지 않았으며 PostList에는 라우터 state 전달만 추가했다.
- main 통합: 디자인 커밋 `b8e2a1e`에 원격 main `055768f`를 병합했다. App.tsx/styles.css의 충돌은 새 헤더에 Bonifacio 복귀 링크를 유지하는 방식으로 해결했다. 모바일에서는 화살표를 표시하며 접근성 이름과 44px 클릭 영역을 유지한다. main의 배포 키 검증·컨테이너 자원 제한도 그대로 포함했다. 병합 결과의 프런트엔드 테스트 18개, TypeScript, 변경 TS ESLint 통과. 1280/320px 헤더의 링크·검색·Index가 겹치지 않으며 가로 넘침 0px를 확인했다. 최종 전체 빌드·통합 검증은 main CI가 수행한다.
- 검증: 최종 Vitest 17개, TypeScript/Vite 빌드, 변경 TSX ESLint·포맷 통과. 코덱스 브라우저에서 Front Controller→Git 8개 타일, 목록 전환→DesignPattern 6개→글 열기→뒤로 가기→새로고침의 상태 유지 확인. 글→목록 전환 전후 제목/메뉴 좌표 동일. 모바일 메뉴에서 Java 12개 탐색 및 390px 목록/타일 시각 확인, 320px 넘침 0px. console error/warn 0. 타일 CSS 40개 블록 동일, PostList는 링크의 view 전달만 추가. Nginx SPA fallback은 기존 설정으로 새 경로 지원. 상세는 `docs/RESPONSIVE_QA.md`.
- 로컬 미리보기: `.runtime/design-preview.mjs`는 seed의 `published` 32개만 읽는 임시 API(127.0.0.1:9176). 사용자 요청으로 API와 Vite(127.0.0.1:5176)를 다시 실행하고 유지 중이다. `http://127.0.0.1:5176/blog/`를 코덱스 내장 브라우저에 열어 홈과 32개 글의 표시를 확인했다. 운영 DB 연결 없음. 임시 API는 제품 코드에 포함하지 않는다.
- 브라우저 선호: 앞으로 이 프로젝트의 브라우저 확인과 미리보기는 코덱스 내장 브라우저를 사용한다(2026-10-20 사용자 요청).
- 이전에 해결한 문제: `/blog` 홈 링크 새로고침 시 Vite 기본 경로 안내가 뜨던 현상(라우터 basename을 Vite BASE_URL과 일치). 목록용 hover 색상이 코럴 타일 제목을 배경색과 같게 만들던 현상(목록에만 색상 효과 적용, 타일 화살표 이동 유지). 회전 종료 전 고정 타이머가 실행되어 포커스가 body에 남던 현상(`onExitComplete` 다음 프레임에 복귀). 직접 hash 접근과 reduced-motion 처리는 유지한다.
- 환경: 기존 node_modules의 macOS dataless 파일 때문에 검증이 정지되어 실행을 종료하고 `npm ci --no-audit --no-fund`로 잠금 버전 그대로 다시 설치했다. 테스트용 jsdom의 누락된 scrollIntoView API는 setup stub으로 보완했다.
- 결과물: 최신 `output/playwright/category-scale-{article,mobile}.jpg`, `category-scale-checks.json`. 이전 자동 화면 이동 제거는 `unified-category-*`의 `mobileNative*`에 실제 좌표 클릭 결과로 기록했다. 제목 부분 노출은 `category-lift-*`, 소개 접힘은 `hero-slide-*`, 이전 목록 화면은 `reading-collection-*`에 기록했다. `panorama-slide-*`는 제목 끝 글자를 남기기 전 단계이며 `article-motion-primary-*`는 문구 순서를 바꿨던 과거 단계다.
- 소스 구현·화면 검증 완료. Git 반영 대상은 현재 codex 작업 브랜치와 main이며 최종 반영 여부는 해당 원격 ref와 GitHub Actions 실행 결과로 확인한다. 기존 main 자동 검증·배포 흐름을 사용한다. 서버가 종료된 경우 별도 터미널에서 `node .runtime/design-preview.mjs`와 `npm run dev --workspace @bonifacio/blog-web -- --host 127.0.0.1`로 다시 실행한다. 이 fixture는 운영 API/DB 통합 검증을 대체하지 않는다.
