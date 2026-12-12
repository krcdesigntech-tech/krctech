/**
 * 임베딩 없는 검색 (서버 전용).
 *
 * 임베딩 서비스(HuggingFace·OpenRouter)를 쓸 수 없을 때, 답변 모델이 질문에서 검색 계획을 만들고
 * 그 낱말로 DB 를 찾는다. 스위치와 점수 규칙은 `./keyword-core` 참고.
 *
 * DB 함수(마이그레이션) 없이 테이블 조회만으로 동작한다.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { generateText } from '@/lib/llm/openrouter'
import {
  escapeLike,
  fallbackPlan,
  matchLawIds,
  parseSearchPlan,
  rankChunks,
  type ChunkRow,
  type LawRow,
  type SearchPlan,
} from './keyword-core'

const PLAN_PROMPT = `당신은 대한민국 토목 조사설계 관계법령, 설계기준(한국농어촌공사 조사설계실무요령), 농업기반시설 시설제원, 기술사 강의노트, 공사 3급 승진시험 문제(공사 규정·법령) 검색을 돕습니다.
사용자 질문에 답하려면 이 데이터베이스들에서 무엇을 찾아야 하는지 검색 계획을 만드세요.

다음 JSON 객체 하나만 출력하세요. 설명·코드펜스 금지.
{"laws": ["관련 법령의 정식 이름"], "articles": ["제9조"], "keywords": ["조문에 그대로 나올 낱말"], "facilities": ["시설 이름"], "complexity": "simple 또는 complex", "sources": ["law", "guide", "facility", "note", "exam4"]}

규칙
- laws: 질문에 답이 들어 있을 법령의 정식 명칭. 법률과 함께 시행령·시행규칙도 필요하면 넣으세요. 최대 5개.
- articles: 질문이 조문 번호를 직접 물었을 때만. 없으면 빈 배열.
- keywords: 법령 조문 본문에 글자 그대로 나올 가능성이 높은 명사(법률 용어). 질문의 일상 표현은 법령 용어로 바꾸고, 같은 뜻의 다른 표기도 넣으세요. 2~12자, 최대 8개. "대상", "절차", "근거"처럼 어디에나 나오는 말은 빼세요.
- 설계 기준(여유고, 설계홍수량, 계획기준강우 등)을 묻는 질문이면 실무요령 본문에 나올 기술 용어를 keywords 에 넣으세요. 이때 laws 는 비워도 됩니다.
- 사용자가 올린 문서에 대한 질문 같으면 그 문서에 나올 낱말을 keywords 에 넣으세요.
- facilities: 질문이 특정 저수지·양배수장·취입보·방조제·관정 등 시설의 제원·위치를 물으면 그 시설 이름(질문에 적힌 표기 그대로, 예: "연봉2제", "병산 저수지"). 없으면 빈 배열. 최대 3개.
- complexity: 답을 쓰는 데 드는 생각의 양.
  simple = 근거 한 곳에서 그대로 옮기면 되는 질문 (시설 하나의 제원·위치, 용어 하나의 뜻, 조문 하나의 내용, 기준값 하나, 앞 답변을 짧게 줄이거나 다시 말해 달라는 요청).
  complex = 그 밖의 모든 질문 (여러 법령·기준을 엮기, 비교, 판단·적용 여부 검토, 계산, 절차 정리, 설계 검토, 원인·대책 설명). 애매하면 complex.
- sources: 답이 실제로 들어 있을 자료 종류만 고르세요. 관계없는 자료를 넣으면 엉뚱한 근거가 붙습니다.
  law = 법령 조문(인허가·의무·법적 기준), guide = 조사설계실무요령(설계 기준·계산 방법·품셈), facility = 특정 시설의 제원·위치,
  note = 기술사노트(이론·원리·기출 해설), exam4 = 공사 내부 규정(인사·복무·직제·회계·행동강령)과 공사법·농어촌정비법·공공기관운영법 승진시험 문제.
  예) "○○저수지 제원은?" → ["facility"], "필댐 여유고 기준은?" → ["guide", "note"], "휴직 사유는?" → ["exam4", "law"], "하천점용허가 근거는?" → ["law"].
- '이전 대화'가 함께 주어지면 현재 질문은 그 대화에 이어지는 후속 질문입니다. "그거", "거기", "그 기준" 같은 말이 가리키는 법령·시설·기술 용어를 이전 대화에서 찾아 laws·keywords·facilities 에 넣으세요.`

/** 질문 → 검색 계획. Claude 호출이 실패하거나 형식이 틀리면 단순 규칙으로 만든다. */
export async function planSearch(
  question: string,
  /** 같은 대화의 앞선 질문·답변 (후속 질문일 때) */
  context: Array<{ question: string; answer: string }> = []
): Promise<{ plan: SearchPlan; planner: 'llm' | 'fallback' }> {
  const userContent = context.length
    ? `## 이전 대화\n\n${context
        .map((t) => `질문: ${t.question}\n답변 요약: ${t.answer.slice(0, 300)}`)
        .join('\n\n')}\n\n## 현재 질문\n\n${question}`
    : question
  try {
    // 검색 계획은 JSON 을 뽑는 단순 작업이라 빠른 모델로 만든다.
    const raw = await generateText(
      [
        { role: 'system', content: PLAN_PROMPT },
        { role: 'user', content: userContent },
      ],
      400,
      'fast'
    )
    const plan = parseSearchPlan(raw)
    if (plan) {
      // 질문에 직접 적힌 법령명·조문은 계획에 없어도 반드시 포함한다.
      const basic = fallbackPlan(question)
      return {
        plan: {
          laws: Array.from(new Set([...plan.laws, ...basic.laws])).slice(0, 6),
          articles: Array.from(new Set([...plan.articles, ...basic.articles])).slice(0, 3),
          keywords: plan.keywords,
          facilities: plan.facilities ?? [],
          complexity: plan.complexity,
          sources: plan.sources,
        },
        planner: 'llm',
      }
    }
  } catch {
    /* 아래 단순 계획으로 진행 */
  }
  return { plan: fallbackPlan(question), planner: 'fallback' }
}

export interface KeywordLawMatch {
  chunk_id: string
  law_id: string
  law_name: string
  canonical_law_name: string | null
  article_no: string | null
  article_title: string | null
  content: string
  kind: string
  source: string
  similarity: number
  score: number
  source_anchor: Record<string, unknown> | null
}

interface LawFull extends LawRow {
  source: string
}

interface LawChunkRow extends ChunkRow {
  metadata: { kind?: string } | null
}

const CHUNK_COLUMNS = 'id, law_id, article_no, article_title, content, metadata'
const PER_QUERY_LIMIT = 30
/** 한 번의 검색에서 낱말 조회에 쓰는 핵심어 수(조회 횟수 상한). */
const QUERY_KEYWORDS = 5

/** 법령 조문 검색. 오류는 던진다(호출부가 사용자에게 알린다). */
export async function searchLawChunks(
  db: SupabaseClient,
  plan: SearchPlan,
  limit = 8
): Promise<KeywordLawMatch[]> {
  // 법령 수는 수백 건 수준이라 이름 목록을 통째로 읽어 코드에서 맞춘다(띄어쓰기·약칭 차이에 강하다).
  const { data: lawData, error: lawError } = await db
    .from('laws')
    .select('id, law_name, canonical_law_name, source')
    .limit(3000)
  if (lawError) throw new Error(lawError.message)
  const laws = (lawData ?? []) as LawFull[]
  const lawById = new Map(laws.map((l) => [l.id, l]))
  const plannedIds = matchLawIds(laws, plan.laws)
  const keywords = plan.keywords.slice(0, QUERY_KEYWORDS)

  const queries: PromiseLike<{ data: unknown; error: { message: string } | null }>[] = []
  for (const kw of keywords) {
    const pattern = `%${escapeLike(kw)}%`
    // (1) 지정 법령 안에서 핵심어
    if (plannedIds.length) {
      queries.push(
        db.from('law_chunks').select(CHUNK_COLUMNS).in('law_id', plannedIds).ilike('content', pattern).limit(PER_QUERY_LIMIT)
      )
    }
    // (2) 전체 법령에서 핵심어 (계획이 놓친 법령 보완)
    queries.push(db.from('law_chunks').select(CHUNK_COLUMNS).ilike('content', pattern).limit(PER_QUERY_LIMIT))
  }
  // (3) 지정 법령의 지정 조문 ("제9조", "제 9 조" 표기 모두)
  if (plannedIds.length) {
    for (const article of plan.articles) {
      const spaced = article.replace(/^제(\d+)조/, '제 $1 조')
      queries.push(
        db
          .from('law_chunks')
          .select(CHUNK_COLUMNS)
          .in('law_id', plannedIds)
          .in('article_no', Array.from(new Set([article, spaced, article.replace(/^제(\d+)조/, '제$1조 ')])))
          .limit(PER_QUERY_LIMIT)
      )
    }
  }

  const results = await Promise.all(queries)
  const firstError = results.find((r) => r.error)
  // 일부 조회만 실패한 경우에는 성공한 결과로 계속한다. 전부 실패면 오류.
  if (firstError?.error && results.every((r) => r.error)) throw new Error(firstError.error.message)

  const rows = results.flatMap((r) => (r.error ? [] : ((r.data ?? []) as LawChunkRow[])))
  const ranked = rankChunks(rows, plan, new Set(plannedIds), limit)

  return ranked.map(({ chunk, score }) => {
    const law = lawById.get(chunk.law_id)
    return {
      chunk_id: chunk.id,
      law_id: chunk.law_id,
      law_name: law?.law_name ?? '법령',
      canonical_law_name: law?.canonical_law_name ?? null,
      article_no: chunk.article_no,
      article_title: chunk.article_title,
      content: chunk.content,
      kind: chunk.metadata?.kind ?? 'article',
      source: law?.source ?? 'lawgokr',
      similarity: score,
      score,
      source_anchor: null,
    }
  })
}

export interface KeywordDocMatch {
  id: string
  document_id: string
  chunk_index: number
  content: string
  page_number: number | null
  similarity: number
  document_name: string
  scope: 'shared' | 'personal'
  expires_at: string | null
}

interface DocChunkRow {
  id: string
  document_id: string
  chunk_index: number
  content: string
  page_number: number | null
  user_id: string
  documents: {
    original_name: string
    scope: 'shared' | 'personal'
    status: string
    user_id: string
    expires_at: string | null
  }
}

const DOC_COLUMNS =
  'id, document_id, chunk_index, content, page_number, user_id, documents!inner(original_name, scope, status, user_id, expires_at)'

/**
 * 문서 조각 검색: 공용 자료 전체 + viewerId 본인의 만료 전 개인 문서.
 * 범위 조건은 조회 단계에서 건다(남의 개인 문서는 서버로 읽어 오지도 않는다).
 * DB 가 아직 업데이트되지 않았거나 조회가 실패하면 빈 목록.
 */
export async function searchDocumentChunks(
  db: SupabaseClient,
  plan: SearchPlan,
  viewerId: string,
  limit = 4
): Promise<KeywordDocMatch[]> {
  const keywords = plan.keywords.slice(0, QUERY_KEYWORDS)
  if (!keywords.length) return []
  const nowIso = new Date().toISOString()

  try {
    const queries = keywords.flatMap((kw) => {
      const pattern = `%${escapeLike(kw)}%`
      return [
        db
          .from('document_chunks')
          .select(DOC_COLUMNS)
          .ilike('content', pattern)
          .eq('documents.status', 'ready')
          .eq('documents.scope', 'shared')
          .limit(PER_QUERY_LIMIT),
        db
          .from('document_chunks')
          .select(DOC_COLUMNS)
          .ilike('content', pattern)
          .eq('user_id', viewerId)
          .eq('documents.status', 'ready')
          .eq('documents.scope', 'personal')
          .eq('documents.user_id', viewerId)
          .gt('documents.expires_at', nowIso)
          .limit(PER_QUERY_LIMIT),
      ]
    })
    const results = await Promise.all(queries)
    const rows = results.flatMap((r) => (r.error ? [] : ((r.data ?? []) as unknown as DocChunkRow[])))

    // 조회 조건과 같은 규칙을 코드에서 한 번 더 확인한다(조각 주인 = 문서 주인 포함).
    const allowed = rows.filter((r) => {
      const d = r.documents
      if (!d || d.status !== 'ready' || r.user_id !== d.user_id) return false
      if (d.scope === 'shared') return true
      return d.scope === 'personal' && d.user_id === viewerId && !!d.expires_at && d.expires_at > nowIso
    })

    const byId = new Map(allowed.map((r) => [r.id, r]))
    const ranked = rankChunks(
      allowed.map((r) => ({ id: r.id, law_id: r.document_id, article_no: null, article_title: null, content: r.content })),
      { laws: [], articles: [], keywords: plan.keywords },
      new Set(),
      limit
    )
    return ranked.map(({ chunk, score }) => {
      const r = byId.get(chunk.id)!
      return {
        id: r.id,
        document_id: r.document_id,
        chunk_index: r.chunk_index,
        content: r.content,
        page_number: r.page_number,
        similarity: score,
        document_name: r.documents.original_name,
        scope: r.documents.scope,
        expires_at: r.documents.expires_at,
      }
    })
  } catch {
    return []
  }
}
