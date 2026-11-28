/** 실무요령 본문 블록 (원본 data.js 형식 그대로 DB jsonb 에 들어간다) */

/** 글 조각: 그냥 글, 수식(HWP 수식 스크립트), 위첨자, 아래첨자 */
export type Run = string | { eq: string } | { sup: string } | { sub: string }

export interface ParagraphBlock {
  t: 'p'
  text: string
  runs?: Run[]
  /** 앞 표의 제목으로 옮겨 그리는 문단 */
  caption_of_prev?: boolean
}

export interface TableCell {
  r: number
  c: number
  rs: number
  cs: number
  text: string
  runs?: Run[]
}

export interface TableBlock {
  t: 'table'
  rows: number
  cols: number
  cells: TableCell[]
  caption?: string
}

export interface FigureBlock {
  t: 'fig'
  caption?: string
}

export type Block = ParagraphBlock | TableBlock | FigureBlock

export interface TableIndexEntry {
  bi: number
  caption: string | null
  rows: number
  cols: number
}

export interface GuidelineVolume {
  id: number
  name: string
  edition_year: number | null
  pdf_pages: number | null
  page_w: number | null
  page_h: number | null
  section_count: number
}

export interface TocEntry {
  id: string
  volume_id: number
  sort_order: number
  num: string
  level: number
  title: string
  print_page: number | null
  pdf_page: number | null
}

export interface GuidelineSection extends TocEntry {
  chapter: string | null
  pdf_approx: boolean
  page_between: number[] | null
  pdf_blocks: Record<string, number> | null
  blocks: Block[]
  table_index: TableIndexEntry[]
}

export interface GuidelineTerm {
  term: string
  alt: string | null
  defs: Array<{ d: string; id: string; bi?: number }>
}

export interface FacilitySpec {
  v: string | number | null
  u: string
  suspect?: boolean
}

export interface FacilityType {
  key: string
  label: string
  columns: Array<[string, string]>
  guide_section_ids: string[]
  data_date: string | null
  sort_order: number
  facility_count: number
}

export interface Facility {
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
}

export interface FacilityStat {
  type_label: string
  total: number
  krc_managed: number
  local_managed: number
  source: string | null
}
