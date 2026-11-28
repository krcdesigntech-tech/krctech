/**
 * 조사설계실무요령 대시보드 원본 파일 → DB 행.
 *
 * 원본(GitHub Pages)은 `window.KRC_DATA = {...}` 꼴의 자동 생성 스크립트로 자료를 싣는다.
 * 스크립트를 실행하지 않고 대입문 오른쪽 JSON 만 잘라 읽는다.
 *
 * 순수 함수만 둔다(네트워크·DB 없음) — scripts/ingest-guidelines.mjs 와 테스트가 함께 쓴다.
 */

import { createHash } from 'node:crypto'
import type { Block, FacilitySpec, Run, TableBlock, TableIndexEntry } from './types'

export const ORIGIN_BASE = 'https://ehdgur3gh-a11y.github.io/Guideline_Dashboard'

// ── 원본 자료 모양 ───────────────────────────────────────────────────────

export interface RawSection {
  id: string
  num: string
  level: number
  chapter?: number | string
  title: string
  page?: number
  pdf?: number
  pdf_approx?: boolean
  page_between?: [number, number]
  pdf_blocks?: Record<string, number>
  blocks: Block[]
}

export interface RawVolume {
  id: number
  name: string
  year?: number
  pdf_pages?: number
  pdf_img?: { w: number; h: number }
  sections: RawSection[]
}

export interface RawGuidelineData {
  vols: RawVolume[]
}

export interface RawTerm {
  t: string
  alt?: string
  defs: Array<{ d: string; id: string; bi?: number }>
}

export interface RawGlossary {
  terms: RawTerm[]
  rawris?: string
}

/** fac.js 의 한 행: fields 순서와 같다 */
export type RawFacilityRow = [
  string, // code
  string, // name
  string, // addr
  string, // sido
  string, // sgg
  string, // done (준공년도)
  string, // kind (주수원 등)
  string, // sub (양수/배수)
  string, // jisa
  string, // tel
  Array<string | number | null>, // vals
  number[], // warn (의심 값 위치)
]

export interface RawFacilityType {
  key: string
  label: string
  cols: Array<[string, string]>
  rows: RawFacilityRow[]
}

export interface RawFacilityData {
  fields: string[]
  types: RawFacilityType[]
  guide: Record<string, Array<[string, string]>>
  dates: Record<string, string>
  present: { source: string; rows: Array<[string, number, number, number]>; total: number[] }
  source: string
}

// ── 스크립트 읽기 ────────────────────────────────────────────────────────

/** `window.NAME = {...};` 에서 JSON 부분을 읽는다. 형식이 다르면 오류. */
export function extractAssignedJson<T>(js: string, name: string): T {
  const marker = `window.${name}=`
  let at = js.indexOf(marker)
  let len = marker.length
  if (at < 0) {
    const m = new RegExp(`window\\.${name}\\s*=\\s*`).exec(js)
    if (!m) throw new Error(`${name} 대입문을 찾지 못했습니다`)
    at = m.index
    len = m[0].length
  }
  let body = js.slice(at + len).trim()
  body = body.replace(/;\s*$/, '')
  // 대입문 뒤에 다른 문장이 오면 마지막 '}' 까지만
  const end = body.lastIndexOf('}')
  if (end < 0) throw new Error(`${name} 자료 끝을 찾지 못했습니다`)
  return JSON.parse(body.slice(0, end + 1)) as T
}

/** index.html 의 `<script src="data/data.js?v=abc">` → { 'data/data.js': 'abc' } */
export function extractVersions(html: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /src="([^"?]+)\?v=([0-9a-f]+)"/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) out[m[1]] = m[2]
  return out
}

/** app.js 안의 `data/fac.js?v=abc` (시설 자료는 처음 열 때 불러오므로 html 에 없다) */
export function extractFacVersion(appJs: string): string | null {
  const m = /data\/fac\.js\?v=([0-9a-f]+)/.exec(appJs)
  return m ? m[1] : null
}

// ── 실무요령 ─────────────────────────────────────────────────────────────

function runText(r: Run): string {
  if (typeof r === 'string') return r
  if ('eq' in r) return r.eq
  if ('sup' in r) return r.sup
  return r.sub
}

function cellText(c: TableBlock['cells'][number]): string {
  return c.runs ? c.runs.map(runText).join('') : c.text
}

/** 검색용 글: 문단, 표 제목·셀, 그림 제목. 빈칸은 하나로 */
export function blocksPlainText(title: string, blocks: Block[]): string {
  const parts: string[] = [title]
  for (const b of blocks) {
    if (b.t === 'p') parts.push(b.text)
    else if (b.t === 'table') {
      if (b.caption) parts.push(b.caption)
      for (const c of b.cells) if (c.text.trim()) parts.push(cellText(c))
    } else if (b.t === 'fig' && b.caption) parts.push(b.caption)
  }
  return parts.join('\n').replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()
}

/** 표 모음용 목록: 한 칸짜리 글상자는 뺀다 */
export function tableIndex(blocks: Block[]): TableIndexEntry[] {
  const out: TableIndexEntry[] = []
  blocks.forEach((b, bi) => {
    if (b.t !== 'table') return
    if (b.rows * b.cols <= 1 && !b.caption) return
    out.push({ bi, caption: b.caption?.trim() || null, rows: b.rows, cols: b.cols })
  })
  return out
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export interface VolumeRow {
  id: number
  name: string
  edition_year: number | null
  pdf_pages: number | null
  page_w: number | null
  page_h: number | null
  section_count: number
}

export interface SectionRow {
  id: string
  volume_id: number
  sort_order: number
  num: string
  level: number
  chapter: string | null
  title: string
  print_page: number | null
  pdf_page: number | null
  pdf_approx: boolean
  page_between: number[] | null
  pdf_blocks: Record<string, number> | null
  blocks: Block[]
  table_index: TableIndexEntry[]
  plain_text: string
  content_hash: string
}

export function volumeRow(v: RawVolume): VolumeRow {
  return {
    id: v.id,
    name: v.name,
    edition_year: v.year ?? null,
    pdf_pages: v.pdf_pages ?? null,
    page_w: v.pdf_img?.w ?? null,
    page_h: v.pdf_img?.h ?? null,
    section_count: v.sections.length,
  }
}

export function sectionRows(v: RawVolume): SectionRow[] {
  return v.sections.map((s, i) => {
    const row: Omit<SectionRow, 'content_hash'> = {
      id: s.id,
      volume_id: v.id,
      sort_order: i,
      num: s.num,
      level: s.level,
      chapter: s.chapter == null ? null : String(s.chapter),
      title: s.title,
      print_page: s.page ?? null,
      pdf_page: s.pdf ?? null,
      pdf_approx: !!s.pdf_approx,
      page_between: s.page_between ?? null,
      pdf_blocks: s.pdf_blocks ?? null,
      blocks: s.blocks,
      table_index: tableIndex(s.blocks),
      plain_text: blocksPlainText(s.title, s.blocks),
    }
    return { ...row, content_hash: sha(JSON.stringify(row)) }
  })
}

export interface TermRow {
  term: string
  alt: string | null
  defs: RawTerm['defs']
}

export function termRows(g: RawGlossary): TermRow[] {
  return g.terms.map((t) => ({ term: t.t, alt: t.alt?.trim() || null, defs: t.defs }))
}

// ── 시설정보 ─────────────────────────────────────────────────────────────

export interface FacilityTypeRow {
  key: string
  label: string
  columns: Array<[string, string]>
  guide_section_ids: string[]
  data_date: string | null
  sort_order: number
  facility_count: number
}

export interface FacilityRow {
  code: string
  type_key: string
  name: string
  addr: string | null
  sido: string | null
  sgg: string | null
  completed_year: string | null
  source_kind: string | null
  sub_kind: string | null
  branch: string | null
  tel: string | null
  specs: Record<string, FacilitySpec>
  retired_at: null
}

/** 원본 guide 키(저수지·양수·배수…)를 시설 종류 키로 모은다. 양배수장 = 양수 + 배수 */
export function guideIdsFor(typeKey: string, guide: RawFacilityData['guide']): string[] {
  const keys = typeKey === '양배수장' ? ['양수', '배수', '양배수장'] : [typeKey]
  const ids = keys.flatMap((k) => (guide[k] ?? []).map(([id]) => id))
  return Array.from(new Set(ids))
}

const blank = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)

export function facilityTypeRows(f: RawFacilityData): FacilityTypeRow[] {
  return f.types.map((t, i) => ({
    key: t.key,
    label: t.label,
    columns: t.cols,
    guide_section_ids: guideIdsFor(t.key, f.guide),
    data_date: f.dates[t.key] ?? null,
    sort_order: i,
    facility_count: t.rows.length,
  }))
}

export function facilityRow(t: RawFacilityType, r: RawFacilityRow): FacilityRow {
  const [code, name, addr, sido, sgg, done, kind, sub, jisa, tel, vals, warn] = r
  const suspect = new Set(warn ?? [])
  const specs: Record<string, FacilitySpec> = {}
  t.cols.forEach(([label, unit], i) => {
    const v = vals?.[i]
    if (v === undefined) return
    specs[label] = { v: v === '' ? null : v, u: unit, ...(suspect.has(i) ? { suspect: true } : {}) }
  })
  return {
    code,
    type_key: t.key,
    name: name.trim(),
    addr: blank(addr),
    sido: blank(sido),
    sgg: blank(sgg),
    completed_year: blank(done),
    source_kind: blank(kind),
    sub_kind: blank(sub),
    branch: blank(jisa),
    tel: blank(tel),
    specs,
    retired_at: null,
  }
}

export function facilityRows(f: RawFacilityData): FacilityRow[] {
  return f.types.flatMap((t) => t.rows.map((r) => facilityRow(t, r)))
}

export interface FacilityStatRow {
  type_label: string
  total: number
  krc_managed: number
  local_managed: number
  sort_order: number
  source: string
}

export function facilityStatRows(f: RawFacilityData): FacilityStatRow[] {
  return f.present.rows.map(([label, total, krc, local], i) => ({
    type_label: label,
    total,
    krc_managed: krc,
    local_managed: local,
    sort_order: i,
    source: f.present.source,
  }))
}
