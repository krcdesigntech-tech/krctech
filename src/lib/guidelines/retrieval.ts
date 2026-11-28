/**
 * AI 질문 근거: 조사설계실무요령 절 + 시설 제원 (서버 전용).
 *
 * 임베딩 없이 낱말로 찾는다(법령 낱말 검색과 같은 계획의 keywords 를 쓴다).
 * 절 본문은 길어서(최대 8만 자) 낱말이 가장 많이 몰린 구간만 잘라 근거로 넣는다.
 * 시설은 질문에 '○○ 저수지'처럼 이름 + 종류가 있을 때만 찾고, 제원은 표 그대로 넘긴다
 * (모델이 숫자를 지어내지 않도록).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { escapeLike } from '@/lib/retrieval/keyword-core'
import type { Facility } from './types'

export interface GuidelineMatch {
  section_id: string
  volume_id: number
  volume_name: string
  num: string
  title: string
  print_page: number | null
  excerpt: string
  score: number
}

export interface FacilityMatch {
  code: string
  name: string
  type_key: string
  region: string
  /** 근거 본문(모델에 넘기는 글) */
  content: string
}

const VOLUME_NAMES: Record<number, string> = {
  1: '농어촌용수',
  2: '배수개선',
  3: '경지정리',
  4: '간척',
  5: '수문',
  6: '품셈',
  7: '부록',
}

function countOf(hay: string, needle: string): number {
  if (!needle) return 0
  let n = 0
  let i = 0
  while ((i = hay.indexOf(needle, i)) >= 0) {
    n++
    i += needle.length
  }
  return n
}

/** 낱말이 가장 많이(종류 우선) 들어 있는 size 글자 구간 */
export function excerptAround(text: string, keywords: string[], size = 900): string {
  const flat = text.replace(/[ \t]+/g, ' ')
  if (flat.length <= size) return flat.trim()
  const kws = keywords.filter(Boolean)
  const positions: Array<{ at: number; k: number }> = []
  kws.forEach((kw, k) => {
    let i = 0
    while ((i = flat.indexOf(kw, i)) >= 0 && positions.length < 400) {
      positions.push({ at: i, k })
      i += kw.length
    }
  })
  if (!positions.length) return flat.slice(0, size).trim() + '…'
  positions.sort((a, b) => a.at - b.at)
  let best = { start: 0, kinds: -1, hits: -1 }
  for (const p of positions) {
    const start = Math.max(0, p.at - Math.floor(size / 4))
    const inside = positions.filter((q) => q.at >= start && q.at < start + size)
    const kinds = new Set(inside.map((q) => q.k)).size
    if (kinds > best.kinds || (kinds === best.kinds && inside.length > best.hits)) best = { start, kinds, hits: inside.length }
  }
  const end = Math.min(flat.length, best.start + size)
  return (best.start > 0 ? '…' : '') + flat.slice(best.start, end).trim() + (end < flat.length ? '…' : '')
}

/**
 * 절 점수: 제목에 든 낱말 4점, 본문에 든 낱말 종류 2점 + 등장 횟수(낱말마다 최대 3).
 * 낱말 한 종류만 본문에 스치듯 나온 절은 근거로 쓰지 않는다(minKinds).
 */
export function scoreGuideline(title: string, text: string, keywords: string[]): { score: number; kinds: number } {
  let score = 0
  let kinds = 0
  for (const kw of keywords) {
    const inTitle = title.includes(kw)
    const n = countOf(text, kw)
    if (inTitle) score += 4
    if (n > 0 || inTitle) {
      kinds++
      score += 2 + Math.min(n, 3)
    }
  }
  return { score, kinds }
}

interface SectionRow {
  id: string
  volume_id: number
  num: string
  title: string
  level: number
  print_page: number | null
  plain_text: string
}

const PER_QUERY = 25
const MAX_KEYWORDS = 5

export async function searchGuidelines(
  db: SupabaseClient,
  keywords: string[],
  limit = 3
): Promise<GuidelineMatch[]> {
  const kws = Array.from(new Set(keywords.map((k) => k.trim()).filter((k) => k.length >= 2))).slice(0, MAX_KEYWORDS)
  if (!kws.length) return []
  try {
    const results = await Promise.all(
      kws.map((kw) =>
        db
          .from('guideline_sections')
          .select('id, volume_id, num, title, level, print_page, plain_text')
          .ilike('plain_text', `%${escapeLike(kw)}%`)
          .gt('level', 1) // 장 머리(본문 없음)는 빼고 절만
          .limit(PER_QUERY)
      )
    )
    const byId = new Map<string, SectionRow>()
    for (const r of results) for (const row of (r.error ? [] : r.data ?? []) as SectionRow[]) byId.set(row.id, row)
    const minKinds = Math.min(2, kws.length)
    return Array.from(byId.values())
      .map((s) => {
        const body = s.plain_text.slice(s.plain_text.indexOf('\n') + 1)
        const { score, kinds } = scoreGuideline(s.title, body, kws)
        return { s, body, score, kinds }
      })
      .filter((x) => x.kinds >= minKinds)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ s, body, score }) => ({
        section_id: s.id,
        volume_id: s.volume_id,
        volume_name: VOLUME_NAMES[s.volume_id] ?? '',
        num: s.num,
        title: s.title,
        print_page: s.print_page,
        excerpt: excerptAround(body, kws),
        score,
      }))
  } catch {
    return [] // 테이블이 없거나 조회 실패 — 법령·자료만으로 답변
  }
}

const TYPE_WORD = /([가-힣A-Za-z0-9]{2,12}?)\s?(양배수장|양수장|배수장|저수지|취입보|방조제|관정|집수암거)/g
const TYPE_KEY: Record<string, string> = {
  양배수장: '양배수장',
  양수장: '양배수장',
  배수장: '양배수장',
  저수지: '저수지',
  취입보: '취입보',
  방조제: '방조제',
  관정: '관정',
  집수암거: '집수암거',
}
/** '농업용 저수지', '신규 저수지'처럼 이름이 아닌 꾸밈말 */
const NOT_NAMES = new Set(['농업용', '신규', '기존', '소규모', '대규모', '일반', '해당', '인근', '주변', '모든', '전국', '공사', '관리', '노후', '농촌', '지구'])

/** 질문에서 '용천 저수지', '대지양수장' 같은 시설 이름 후보 */
export function facilityMentions(question: string): Array<{ name: string; typeKey: string }> {
  const out: Array<{ name: string; typeKey: string }> = []
  const re = new RegExp(TYPE_WORD.source, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(question))) {
    const name = m[1].replace(/(의|은|는|이|가|을|를)$/, '')
    if (name.length < 2 || NOT_NAMES.has(name) || /^\d+$/.test(name)) continue
    if (!out.some((o) => o.name === name && o.typeKey === TYPE_KEY[m![2]])) out.push({ name, typeKey: TYPE_KEY[m[2]] })
    if (out.length >= 3) break
  }
  return out
}

export function facilityContent(f: Facility, columns: Array<[string, string]>): string {
  const lines = [
    `시설명: ${f.name} (${f.type_key}${f.sub_kind ? `·${f.sub_kind}` : ''})`,
    `위치: ${f.addr ?? [f.sido, f.sgg].filter(Boolean).join(' ')}`,
    `준공년도: ${f.completed_year ?? '미상'} / 관리: ${f.branch ? `${f.branch}지사` : '-'}`,
  ]
  for (const [label, unit] of columns) {
    const s = f.specs[label]
    if (!s || s.v === null || s.v === '' || s.v === 0) continue
    lines.push(`${label}: ${s.v}${unit ? ` ${unit}` : ''}${s.suspect ? ' (원자료 확인 필요)' : ''}`)
  }
  return lines.join('\n')
}

export async function searchFacilities(db: SupabaseClient, question: string, limit = 3): Promise<FacilityMatch[]> {
  const mentions = facilityMentions(question)
  if (!mentions.length) return []
  try {
    const { data: types } = await db.from('facility_types').select('key, columns')
    const columnsOf = new Map(((types ?? []) as Array<{ key: string; columns: Array<[string, string]> }>).map((t) => [t.key, t.columns]))
    const found: Facility[] = []
    for (const { name, typeKey } of mentions) {
      const { data } = await db
        .from('facilities')
        .select('code, type_key, name, addr, sido, sgg, completed_year, source_kind, sub_kind, branch, tel, specs')
        .eq('type_key', typeKey)
        .eq('name', name)
        .is('retired_at', null)
        .limit(limit)
      for (const f of (data ?? []) as Facility[]) if (!found.some((x) => x.code === f.code)) found.push(f)
    }
    return found.slice(0, limit).map((f) => ({
      code: f.code,
      name: f.name,
      type_key: f.type_key,
      region: [f.sido, f.sgg].filter(Boolean).join(' '),
      content: facilityContent(f, columnsOf.get(f.type_key) ?? []),
    }))
  } catch {
    return []
  }
}
