/**
 * 임베딩 없는 검색의 순수 로직 (DB·네트워크 없음 → 테스트 가능).
 *
 * 흐름: Claude 가 질문에서 검색 계획(법령명·조문·핵심어)을 만들고 → 그 낱말로 DB 를 찾고 →
 *       여기 있는 점수 규칙으로 순위를 매긴다. 임베딩 서비스가 필요 없다.
 *
 * 스위치: RETRIEVAL_MODE=keyword|vector. 지정하지 않으면 LLM_PROVIDER=claude 일 때 keyword.
 * 원래대로 돌리려면 LLM_PROVIDER 를 지우거나 RETRIEVAL_MODE=vector 로 둔다.
 */

export type RetrievalMode = 'keyword' | 'vector'

export function retrievalMode(
  env: Record<string, string | undefined> = process.env
): RetrievalMode {
  const explicit = (env.RETRIEVAL_MODE ?? '').trim().toLowerCase()
  if (explicit === 'keyword' || explicit === 'vector') return explicit
  return (env.LLM_PROVIDER ?? '').trim().toLowerCase() === 'claude' ? 'keyword' : 'vector'
}

export interface SearchPlan {
  /** 관련 법령의 정식 이름 */
  laws: string[]
  /** "제9조" 형태 */
  articles: string[]
  /** 조문 본문에 그대로 나올 법한 낱말 */
  keywords: string[]
  /** 질문이 가리키는 농업기반시설 이름 (앞선 대화에서 이어받은 것 포함). 없으면 빈 배열 */
  facilities?: string[]
  /** 답변 난이도. simple 이면 빠른 모델로 답한다. 모르면 complex */
  complexity?: 'simple' | 'complex'
  /** 찾아볼 자료 종류. 없으면 전부 찾는다 */
  sources?: SourceScope[]
}

export const SOURCE_SCOPES = ['law', 'guide', 'facility', 'note', 'exam4'] as const
export type SourceScope = (typeof SOURCE_SCOPES)[number]

const MAX_LAWS = 5
const MAX_ARTICLES = 3
const MAX_KEYWORDS = 8

function cleanList(value: unknown, max: number, minLength: number): string[] | null {
  if (!Array.isArray(value)) return null
  const out: string[] = []
  for (const v of value) {
    if (typeof v !== 'string') continue
    const s = v.trim().replace(/\s+/g, ' ')
    if (s.length < minLength || s.length > 60 || out.includes(s)) continue
    out.push(s)
    if (out.length >= max) break
  }
  return out
}

/** Claude 가 돌려준 글에서 검색 계획 JSON 을 읽는다. 쓸 수 없으면 null. */
export function parseSearchPlan(raw: string): SearchPlan | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(m[0])
  } catch {
    return null
  }
  const laws = cleanList(obj.laws, MAX_LAWS, 2)
  const articles = cleanList(obj.articles, MAX_ARTICLES, 3)
  const keywords = cleanList(obj.keywords, MAX_KEYWORDS, 2)
  if (!laws || !articles || !keywords) return null
  const facilities = cleanList(obj.facilities ?? [], 3, 2) ?? []
  const plan: SearchPlan = {
    laws,
    articles: articles.map((a) => a.replace(/\s+/g, '')),
    keywords,
    facilities,
  }
  if (obj.complexity === 'simple' || obj.complexity === 'complex') plan.complexity = obj.complexity
  if (Array.isArray(obj.sources)) {
    const scopes = SOURCE_SCOPES.filter((k) => (obj.sources as unknown[]).includes(k))
    if (scopes.length) plan.sources = scopes
  }
  return plan.laws.length + plan.keywords.length + facilities.length === 0 ? null : plan
}

const ARTICLE = /제\s*\d+\s*조(?:의\s*\d+)?/g
const LAW_NAME =
  /[가-힣A-Za-z·]+(?:\s[가-힣A-Za-z·]+){0,6}?(?:에\s*관한\s*법률|법률|법|시행령|시행규칙|특별법)(?=[\s,.?!」)]|$)/g
/** 낱말 끝에 붙는 조사·어미 (길이가 긴 것부터). */
const PARTICLES = ['으로서', '에서의', '에서', '으로', '에게', '까지', '부터', '이란', '란', '은', '는', '이', '가', '을', '를', '의', '에', '와', '과', '도', '로']
const STOPWORDS = new Set(['내용', '근거', '대상', '절차', '기준', '무엇', '어떤', '어떻게', '알려', '설명', '관련', '경우', '조문', '법령', '대해', '대한', '있는', '하는', '인가', '인지'])

/** Claude 호출이 실패했을 때 쓰는 단순 계획. */
export function fallbackPlan(question: string): SearchPlan {
  const q = question.trim()
  const articles = Array.from(new Set((q.match(ARTICLE) ?? []).map((a) => a.replace(/\s+/g, '')))).slice(0, MAX_ARTICLES)
  const bracket = Array.from(q.matchAll(/「([^」]{2,40})」/g)).map((m) => m[1].trim())
  const laws = Array.from(new Set([...bracket, ...(q.match(LAW_NAME) ?? []).map((s) => s.trim())])).slice(0, MAX_LAWS)

  const keywords: string[] = []
  for (const token of q.replace(/[「」"'“”‘’()[\]{},.?!:;·~]/g, ' ').split(/\s+/)) {
    let w = token
    if (/^제\d+조/.test(w)) continue
    for (const p of PARTICLES) {
      if (w.length > p.length + 1 && w.endsWith(p)) {
        w = w.slice(0, -p.length)
        break
      }
    }
    if (w.length < 2 || STOPWORDS.has(w) || keywords.includes(w)) continue
    keywords.push(w)
    if (keywords.length >= MAX_KEYWORDS) break
  }
  return { laws, articles, keywords }
}

const norm = (s: string) => s.replace(/[\s「」·ㆍ]/g, '').toLowerCase()

export interface LawRow {
  id: string
  law_name: string
  canonical_law_name: string | null
}

/** 계획의 법령명과 DB 의 법령을 맞춘다(띄어쓰기 무시, 서로 포함하면 일치). */
export function matchLawIds(laws: LawRow[], names: string[]): string[] {
  const wanted = names.map(norm).filter((n) => n.length >= 3)
  if (!wanted.length) return []
  const ids: string[] = []
  for (const law of laws) {
    const candidates = [law.law_name, law.canonical_law_name ?? ''].map(norm).filter(Boolean)
    const hit = wanted.some((w) => candidates.some((c) => c.includes(w) || (c.length >= 3 && w.includes(c))))
    if (hit) ids.push(law.id)
  }
  return ids
}

export interface ChunkRow {
  id: string
  law_id: string
  article_no: string | null
  article_title: string | null
  content: string
}

const KEYWORD_POINTS = 3
/** 조 제목에 핵심어가 있으면 그 조가 바로 그 주제를 다루는 조문일 가능성이 높다. */
const TITLE_POINTS = 5
const LAW_POINTS = 4
/** 조문 번호를 직접 물은 경우에는 그 조문이 맨 앞에 와야 한다. */
const ARTICLE_POINTS = 20

/** 계획의 첫 핵심어가 가장 중요하다(질문의 중심 낱말). */
const keywordWeight = (index: number) => (index === 0 ? 2 : 1)

function maxScore(plan: SearchPlan): number {
  const kw = plan.keywords.reduce((sum, _, i) => sum + keywordWeight(i) * (KEYWORD_POINTS + TITLE_POINTS), 0)
  return kw + LAW_POINTS + ARTICLE_POINTS
}

/** 0 이면 근거로 쓰지 않는다. 지정 법령·조문만 맞고 핵심어가 하나도 없으면 0. */
export function scoreChunk(chunk: ChunkRow, plan: SearchPlan, plannedLawIds: Set<string>): number {
  const content = norm(chunk.content)
  const title = norm(chunk.article_title ?? '')
  let score = 0
  let keywordHits = 0
  plan.keywords.forEach((kw, i) => {
    const k = norm(kw)
    if (!k) return
    if (content.includes(k)) {
      score += keywordWeight(i) * KEYWORD_POINTS
      keywordHits++
    }
    if (title.includes(k)) {
      score += keywordWeight(i) * TITLE_POINTS
      keywordHits++
    }
  })
  const article = norm(chunk.article_no ?? '')
  const articleHit = !!article && plan.articles.some((a) => norm(a) === article)
  // 조문을 콕 집어 물은 경우는 핵심어가 없어도 근거로 쓴다.
  if (keywordHits === 0 && !(articleHit && plannedLawIds.has(chunk.law_id))) return 0
  if (plannedLawIds.has(chunk.law_id)) score += LAW_POINTS
  if (articleHit) score += ARTICLE_POINTS
  return score
}

/** 점수순 상위 limit 개. 중복·0점 제외. score 는 0~1 로 맞춘 값. */
export function rankChunks<T extends ChunkRow>(
  chunks: T[],
  plan: SearchPlan,
  plannedLawIds: Set<string>,
  limit: number
): Array<{ chunk: T; score: number }> {
  const max = maxScore(plan) || 1
  const seen = new Set<string>()
  const scored: Array<{ chunk: T; raw: number }> = []
  for (const chunk of chunks) {
    if (seen.has(chunk.id)) continue
    seen.add(chunk.id)
    const raw = scoreChunk(chunk, plan, plannedLawIds)
    if (raw > 0) scored.push({ chunk, raw })
  }
  scored.sort((a, b) => b.raw - a.raw)
  return scored.slice(0, limit).map(({ chunk, raw }) => ({ chunk, score: Math.min(1, raw / max) }))
}

/** ilike 패턴에 넣을 낱말의 특수문자를 문자 그대로 찾도록 바꾼다. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, '\\$&')
}
