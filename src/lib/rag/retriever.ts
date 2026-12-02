import type { MatchedChunk } from '@/types/database.types'
import { createAdminClient } from '@/lib/supabase/admin'

export async function retrieveChunks(
  queryEmbedding: number[],
  userId: string,
  documentIds?: string[],
  matchCount = 8,
  threshold = 0.3
): Promise<MatchedChunk[]> {
  // 검색 함수는 service_role 만 실행할 수 있다(00028). userId 는 호출부가 검증한 로그인 사용자 id.
  const supabase = createAdminClient()

  const { data, error } = await supabase.rpc('match_document_chunks', {
    query_embedding: queryEmbedding,
    match_threshold: threshold,
    match_count: matchCount,
    filter_user_id: userId,
    filter_doc_ids: documentIds && documentIds.length > 0 ? documentIds : null,
  })

  if (error) throw new Error(`벡터 검색 오류: ${error.message}`)

  return (data || []) as MatchedChunk[]
}
