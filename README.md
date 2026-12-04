# Bonifacio Notes

Bonifacio의 중계 역할을 건드리지 않고 독립적으로 실행되는 데이터베이스 기반 기술 블로그다. 공개 주소는 `https://bonifacio.work/blog/`, API namespace는 `/blog/api/`이며, `main` 검증이 끝난 정확한 commit SHA의 두 Docker image만 Raspberry Pi 5에 배포하도록 구성되어 있다.

현재 원본 `_posts` 195개를 안전하게 감사·분류한 결과, 121개가 PostgreSQL seed bundle에 보존되고 그중 명시적으로 공개 가능하며 보안 검사를 통과한 Markdown 32개만 웹과 API에 나타난다. 원본 폴더는 읽기 전용 입력으로 취급하며 이 저장소의 작업은 원본을 수정하지 않는다.

## 완성된 구성

```mermaid
flowchart LR
  Visitor[Browser] --> Edge[Bonifacio host TLS / edge]
  Edge -->|/blog/* :5176| Web[React SPA + Nginx]
  Web -->|글 목록 · 상세 · RSS · 사이트맵 · API| API[Fastify / Node.js :9176]
  API --> DB[(PostgreSQL / cksDB)]
  Posts[Read-only _posts] --> Importer[Deterministic importer]
  Policy[Import policy + redaction] --> Importer
  Importer --> Bundle[Versioned seed bundle]
  Bundle --> API
```

- `apps/web`: React 19, React Router, Framer Motion, Vite, 로컬 Fontsource 폰트
- `apps/server`: Node.js 22, Fastify 5, PostgreSQL, Zod, Marked, sanitize-html
- `content/seed/posts.json`: 재현 가능한 DB seed bundle
- `apps/server/migrations`: advisory lock을 사용하는 순차 PostgreSQL migration
- `apps/web/nginx.conf`: `/blog/` SPA와 `/blog/api/` reverse proxy
- `.github/workflows`: Validate 성공 SHA만 ARM64 image로 빌드·smoke·publish·배포 요청

## 사용자 경험

홈은 Zune HD의 큰 활자와 방향성 있는 모션을 출발점으로, Bonifacio의 `notes. / in motion` 콘셉트로 재구성했다. 가로로 이어지는 큰 제목, `read / explore / search` 세로 메뉴, 먹색·코럴·민트 팔레트를 쓴다. 기본은 Windows 10 Mobile을 참고한 크기별 타일 보기이며 글자 목록으로 전환할 수 있다. 기기 화면이나 브랜드를 그대로 복제하지 않는다.

- 최신 글부터 12개씩 표시하는 목록. 카테고리, 글에 붙은 태그, 발행 월(한국 시간)을 선택하고 다음·이전 페이지로 이동할 수 있다. 예를 들어 `/blog/notes?month=2022-12&view=list&page=2`를 열면 해당 목록의 두 번째 페이지가 열린다.
- 기본 타일 보기, `view=list`로 공유·복원되는 글자 목록, 분류 변경 시 보기 유지(기존 `view=tiles` 주소도 지원)
- `/` 키 또는 Search 버튼으로 검색하면 제목·소개·요약·카테고리·태그·본문에서 일치하는 글을 최근순으로 최대 6개 보여 준다. Enter 또는 `전체 결과 보기`로 전체 검색 결과를 열 수 있다. 검색어와 필터, 페이지가 주소에 남아 새로고침하거나 공유해도 같은 조건으로 열린다.
- 정제한 본문, 코드 구문 강조와 읽기 진행률. 글 끝에서 같은 분류의 관련 글이나 전체 발행 순서의 이전·다음 글을 열고, 읽던 목록 조건으로 돌아갈 수 있다.
- sticky 목차와 모바일 native disclosure 목차
- 모바일 전체 화면 Index, 터치 크기 보장, 키보드 Escape 종료
- 왼쪽 축으로 펼쳐지는 활자·검색 전환, 순차 타일 진입, 눌림 피드백, 첫 진입 시 한 번만 펼쳐지는 파형
- `prefers-reduced-motion`에서 이동·회전·반복 모션 제거
- 자바스크립트를 끄면 홈의 글 목록 링크로 들어가 공개 글을 검색하고, 분류·태그·발행 월 링크와 이전·다음 페이지를 이용할 수 있다.
- 글의 `글 주소 복사`로 대표 주소를 공유할 수 있다. 글을 직접 열면 최초 HTML에 제목·본문·설명과 공유 미리보기 정보가 담겨, 자바스크립트 없이도 본문을 읽을 수 있다. 미리보기 카드는 블로그 대표 이미지를 사용한다.
- 하단 `RSS 구독`에서 최신 공개 글 20개의 제목·소개·주소를 구독할 수 있다. `/blog/sitemap.xml`에는 홈과 모든 공개 글의 대표 주소가 담긴다.
- `/blog/write` Markdown 작업실: `.md` 가져오기·내보내기, 게시글과 같은 렌더러의 미리보기, 초안 저장·발행·기존 글 수정
- Bonifacio 중앙 사용자 `cks` 전용 작성 권한, 다른 탭과의 저장 충돌 감지

조사 근거와 독자적 변형의 경계는 [디자인 조사 문서](docs/DESIGN_RESEARCH.md)에, 실제 viewport·콘텐츠 순회 결과와 재검증 계약은 [반응형 QA 기록](docs/RESPONSIVE_QA.md)에 기록했다.

## 로컬 실행

Node.js `22.23+`와 PostgreSQL이 필요하다.

```sh
npm ci
createdb bonifacio_blog_dev
npm run content:bundle -- --source /absolute/path/to/_posts
npm run dev
```

기본 주소는 다음과 같다.

- Web: `http://127.0.0.1:5176/blog/`
- API: `http://127.0.0.1:9176/blog/api/`
- API health: `http://127.0.0.1:9176/blog/api/health`

PostgreSQL 접속값이나 포트를 바꾸려면 `.env.example`을 참고해 shell environment로 제공한다. 실제 비밀번호가 들어간 `.env`는 commit하지 않는다.

글 목록과 상세의 첫 HTML을 만들 때 서버는 `BLOG_WEB_SHELL_URL`에서 웹 앱의 `index.html`을 읽는다. 기본값은 `http://127.0.0.1:5176/blog/index.html`이며 Vite 포트를 바꾸면 이 주소도 맞춘다. 개발·운영 Compose는 컨테이너 내부 주소 `http://blogWeb:8080/blog/index.html`을 쓴다. 독자에게 공유할 대표 주소는 별도의 `BLOG_PUBLIC_BASE_URL`로 정한다.

Docker가 있는 ARM64 환경에서는 branch별 인증 계약을 resolver가 설정한 상태로 로컬 stack을 띄울 수 있다.

```sh
scripts/portfolio-auth-mode.sh exec -- docker compose up --build
```

## 콘텐츠 가져오기와 공개 정책

가져오기는 명시적 allow-to-publish 정책이다.

| 상태          | 수량 | 공개 API  | 의미                                                 |
| ------------- | ---: | :-------: | ---------------------------------------------------- |
| `published`   |   32 |    예     | 유효한 frontmatter의 `published: true` 안전 Markdown |
| `review`      |   80 |  아니오   | frontmatter 없음/오류, HTML/text, 수동 보안 검토     |
| `draft`       |    8 |  아니오   | 명시적인 `published: false`                          |
| `quarantined` |    1 |  아니오   | 실제 자격증명 형태가 발견되어 강제 격리된 글         |
| skipped       |   74 | 해당 없음 | 빈 파일, 렌더 불가 파일, PDF/SQL/CSV 등의 보조 자료  |

```sh
npm run content:bundle -- --source /Users/cksmacbook/Desktop/Develop/Project/_posts
```

가져오기는 경로 순서, Unicode NFD/NFC, slug 충돌, `Asia/Seoul` 날짜, 손상 frontmatter를 결정적으로 처리한다. raw HTML은 Markdown에서 실행되지 않으며 standalone HTML은 script/form 등을 제거한 뒤에도 review 상태에만 둔다. 자격증명 패턴은 DB에 쓰기 전에 `[REDACTED BY IMPORTER]`로 바뀐다.

상세한 감사 결과와 편집자가 글을 공개 상태로 옮길 때의 절차는 [콘텐츠 가져오기 문서](docs/CONTENT_IMPORT.md)를 따른다.

> 중요: 원본 `Web/ㅁ http vs https.md`에서 실제 ngrok authtoken 형태의 값이 발견되었다. 이 저장소의 bundle에는 값이 남지 않지만, 해당 자격증명은 제공자 측에서 폐기·회전하고 원본·backup·cache도 별도로 점검해야 한다.

## API

공개 API는 읽기 전용이다. draft/review/quarantined row와 발행 전 수정본은 공개 목록·검색·상세 모두에서 제외된다.

| Method | Path                    | 설명                                                                                 |
| ------ | ----------------------- | ------------------------------------------------------------------------------------ |
| GET    | `/blog/api/health`      | PostgreSQL까지 포함한 readiness                                                      |
| GET    | `/blog/api/meta`        | 공개 글·카테고리 통계와 발행 월별 건수                                               |
| GET    | `/blog/api/posts`       | `q`, `category`, `tag`, `month`(`YYYY-MM`), `page`, `limit`(1~50, 기본 12) 목록 검색 |
| GET    | `/blog/api/posts/:slug` | 정제한 본문, 같은 분류의 관련 글, 발행 순서의 이전·다음 글                           |
| GET    | `/blog/api/images/:id`  | 현재 공개본에서 사용하는 본문 이미지                                                 |
| GET    | `/blog/feed.xml`        | 최신 공개 글 20개를 제공하는 RSS 피드                                                |
| GET    | `/blog/sitemap.xml`     | 홈과 공개 글 전체의 XML 사이트맵                                                     |

작성 API `/blog/api/author/*`는 Bonifacio edge SSO의 검증된 사용자 `cks`와 Blog 전용 edge secret을 모두 확인한다. 저장·미리보기·파일 변환 요청에는 같은 출처 확인과 CSRF 토큰(다른 웹사이트의 대리 요청을 막는 값) 검증도 적용한다. 별도 비밀번호나 로그인 세션은 만들지 않는다. 운영 인증 설정이 없으면 작성 API는 닫힌 상태로 유지된다. 연결 설정과 활성화 절차는 [작성자 인증 문서](docs/AUTHOR_AUTH.md)를 따른다.

### Markdown 작성

1. 헤더의 `Write`에서 작업실로 이동해 Bonifacio 계정으로 로그인한다.
2. 새 글을 작성하거나 `.md` 파일을 불러온다. 제목·설명·카테고리·태그와 Markdown 본문을 편집하고 미리보기로 확인한다.
3. `초안 저장`은 비공개 수정본을 DB에 저장한다. 이미 발행한 글을 편집해도 기존 공개본은 유지된다.
4. `발행`을 누르면 현재 편집 내용을 공개본에 반영한다. 기존 글의 주소와 최초 발행 시각은 유지된다.
5. `비공개로 전환`을 누르고 확인하면 현재 입력을 초안으로 저장하고 글을 공개 목록·검색·RSS·사이트맵에서 내린다. 독자가 기존 주소를 열면 404가 표시된다. 작업실에서 다시 발행하면 같은 주소와 최초 발행 시각이 복원된다.
6. 작업실의 글 목록에서 초안을 다시 열거나, 공개 글의 수정 링크로 기존 글을 편집한다. 내보내기는 저장 전 내용을 포함한 `.md` 파일을 만든다.

파일은 UTF-8 `.md`/`.MD`, 본문은 최대 512 KiB다. 파일 앞의 YAML metadata에서 `title`, `description`, `category` 또는 `categories`, `tags`를 읽으며 본문은 그대로 보존한다. 파일의 `published`, `date`, `slug`는 자동 발행이나 기존 글의 주소 변경에 사용하지 않는다. 내보낸 파일은 `published: false`로 표시한다.

**본문 이미지.** `본문에 이미지 넣기`에서 파일과 이미지 설명을 입력하고 `이미지 넣고 초안 저장`을 누른다. 서버는 이미지와 해당 이미지를 참조하는 초안을 한 번에 저장한다. 버전 충돌이나 검증 오류가 발생하면 둘 다 저장 전 상태를 유지한다. PNG·JPEG·정지 WebP 파일을 한 번에 한 장씩 넣을 수 있다. 한 장은 최대 512 KiB이고 가로×세로는 최대 16,777,216픽셀이다. 글 정보와 본문, 인코딩한 이미지 데이터를 합친 요청 전체는 1 MiB 이하여야 한다.

초안 미리보기는 작성자 권한으로 이미지를 읽는다. 발행하면 공개본에서 사용하는 이미지만 해당 주소로 열리고, 비공개로 전환하면 공개 이미지 주소도 404를 반환한다. 수정 초안에서 이미지를 빼도 기존 공개본이 사용하는 동안은 유지된다. 서버는 글을 저장할 때 공개본과 저장한 초안 양쪽에서 빠진 이미지를 정리한다. 내보낸 Markdown에는 `/blog/api/images/…` 형태의 원래 글 이미지 주소가 남는다. 다른 글이나 다른 블로그에서 재사용하려면 원본 이미지 파일을 그 글에 다시 첨부한다.

코드 블록의 구문 강조는 `js`, `ts`, `java`, `python`, `sql`, `html` 등 Highlight.js의 common 언어를 명시했을 때 적용한다. 언어 자동 판별은 수행하지 않으며, 언어가 없거나 지원하지 않는 경우와 16,384 UTF-16 코드 단위를 초과하는 큰 블록은 원문을 안전하게 escape한 일반 코드로 표시한다. 미리보기와 발행은 같은 렌더러를 사용한다.

공개본은 `posts`, 저장 중인 수정본은 `post_drafts`에 분리해 보관한다. 한 번이라도 웹에서 저장한 글은 `editor_managed`가 되어 가져오기/서버 재시작 때 덮어쓰지 않는다. `edit_version`이 달라진 상태의 저장은 `409 edit_conflict`로 거부하며, 브라우저에 남은 내용을 보존한 채 최신 글을 다시 불러올 수 있다. 가져오기만으로 관리하는 글의 변경도 버전에 반영된다.

## 품질 검증

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm audit --omit=dev --audit-level=high
```

Server test는 importer 결정성·redaction 멱등성·HTML sanitizer·실제 195개 bundle 계약과, 충돌 없는 임시 PostgreSQL을 사용하는 migration/seed/API 통합 검증을 포함한다. Web test는 DB 목록, 검색 단축키와 Escape, 상세 route 및 metadata를 검증한다.

## 배포

`Validate` workflow가 format/lint/typecheck/test/build/audit와 Compose 선언을 통과해야만 `workflow_run` deploy가 시작한다. 배포 workflow는 검증된 40자 SHA를 다시 확인하고 ARM64에서 다음 이미지를 만든다.

- `ghcr.io/facio313/blog-server:<exact-sha>`
- `ghcr.io/facio313/blog-web:<exact-sha>`

먼저 server Docker `test` target을 ARM64에서 빌드해 branch/auth provenance, typecheck, importer·redaction·renderer 계약을 다시 검증한다. 두 runtime 이미지는 push 전에 실제 PostgreSQL과 격리 network에서 migration, seed, API, SPA fallback, cache/security header, non-root/read-only 실행을 smoke-test한다. `main`만 GHCR에 push하고 제한 SSH 명령 `deploy blog <exact-sha>`를 요청한다. `latest` tag는 사용하지 않는다.

RPi의 host Nginx route, `cksDB` 전용 database/role, forced deployer의 `blog` allowlist, Bonifacio 랜딩 카드 등록은 공용 host 저장소에 있는 별도 운영 surface라 이 저장소에서 임의 변경하지 않았다. 최초 활성화와 backup/rollback 계약은 [운영 문서](docs/OPERATIONS.md)에 있다.

## 디렉터리

```text
apps/
  server/     Fastify API, migration, importer, tests
  web/        React UI, Nginx runtime, tests, OG asset
content/
  import-policy.json
  seed/posts.json
docs/
  CONTENT_IMPORT.md
  DESIGN_RESEARCH.md
  OPERATIONS.md
scripts/
  portfolio-auth-mode.sh
.github/
  workflows/ci.yml
  workflows/deploy.yml
```

## 개발 브랜치

`main`은 운영 기준이며 구현·로컬 실행은 `dev`에서만 합니다. 작업 전에 `git fetch origin main`으로 최신 운영 기준을 확인하고 `dev`에 통합합니다. `main=sso`, `dev=local`이며 다른 브랜치는 인증 해석기가 거부합니다. CI는 두 브랜치를 검증하지만 이미지 게시와 운영 배포는 `main`만 수행합니다. 상세 절차는 [운영 문서](docs/OPERATIONS.md)를 따릅니다.
