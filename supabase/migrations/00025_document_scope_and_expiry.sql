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
-- 기존 "FOR ALL USING (auth.uid() = user_id)" 는 일반 사용자가 자기 행을 scope='shared' 로
-- 만들 수 있게 하므로 동작별로 나누고, 공용 지정은 관리자만 가능하게 한다.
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

CREATE POLICY "Users can insert own documents"
  ON public.documents FOR INSERT
  WITH CHECK (auth.uid() = user_id AND (scope = 'personal' OR public.is_admin()));

CREATE POLICY "Users can update own documents"
  ON public.documents FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND (scope = 'personal' OR public.is_admin()));

CREATE POLICY "Users can delete own documents"
  ON public.documents FOR DELETE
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

-- 공용 자료는 올린 관리자가 아니어도 관리자 누구나 수정·삭제할 수 있다.
CREATE POLICY "Admins manage shared documents"
  ON public.documents FOR ALL
  USING (scope = 'shared' AND public.is_admin())
  WITH CHECK (scope = 'shared' AND public.is_admin());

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
