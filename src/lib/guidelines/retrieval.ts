/**
 * AI 질문 근거: 조사설계실무요령 절 + 시설 제원 (서버 전용).
 *
 * 임베딩 없이 낱말로 찾는다(법령 낱말 검색과 같은 계획의 keywords 를 쓴다).
 * 절 본문은 길어서(최대 8만 자) 낱말이 가장 많이 몰린 구간만 잘라 근거로 넣는다.
 * 시설은 질문이 시설을 묻는 말(제원·저수량·위치 …)을 담고 있을 때 낱말을 시설 이름으로 맞춰 보고
 * ('연봉2제' → '연봉2' 처럼 끝의 '제'·'지'와 종류 말을 뗀 표기까지), 제원은 표 그대로 넘긴다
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

/** 시설 이름 낱말 끝의 조사 (긴 것부터) */
const NAME_PARTICLES = ['에서', '으로', '은', '는', '이', '가', '을', '를', '의', '에', '와', '과', '도', '로']
const TYPE_WORDS = ['양배수장', '양수장', '배수장', '저수지', '취입보', '방조제', '관정', '집수암거']
/**
 * 시설을 묻는 질문으로 볼 낱말. 이게 없으면(그리고 시설 종류·검색 계획의 시설명도 없으면)
 * 질문 속 낱말을 시설 이름으로 찾지 않는다 — '기준', '필댐' 같은 말이 우연히 시설 이름과 겹치는 것을 막는다.
 */
const FACILITY_INTENT = /제원|시설|저수량|유역|수혜|만수|제체|제당|제방|홍수위|사수위|양수량|배수량|준공|위치|어디|관리|지사|규모|높이|길이|용량|펌프|월류|언체|심도|마루폭|한발|빈도|형식|구조/
/** 시설 이름 후보에서 뺄 흔한 말 */
const NAME_STOP = new Set(['제원', '시설', '시설정보', '위치', '규모', '높이', '길이', '용량', '기준', '방법', '어디', '얼마', '무엇', '알려', '관리', '지사', '정보', '현황', '준공', '준공년도', '연도', '형식', '구조', '저수량', '총저수량', '유효저수량', '유역면적', '수혜면적', '만수면적', '홍수위', '만수위', '사수위', '제체', '제당', '제방', '펌프', '양수량', '배수량', '그럼', '그러면', '그거', '거기', '이곳', '같은', '다른', '전체', '각각', '비교', '차이', '수문', '용수', '배수', '대수', '결정', '설계', '계획', '공사', '사업', '지구'])

function stripParticle(w: string): string {
  for (const p of NAME_PARTICLES) if (w.length > p.length + 1 && w.endsWith(p)) return w.slice(0, -p.length)
  return w
}

/** 낱말 하나에서 나올 수 있는 시설 이름 표기: 그대로, 종류 말 뗀 것, 끝의 '제'·'지' 뗀 것 ('연봉2제' → '연봉2') */
function nameVariants(w: string): string[] {
  const out = new Set<string>()
  const add = (x: string) => {
    const t = x.trim()
    if (t.length >= 2 && !NAME_STOP.has(t) && !TYPE_WORDS.includes(t) && !/^\d+$/.test(t)) out.add(t)
  }
  add(w)
  for (const tw of TYPE_WORDS) if (w.endsWith(tw)) add(w.slice(0, -tw.length))
  for (const base of Array.from(out)) if (/[제지]$/.test(base)) add(base.slice(0, -1))
  return Array.from(out)
}

/**
 * 질문(과 앞선 질문)에서 시설 이름 후보를 만든다.
 *
 * - plannerNames 가 배열이면(검색 계획 모델이 대화 맥락을 보고 시설명을 뽑은 경우) 그 이름과,
 *   질문에 '○○ 저수지'처럼 이름 + 종류로 적힌 것만 쓴다. 흔한 낱말이 시설 이름과 겹치는 것을 막는다.
 * - undefined 면(검색 계획 없이 찾을 때) 시설을 묻는 말이 있을 때 질문 낱말을 모두 후보로 본다.
 */
export function facilityCandidates(text: string, plannerNames?: string[]): string[] {
  const out = new Set<string>()
  for (const n of plannerNames ?? []) for (const v of nameVariants(n.replace(/\s+/g, ''))) out.add(v)
  for (const m of facilityMentions(text)) for (const v of nameVariants(m.name)) out.add(v)
  const hasIntent = FACILITY_INTENT.test(text) || TYPE_WORDS.some((t) => text.includes(t))
  const tokens = text
    .replace(/[「」"'“”‘’()[\]{},.?!:;·~\n]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(stripParticle)
  if (plannerNames) {
    // '연봉2제'처럼 한글 + 숫자로 된 낱말은 흔한 말과 겹치지 않으므로 계획에 없어도 후보로 둔다.
    if (hasIntent) for (const t of tokens) if (/^[가-힣]+\d+[가-힣]?$/.test(t)) for (const v of nameVariants(t)) out.add(v)
    return Array.from(out).slice(0, 40)
  }
  if (!hasIntent) return Array.from(out)
  tokens.forEach((t, i) => {
    for (const v of nameVariants(t)) out.add(v)
    // '연봉 2제'처럼 띄어 쓴 이름(뒤 낱말이 숫자로 시작하거나 '제'·'지'로 끝나는 짧은 말일 때)
    const next = tokens[i + 1]
    if (next && next.length <= 4 && (/^\d/.test(next) || /[제지]$/.test(next))) for (const v of nameVariants(t + next)) out.add(v)
  })
  return Array.from(out).slice(0, 40)
}

export async function searchFacilities(
  db: SupabaseClient,
  text: string,
  limit = 3,
  /** 검색 계획 모델이 뽑은 시설명. 계획 없이 찾을 때는 undefined */
  plannerNames?: string[]
): Promise<FacilityMatch[]> {
  const candidates = facilityCandidates(text, plannerNames)
  if (!candidates.length) return []
  // 질문에 적힌 종류(저수지·양수장 …)와 맞는 시설을 앞에 둔다.
  const typeHints = new Set(facilityMentions(text).map((m) => m.typeKey))
  for (const tw of TYPE_WORDS) if (text.includes(tw)) typeHints.add(TYPE_KEY[tw])
  try {
    const [{ data: types }, { data }] = await Promise.all([
      db.from('facility_types').select('key, columns'),
      db
        .from('facilities')
        .select('code, type_key, name, addr, sido, sgg, completed_year, source_kind, sub_kind, branch, tel, specs')
        .in('name', candidates)
        .is('retired_at', null)
        .limit(30),
    ])
    const columnsOf = new Map(((types ?? []) as Array<{ key: string; columns: Array<[string, string]> }>).map((t) => [t.key, t.columns]))
    const rank = (f: Facility) =>
      (typeHints.has(f.type_key) ? 0 : 10) + candidates.indexOf(f.name) / 100 - f.name.length / 1000
    const found = ((data ?? []) as Facility[]).sort((a, b) => rank(a) - rank(b))
    // 종류를 말했으면 그 종류만(맞는 게 있을 때)
    const typed = typeHints.size ? found.filter((f) => typeHints.has(f.type_key)) : []
    return (typed.length ? typed : found).slice(0, limit).map((f) => ({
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
