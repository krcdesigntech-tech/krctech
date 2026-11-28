-- 문서 범위(공용/개인)와 보관 기한
--
-- scope='shared'   : 관리자가 올린 공용 자료. 모든 사용자의 AI 답변 근거. 무기한.
-- scope='personal' : 사용자가 올린 개인 문서. 올린 본인 질문에만 사용. expires_at 이후 자동 삭제.
--
-- 선행: 00024 (public.is_admin()).

-- ── 1) 컬럼 ────────────────────────────────────────────────────────────────
-- scope 가 없을 때만 추가하고 기존 행을 shared 로 채운다. 지금까지 업로드는 관리자 전용이었으므로
-- 기존 문서는 모두 공용 자료다. (재실행해도 개인 문서가 공용으로 바뀌지 않도록 DO 블록으로 보호)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents' AND column_name = 'scope'
  ) THEN
    ALTER TABLE public.documents ADD COLUMN scope TEXT NOT NULL DEFAULT 'personal';
    UPDATE public.documents SET scope = 'shared';
  END IF;
END $$;

ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_scope_check;
ALTER TABLE public.documents
  ADD CONSTRAINT documents_scope_check CHECK (scope IN ('shared', 'personal'));

-- 개인 문서는 반드시 만료 시각을 가진다.
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_personal_expiry_check;
ALTER TABLE public.documents
  ADD CONSTRAINT documents_personal_expiry_check CHECK (scope = 'shared' OR expires_at IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_documents_scope ON public.documents(scope);
CREATE INDEX IF NOT EXISTS idx_documents_expires_at
  ON public.documents(expires_at) WHERE scope = 'personal';

-- ── 2) RLS ────────────────────────────────────────────────────────────────
-- 문서와 조각의 쓰기(등록·수정·삭제)는 서버 API 만 한다(service_role, 코드에서 권한·한도 검사).
-- 사용자 JWT 로 직접 쓸 수 있으면 보관 기한을 늘리거나, 한도를 건너뛰거나, 남의 공용 문서에
-- 조각을 끼워 넣을 수 있으므로 쓰기 정책을 두지 않는다. 읽기 정책만 남긴다.
DROP POLICY IF EXISTS "Users can CRUD own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can view own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can insert own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can update own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can delete own documents" ON public.documents;
DROP POLICY IF EXISTS "Shared documents readable" ON public.documents;
DROP POLICY IF EXISTS "Admins can view all documents" ON public.documents;
DROP POLICY IF EXISTS "Admins manage shared documents" ON public.documents;

CREATE POLICY "Users can view own documents"
  ON public.documents FOR SELECT
  USING (auth.uid() = user_id);

-- 공용 자료 목록은 로그인한 모든 사용자가 볼 수 있다.
CREATE POLICY "Shared documents readable"
  ON public.documents FOR SELECT
  TO authenticated
  USING (scope = 'shared');

-- 관리자는 문서 목록 정보(이름·크기·기한)를 모두 볼 수 있다. 본문 조각(document_chunks)은
-- 별도 정책이라 개인 문서 내용은 여전히 본인만 읽는다.
CREATE POLICY "Admins can view all documents"
  ON public.documents FOR SELECT
  USING (public.is_admin());

-- 조각: 본인 것 읽기만 허용. 직접 넣기·지우기 정책은 없앤다.
DROP POLICY IF EXISTS "Users can insert own chunks" ON public.document_chunks;
DROP POLICY IF EXISTS "Users can delete own chunks" ON public.document_chunks;

-- ── 3) 범위 검색 함수 ─────────────────────────────────────────────────────
-- 공용 자료 전체 + viewer 본인의 만료 전 개인 문서에서만 조각을 찾는다.
-- viewer_id 를 인자로 받으므로 service_role 만 실행할 수 있게 한다(다른 사람 id 위조 방지).
CREATE OR REPLACE FUNCTION public.match_document_chunks_scoped(
  query_embedding  extensions.vector(1024),
  match_threshold  FLOAT DEFAULT 0.3,
  match_count      INT DEFAULT 4,
  viewer_id        UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  document_id UUID,
  chunk_index INT,
  content TEXT,
  page_number INT,
  similarity FLOAT,
  document_name TEXT,
  scope TEXT,
  expires_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT
    dc.id,
    dc.document_id,
    dc.chunk_index,
    dc.content,
    dc.page_number,
    1 - (dc.embedding <=> query_embedding) AS similarity,
    d.original_name AS document_name,
    d.scope,
    d.expires_at
  FROM public.document_chunks dc
  JOIN public.documents d ON d.id = dc.document_id
  WHERE d.status = 'ready'
    AND dc.embedding IS NOT NULL
    -- 조각의 주인과 문서의 주인이 같아야 한다(남의 문서에 끼워 넣은 조각은 쓰지 않는다).
    AND dc.user_id = d.user_id
    AND (
      d.scope = 'shared'
      OR (
        d.scope = 'personal'
        AND viewer_id IS NOT NULL
        AND d.user_id = viewer_id
        AND d.expires_at > now()
      )
    )
    AND 1 - (dc.embedding <=> query_embedding) > match_threshold
  ORDER BY dc.embedding <=> query_embedding
  LIMIT match_count;
$$;

REVOKE ALL ON FUNCTION public.match_document_chunks_scoped(extensions.vector, FLOAT, INT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_document_chunks_scoped(extensions.vector, FLOAT, INT, UUID)
  TO service_role;
