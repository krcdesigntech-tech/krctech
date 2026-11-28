/**
 * 실무요령·시설정보 조회 (서버 전용).
 * 화면은 로그인 사용자 세션 클라이언트로 읽는다(RLS: authenticated SELECT).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Facility,
  FacilityStat,
  FacilityType,
  GuidelineSection,
  GuidelineTerm,
  GuidelineVolume,
  TableIndexEntry,
  TocEntry,
} from './types'
import { escapeLike } from '@/lib/retrieval/keyword-core'

const TOC_COLUMNS = 'id, volume_id, sort_order, num, level, title, print_page, pdf_page'
const SECTION_COLUMNS = `${TOC_COLUMNS}, chapter, pdf_approx, page_between, pdf_blocks, blocks, table_index`

export const VOLUME_BLURB: Record<number, string> = {
  1: '저수지·양수장·취입보·용수로 등 농업용수 개발',
  2: '배수장·배수로·배수갑문 계획과 설계',
  3: '경지정리 구획·용배수로·농로 설계',
  4: '방조제·배수갑문·간척지 조성',
  5: '강우·유출·홍수량 등 수문 분석',
  6: '조사설계 품셈',
  7: '서식·참고 자료',
}

export async function listVolumes(db: SupabaseClient): Promise<GuidelineVolume[]> {
  const { data, error } = await db.from('guideline_volumes').select('*').order('id')
  if (error) throw new Error(error.message)
  return (data ?? []) as GuidelineVolume[]
}

export async function getVolume(db: SupabaseClient, id: number): Promise<GuidelineVolume | null> {
  const { data, error } = await db.from('guideline_volumes').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as GuidelineVolume) ?? null
}

export async function getToc(db: SupabaseClient, volumeId: number): Promise<TocEntry[]> {
  const { data, error } = await db
    .from('guideline_sections')
    .select(TOC_COLUMNS)
    .eq('volume_id', volumeId)
    .order('sort_order')
    .limit(1000) // 편당 절은 최대 378개
  if (error) throw new Error(error.message)
  return (data ?? []) as TocEntry[]
}

export async function getSection(db: SupabaseClient, id: string): Promise<GuidelineSection | null> {
  const { data, error } = await db.from('guideline_sections').select(SECTION_COLUMNS).eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as GuidelineSection) ?? null
}

export async function getSectionsByIds(db: SupabaseClient, ids: string[]): Promise<TocEntry[]> {
  if (!ids.length) return []
  const { data, error } = await db.from('guideline_sections').select(TOC_COLUMNS).in('id', ids)
  if (error) throw new Error(error.message)
  const byId = new Map(((data ?? []) as TocEntry[]).map((s) => [s.id, s]))
  return ids.map((id) => byId.get(id)).filter((s): s is TocEntry => !!s)
}

/** 장(level 1) 묶음: 현재 절이 속한 장의 처음~끝 */
export function chapterRun(toc: TocEntry[], current: TocEntry): TocEntry[] {
  let start = toc.findIndex((s) => s.id === current.id)
  if (start < 0) return []
  while (start > 0 && toc[start].level !== 1) start--
  let end = start + 1
  while (end < toc.length && toc[end].level !== 1) end++
  return toc.slice(start, end)
}

/** 바로 아래 단계 절 (본문 없는 장·절에서 목차로 보여 준다) */
export function childrenOf(toc: TocEntry[], current: TocEntry): TocEntry[] {
  const i = toc.findIndex((s) => s.id === current.id)
  const out: TocEntry[] = []
  for (let j = i + 1; j < toc.length; j++) {
    if (toc[j].level <= current.level) break
    if (toc[j].level === current.level + 1) out.push(toc[j])
  }
  return out
}

// ── 검색 ────────────────────────────────────────────────────────────────

export interface SectionHit extends TocEntry {
  snippet: string
  score: number
  titleHit: boolean
}

/** 검색어 → 낱말(2자 이상, 최대 5개). 따옴표·특수문자는 뺀다 */
export function searchTerms(q: string): string[] {
  return Array.from(
    new Set(
      q
        .replace(/["'“”‘’()[\]{}<>]/g, ' ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 || /^\d/.test(t))
    )
  ).slice(0, 5)
}

/** 본문에서 첫 낱말 주변을 잘라 미리보기로 */
export function makeSnippet(text: string, terms: string[], width = 120): string {
  const flat = text.replace(/\s+/g, ' ')
  const lower = flat.toLowerCase()
  let at = -1
  for (const t of terms) {
    const i = lower.indexOf(t.toLowerCase())
    if (i >= 0 && (at < 0 || i < at)) at = i
  }
  if (at < 0) return flat.slice(0, width)
  const start = Math.max(0, at - Math.floor(width / 3))
  return (start > 0 ? '…' : '') + flat.slice(start, start + width) + (start + width < flat.length ? '…' : '')
}

function countOf(hay: string, needle: string): number {
  if (!needle) return 0
  let n = 0
  let i = 0
  const h = hay.toLowerCase()
  const k = needle.toLowerCase()
  while ((i = h.indexOf(k, i)) >= 0) {
    n++
    i += k.length
  }
  return n
}

/** 점수: 제목에 든 낱말 > 본문 등장 횟수(낱말마다 최대 5) — 장보다 세부 절을 조금 앞에 */
export function scoreSection(title: string, text: string, terms: string[], level: number): number {
  let score = 0
  for (const t of terms) {
    if (title.toLowerCase().includes(t.toLowerCase())) score += 10
    score += Math.min(countOf(text, t), 5)
  }
  return score + Math.min(level, 3) * 0.1
}

export async function searchSections(
  db: SupabaseClient,
  q: string,
  opts: { volumeId?: number; limit?: number } = {}
): Promise<{ hits: SectionHit[]; terms: string[] }> {
  const terms = searchTerms(q)
  if (!terms.length) return { hits: [], terms }
  let query = db.from('guideline_sections').select(`${TOC_COLUMNS}, plain_text`)
  // 모든 낱말이 들어 있는 절(AND)
  for (const t of terms) query = query.ilike('plain_text', `%${escapeLike(t)}%`)
  if (opts.volumeId) query = query.eq('volume_id', opts.volumeId)
  const { data, error } = await query.limit(300)
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as Array<TocEntry & { plain_text: string }>
  const hits = rows
    .map(({ plain_text, ...s }) => {
      // plain_text 첫 줄은 제목 — 미리보기는 본문에서
      const body = plain_text.slice(plain_text.indexOf('\n') + 1)
      return {
        ...s,
        snippet: makeSnippet(body, terms),
        score: scoreSection(s.title, body, terms, s.level),
        titleHit: terms.some((t) => s.title.includes(t)),
      }
    })
    .sort((a, b) => b.score - a.score || a.volume_id - b.volume_id || a.sort_order - b.sort_order)
  return { hits: hits.slice(0, opts.limit ?? 60), terms }
}

/** '4.2.1' 처럼 절 번호로 찾기 */
export async function findByNumber(db: SupabaseClient, q: string): Promise<TocEntry[]> {
  const m = /^(?:제?\s*([1-7])\s*편\s*)?(\d+(?:\.\d+){0,4})$/.exec(q.trim())
  if (!m) return []
  let query = db.from('guideline_sections').select(TOC_COLUMNS).eq('num', m[2])
  if (m[1]) query = query.eq('volume_id', Number(m[1]))
  const { data, error } = await query.order('volume_id').limit(10)
  if (error) return []
  return (data ?? []) as TocEntry[]
}

// ── 용어 ────────────────────────────────────────────────────────────────

export async function listTerms(db: SupabaseClient): Promise<GuidelineTerm[]> {
  const { data, error } = await db.from('guideline_terms').select('term, alt, defs').order('term').limit(1000)
  if (error) throw new Error(error.message)
  return (data ?? []) as GuidelineTerm[]
}

export async function findTerm(db: SupabaseClient, q: string): Promise<GuidelineTerm | null> {
  const t = q.trim()
  if (t.length < 2) return null
  const { data } = await db.from('guideline_terms').select('term, alt, defs').eq('term', t).maybeSingle()
  return (data as GuidelineTerm) ?? null
}

// ── 표 모음 ─────────────────────────────────────────────────────────────

export interface TableListItem extends TocEntry {
  table: TableIndexEntry
}

export async function listTables(
  db: SupabaseClient,
  opts: { volumeId?: number; q?: string } = {}
): Promise<TableListItem[]> {
  // PostgREST 는 한 번에 최대 1000행 — 나눠 읽는다
  const rows: Array<TocEntry & { table_index: TableIndexEntry[] }> = []
  for (let from = 0; ; from += 1000) {
    let query = db.from('guideline_sections').select(`${TOC_COLUMNS}, table_index`).neq('table_index', '[]')
    if (opts.volumeId) query = query.eq('volume_id', opts.volumeId)
    const { data, error } = await query.order('volume_id').order('sort_order').range(from, from + 999)
    if (error) throw new Error(error.message)
    rows.push(...((data ?? []) as typeof rows))
    if (!data || data.length < 1000) break
  }
  const q = opts.q?.trim().toLowerCase()
  return rows
    .flatMap(({ table_index, ...s }) => table_index.map((table) => ({ ...s, table })))
    .filter((t) => t.table.caption)
    .filter((t) => !q || `${t.table.caption} ${t.title}`.toLowerCase().includes(q))
}

// ── 시설정보 ─────────────────────────────────────────────────────────────

const FACILITY_COLUMNS =
  'code, type_key, name, addr, sido, sgg, completed_year, source_kind, sub_kind, branch, tel, specs'

export async function listFacilityTypes(db: SupabaseClient): Promise<FacilityType[]> {
  const { data, error } = await db.from('facility_types').select('*').order('sort_order')
  if (error) throw new Error(error.message)
  return (data ?? []) as FacilityType[]
}

export async function listFacilityStats(db: SupabaseClient): Promise<FacilityStat[]> {
  const { data, error } = await db
    .from('facility_stats')
    .select('type_label, total, krc_managed, local_managed, source')
    .order('sort_order')
  if (error) throw new Error(error.message)
  return (data ?? []) as FacilityStat[]
}

export interface FacilityFilter {
  type: string
  sido?: string
  sgg?: string
  q?: string
  page?: number
  pageSize?: number
}

export async function listFacilities(
  db: SupabaseClient,
  f: FacilityFilter
): Promise<{ rows: Facility[]; total: number }> {
  const size = f.pageSize ?? 50
  const page = Math.max(1, f.page ?? 1)
  let query = db
    .from('facilities')
    .select(FACILITY_COLUMNS, { count: 'exact' })
    .eq('type_key', f.type)
    .is('retired_at', null)
  if (f.sido) query = query.eq('sido', f.sido)
  if (f.sgg) query = query.eq('sgg', f.sgg)
  const q = f.q?.trim()
  if (q) {
    // or() 안의 값은 큰따옴표로 감싸 쉼표·괄호가 필터 문법으로 읽히지 않게 한다
    // (따옴표 안에서는 역슬래시가 한 번 풀리므로 LIKE 이스케이프용 역슬래시를 두 번 쓴다)
    const p = `"%${escapeLike(q.replace(/"/g, '')).replace(/\\/g, '\\\\')}%"`
    query = query.or(`name.ilike.${p},addr.ilike.${p}`)
  }
  const { data, error, count } = await query
    .order('sido')
    .order('sgg')
    .order('name')
    .range((page - 1) * size, page * size - 1)
  if (error) throw new Error(error.message)
  return { rows: (data ?? []) as Facility[], total: count ?? 0 }
}

/** CSV 내려받기용: 같은 조건, 최대 n 행 */
export async function listFacilitiesAll(db: SupabaseClient, f: Omit<FacilityFilter, 'page' | 'pageSize'>, max = 6000) {
  const out: Facility[] = []
  for (let page = 1; out.length < max; page++) {
    const { rows } = await listFacilities(db, { ...f, page, pageSize: 1000 })
    out.push(...rows)
    if (rows.length < 1000) break
  }
  return out.slice(0, max)
}

/** 시도 → 시군구 목록 (종류별). 1만여 행이라 지역 칸만 읽어 코드에서 묶는다 */
export async function facilityRegions(db: SupabaseClient, type: string): Promise<Map<string, string[]>> {
  const pairs: Array<{ sido: string | null; sgg: string | null }> = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('facilities')
      .select('sido, sgg')
      .eq('type_key', type)
      .is('retired_at', null)
      .order('code')
      .range(from, from + 999)
    if (error) throw new Error(error.message)
    pairs.push(...((data ?? []) as typeof pairs))
    if (!data || data.length < 1000) break
  }
  const map = new Map<string, Set<string>>()
  for (const { sido, sgg } of pairs) {
    if (!sido) continue
    if (!map.has(sido)) map.set(sido, new Set())
    if (sgg) map.get(sido)!.add(sgg)
  }
  return new Map(
    Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'ko'))
      .map(([k, v]) => [k, Array.from(v).sort((a, b) => a.localeCompare(b, 'ko'))])
  )
}

export async function getFacility(db: SupabaseClient, code: string): Promise<Facility | null> {
  const { data, error } = await db.from('facilities').select(FACILITY_COLUMNS).eq('code', code).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as Facility) ?? null
}

const TYPE_WORDS = /\s*(양배수장|양수장|배수장|저수지|취입보|방조제|관정|집수암거)\s*$/
const TYPE_FOR_WORD: Record<string, string> = {
  양배수장: '양배수장',
  양수장: '양배수장',
  배수장: '양배수장',
  저수지: '저수지',
  취입보: '취입보',
  방조제: '방조제',
  관정: '관정',
  집수암거: '집수암거',
}

/**
 * 검색어가 시설 이름이면 시설 카드로. '용천 저수지' → 이름 '용천'(같거나 그 이름으로 시작),
 * 끝의 종류 말이 있으면 그 종류를 앞에.
 */
export async function findFacilitiesByName(db: SupabaseClient, q: string, limit = 4): Promise<Facility[]> {
  const typeWord = TYPE_WORDS.exec(q)?.[1]
  const name = q.replace(TYPE_WORDS, '').replace(/\s+/g, '').trim()
  if (name.length < 2 || /^\d/.test(name)) return []
  let query = db
    .from('facilities')
    .select(FACILITY_COLUMNS)
    .ilike('name', `${escapeLike(name)}%`)
    .is('retired_at', null)
  if (typeWord) query = query.eq('type_key', TYPE_FOR_WORD[typeWord])
  const { data, error } = await query.limit(30)
  if (error) return []
  const rows = (data ?? []) as Facility[]
  rows.sort((a, b) => Number(b.name === name) - Number(a.name === name) || a.name.localeCompare(b.name, 'ko'))
  // 정확히 같은 이름이 있으면 그것만
  const exact = rows.filter((r) => r.name === name)
  return (exact.length ? exact : rows).slice(0, limit)
}

export function facilityKindLabel(f: Pick<Facility, 'type_key' | 'sub_kind'>): string {
  if (f.type_key === '양배수장' && f.sub_kind && f.sub_kind !== '미상') return `${f.sub_kind}장`
  return f.type_key
}

export async function getSyncState(db: SupabaseClient) {
  const { data } = await db.from('reference_sync_state').select('source, version, stats, synced_at')
  return new Map(
    ((data ?? []) as Array<{ source: string; version: string; stats: Record<string, unknown>; synced_at: string }>).map(
      (r) => [r.source, r]
    )
  )
}
