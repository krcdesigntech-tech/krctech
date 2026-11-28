# AI 질문 중심 UX 개편 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 질문 창 하나에서 법령 + 공용 자료 + 내 문서(30일)를 함께 검색해 답하고, 메뉴·자료실·업로드를 그에 맞게 단순화한다.

**Architecture:** `documents` 에 `scope`/`expires_at` 을 추가하고 범위 검색 함수(`match_document_chunks_scoped`)를 만든다. 서버 API 는 서비스 클라이언트 + 명시적 권한 검사로 통일한다(운영 DB 의 `profiles` RLS 버그와 무관하게 동작). 문서 처리는 "조각을 먼저 저장하고 임베딩을 나눠 채우는" 이어하기 방식으로 바꾼다. 화면은 `/dashboard` 를 AI 질문 화면으로, `/documents` 를 3탭 자료실로 만든다.

**Tech Stack:** Next.js 14 App Router, Supabase(Postgres RLS, pgvector), Cloudflare R2, Tailwind, SWR, `node:test` + tsx(순수 로직 테스트).

**Spec:** `docs/superpowers/specs/2026-11-28-ai-centered-ux-design.md`

## Global Constraints

- 답변 엔진(`src/lib/llm/*`), 법령 인제스트, `match_law_chunks`, 옛 채팅 라우트(`/chat/[sessionId]`, `/api/chat/*`, `src/lib/rag/*`)는 수정하지 않는다.
- 색·폰트 토큰 이름은 유지한다. 값 조정은 `tailwind.config.ts` 한 곳에서만.
- 제한 수치는 `src/lib/documents/limits.ts` 에만 둔다: 일반 사용자 파일 20MB · 10건 · 합계 100MB · 30일 · 조각 400개, 관리자 파일 100MB.
- 개인 문서 본문은 `qa_logs` 에 저장하지 않는다(문서명·종류만).
- `match_document_chunks_scoped` 는 `service_role` 만 실행할 수 있다(`viewer_id` 위조 방지).
- 운영 DB 에 `00025` 가 아직 없어도 배포된 화면이 깨지지 않아야 한다(문서 검색 실패 시 법령만으로 답변, 자료실은 안내 문구).
- 운영 DB 마이그레이션은 사용자가 `supabase login` 한 뒤 적용한다. 기록이 어긋나면 멈추고 보고한다.

## Review Focus

1. 다른 사용자의 `viewer_id` 로 개인 문서가 검색되는 경우 → 함수 실행 권한이 `service_role` 뿐인지(Task 1 SQL), API 가 항상 로그인 사용자 id 만 넘기는지(Task 4).
2. 만료된 개인 문서가 Cron 실행 전에 검색·목록에 나오는 경우 → 함수와 목록 조회가 `expires_at > now()` 를 직접 확인(Task 1, 3).
3. 일반 사용자가 요청 본문에 `scope: 'shared'` 를 넣는 경우 → `resolveUploadPolicy` 가 무시하고 `personal` 로 정함(Task 2 테스트).
4. 처리 도중 함수가 60초에 끊기거나 화면을 닫는 경우 → 다음 호출이 남은 조각부터 이어감(Task 3), 화면에 "이어서 처리" 제공(Task 6).
5. 한도 경계값(정확히 20MB, 10건째, 합계 100MB 초과 직전) → `checkUploadAllowed` 테스트(Task 2).

---

### Task 1: DB — scope, expires_at, RLS, 범위 검색 함수

**Files:**
- Create: `supabase/migrations/00025_document_scope_and_expiry.sql`
- Modify: `src/types/database.types.ts` (`Document` 에 `scope: DocumentScope`, `expires_at: string | null`; `export type DocumentScope = 'shared' | 'personal'`)

**Interfaces:**
- Produces: `documents.scope`, `documents.expires_at`; RPC `match_document_chunks_scoped(query_embedding vector(1024), match_threshold float = 0.3, match_count int = 4, viewer_id uuid = null)` → `(id, document_id, chunk_index, content, page_number, similarity, document_name, scope, expires_at)`.

- [ ] **Step 1:** 마이그레이션 작성. 내용:
  - `DO` 블록으로 `scope` 컬럼이 없을 때만 추가하고 기존 행을 `shared` 로 채움(재실행해도 개인 문서가 공용으로 바뀌지 않게). `expires_at` 추가. `CHECK (scope IN ('shared','personal'))`, `CHECK (scope='shared' OR expires_at IS NOT NULL)`.
  - 인덱스: `(scope)`, `(expires_at) WHERE scope='personal'`.
  - RLS: `"Users can CRUD own documents"` 를 SELECT/INSERT/UPDATE/DELETE 4개로 나누고 INSERT/UPDATE 의 `WITH CHECK` 에 `(scope='personal' OR public.is_admin())` 추가. `"Shared documents readable"`(authenticated, `scope='shared'`). `"Admins can view all documents"` 를 `public.is_admin()` 으로 재작성. `"Admins manage shared documents"`(FOR ALL, `scope='shared' AND public.is_admin()`).
  - 함수: `status='ready'`, `embedding IS NOT NULL`, `(scope='shared' OR (scope='personal' AND user_id=viewer_id AND expires_at>now()))`, 유사도 > 임계값. `SECURITY DEFINER`, `REVOKE ... FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE ... TO service_role`.
- [ ] **Step 2:** 타입 수정 후 `npx tsc --noEmit -p . 2>&1 | grep -v '^\.next/'` → 출력 없음.
- [ ] **Step 3:** Commit.

### Task 2: 제한 규칙 (순수 로직 + 테스트)

**Files:**
- Create: `src/lib/documents/limits.ts`, `src/lib/documents/limits.test.ts`
- Modify: `package.json` (`"test": "node --import tsx --test src/**/*.test.ts"`)

**Interfaces:**
- Produces:
  - 상수 `USER_FILE_LIMIT_BYTES=20MB`, `USER_MAX_DOCS=10`, `USER_TOTAL_LIMIT_BYTES=100MB`, `USER_RETENTION_DAYS=30`, `USER_MAX_CHUNKS=400`, `ADMIN_FILE_LIMIT_BYTES=100MB`.
  - `resolveUploadPolicy(role: UserRole, requestedScope?: DocumentScope): { scope: DocumentScope; maxFileBytes: number; expiresAt: (now: Date) => string | null; maxChunks: number | null }` — 관리자 기본 `shared`, 관리자가 `personal` 을 고르면 일반 사용자 규칙, 일반 사용자는 항상 `personal`.
  - `checkUploadAllowed(policy, fileSizeBytes, usage: { count: number; bytes: number; processing: number }): { ok: true } | { ok: false; message: string }` — 개인 범위에서만 건수·합계·동시 처리 1건 검사. 메시지는 어떤 한도를 넘었는지 한국어로.
  - `daysLeft(expiresAt: string | null, now?: Date): number | null` (올림).

- [ ] **Step 1:** 실패하는 테스트 작성: 일반 사용자가 `shared` 요청 → `personal`; 관리자 기본 `shared`·만료 null; 정확히 20MB 허용 / 20MB+1 거부; 10건 보유 시 거부; 합계 100MB 초과 거부; 처리 중 1건 있으면 거부; 관리자 공용은 한도 무시; `daysLeft` 경계(29.1일 → 30, 지난 날짜 → 0 이하).
- [ ] **Step 2:** `npm test` → 실패 확인.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** `npm test` → 통과.
- [ ] **Step 5:** Commit.

### Task 3: 문서 API (업로드·목록·삭제·이어하기 처리·만료 정리)

**Files:**
- Modify: `src/lib/supabase/auth.ts` (`getUserRole(userId): Promise<UserRole>` — 서비스 클라이언트 사용, `getCurrentProfile` 도 서비스 클라이언트로)
- Modify: `src/app/api/documents/upload-url/route.ts`, `src/app/api/documents/route.ts`, `src/app/api/documents/[id]/route.ts`, `src/app/api/process/[id]/route.ts`
- Create: `src/app/api/documents/cleanup/route.ts`
- Modify: `vercel.json` (cron `/api/documents/cleanup` `0 19 * * *`, maxDuration 60)

**Interfaces:**
- Consumes: Task 1 컬럼, Task 2 함수.
- Produces:
  - `POST /api/documents/upload-url` body 에 선택 `scope` 추가. 응답에 `scope`, `documentExpiresAt`.
  - `GET /api/documents?tab=shared|mine&search=` → `{ documents, usage?: { count, bytes, maxDocs, maxBytes }, setupRequired?: boolean }`. `shared`: 공용(비관리자는 `ready` 만). `mine`: 내 개인 문서 중 만료 전.
  - `POST /api/process/[id]` → `{ status: 'processing' | 'ready', done: number, total: number, truncated?: boolean }`. 첫 호출: 추출→조각(개인은 400개 상한)→`embedding NULL` 로 저장. 매 호출: 남은 조각을 8개씩 임베딩해 채우되 35초를 넘기면 반환. 남은 게 없으면 `ready`.
  - `DELETE /api/documents/[id]`: 본인 것 또는 (관리자 AND 공용).
  - `GET /api/documents/cleanup`: `x-vercel-cron` 또는 관리자. 만료된 개인 문서와 24시간 넘게 멈춘 개인 문서를 최대 50건, R2 삭제 성공 시에만 행 삭제. `{ deleted, failed }`.

- [ ] **Step 1:** `auth.ts` 수정.
- [ ] **Step 2:** 각 라우트 수정/작성. 모든 DB 접근은 서비스 클라이언트 + 코드상의 소유자·역할 검사.
- [ ] **Step 3:** 타입 검사 통과 확인.
- [ ] **Step 4:** Commit.

### Task 4: 답변 API 통합 검색

**Files:**
- Modify: `src/app/api/legal/ask/route.ts`

**Interfaces:**
- Consumes: RPC `match_document_chunks_scoped`.
- Produces: SSE `sources` 항목에 `kind: 'law' | 'shared' | 'personal'`. 문서 근거는 `{ kind, document_id, document_name, similarity, snippet, expires_at }`.

- [ ] **Step 1:** 법령 검색 뒤 문서 검색(4건, 0.3) 추가. RPC 오류는 삼키고 법령만으로 진행.
- [ ] **Step 2:** 법령 근거 하한: 질문에 법령명·조문 지정이 없을 때 `similarity >= 0.3` 인 것만, 최대 8건.
- [ ] **Step 3:** 프롬프트: `[법령 근거 n]`, `[자료 근거 n: 문서명 · 공용 자료|내 문서]` 두 묶음. 시스템 프롬프트에 자료 인용 규칙과 "법령 우선" 추가. `PROMPT_VERSION` 올림.
- [ ] **Step 4:** `qa_logs.sources` 에 `kind` 포함, 개인 문서는 `snippet` 제외. `source_snapshot` 은 법령만.
- [ ] **Step 5:** 타입 검사 → Commit.

### Task 5: 화면 구조 — 메뉴, AI 질문 화면

**Files:**
- Modify: `src/components/layout/Sidebar.tsx`, `src/components/layout/MobileNav.tsx` (메뉴: AI 질문 `/dashboard`, 자료실 `/documents`; `/legal/*` 은 AI 질문 활성 처리)
- Create: `src/components/ai/AskPanel.tsx` (기존 `LawQAPanel.tsx` 대체·삭제), `src/components/documents/QuickUploadModal.tsx`, `src/lib/documents/upload-client.ts`
- Modify: `src/app/(dashboard)/dashboard/page.tsx` (질문 화면 + 내 최근 질문 + 주제별 가이드), `src/app/(dashboard)/legal/page.tsx`·`ai/page.tsx`·`chat/page.tsx` (→ `/dashboard` 리다이렉트)

**Interfaces:**
- Produces: `uploadAndProcess(file: File, opts: { scope?: DocumentScope; category?: DocumentCategory }, onProgress: (p: { phase: 'uploading' | 'processing' | 'done'; done?: number; total?: number }) => void): Promise<{ documentId: string }>`; `resumeProcessing(documentId, onProgress)`. 처리 호출이 실패하면 3회까지 재시도.
- `AskPanel` props: `{ userName: string; sharedCount: number; myCount: number; recent: { id: string; question: string; created_at: string }[] }`.

- [ ] **Step 1:** `upload-client.ts`, `QuickUploadModal`.
- [ ] **Step 2:** `AskPanel`: 여러 줄 입력(Enter 전송, Shift+Enter 줄바꿈), 검색 범위 표시, 예시 질문, 답변, 종류별 근거 묶음, 피드백, 최근 질문 다시 묻기.
- [ ] **Step 3:** 대시보드 페이지 재구성, 리다이렉트, 메뉴.
- [ ] **Step 4:** 타입 검사 + `npm run build` 통과 → Commit.

### Task 6: 자료실 3탭 + 업로드 화면

**Files:**
- Modify: `src/components/documents/DocumentsTabs.tsx` (탭: 공용 자료 · 내 문서 · 법령, `?tab=` 지원), `src/components/documents/DocumentsClient.tsx` (탭별 목록, 사용량 막대, D-n 배지, 삭제, 이어서 처리), `src/app/(dashboard)/documents/page.tsx`, `src/app/(dashboard)/documents/upload/page.tsx` (`?scope=`, 제한 안내, 분류 선택은 관리자 공용만), `src/app/(dashboard)/documents/[id]/page.tsx` (공용 문서 열람 허용, 채팅 링크 제거)

- [ ] **Step 1:** 구현.
- [ ] **Step 2:** 타입 검사 + 빌드 → Commit.

### Task 7: 디자인 정리

**Files:**
- Modify: `tailwind.config.ts` (회색 400/500/600 을 더 진하게, 배지용 `*-ink` 색), `src/app/globals.css` (`.prose-chat` 16px/1.75, 표·인용, `:focus-visible` 테두리), `src/components/ui/Badge.tsx` (`teal`/`amber` 추가, 글자색 대비), `src/components/ui/Button.tsx` (주요 버튼 `primary-600`), `src/components/layout/Header.tsx` (제목 위계)

- [ ] **Step 1:** 구현.
- [ ] **Step 2:** 빌드 통과, 로컬에서 화면 확인(가능한 범위) → Commit.

### Task 8: 마무리

- [ ] `npm test`, 타입 검사, `npm run build` 모두 통과.
- [ ] push → Vercel 배포 Ready 확인.
- [ ] 사용자 `supabase login` 후: `supabase link`, `supabase migration list`, 빠진 마이그레이션 + `00024`, `00025` 적용, 운영에서 스펙 7번 항목 확인.
