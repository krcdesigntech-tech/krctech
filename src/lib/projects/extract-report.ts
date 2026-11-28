import {
  LAND_TYPES,
  PROJECT_TYPES,
  SIDO,
  STRUCTURES,
  type LandType,
  type ProjectType,
  type StructureKind,
} from './conditions'

/** 실시설계 전체가 아니라 개요·조서만 올린다는 전제의 요청 한도. */
export const MAX_EXTRACT_FILES = 2
export const MAX_EXTRACT_BYTES = 4 * 1024 * 1024
export const MAX_EXTRACT_CHARS = 40000

const STANDARD_NOTE = '문서에 적힌 값만 채웠습니다. 빈칸은 직접 확인해 주세요.'

const SIDO_ALIASES: Array<[string, (typeof SIDO)[number]]> = [
  ['서울특별시', '서울특별시'],
  ['부산광역시', '부산광역시'],
  ['대구광역시', '대구광역시'],
  ['인천광역시', '인천광역시'],
  ['광주광역시', '광주광역시'],
  ['대전광역시', '대전광역시'],
  ['울산광역시', '울산광역시'],
  ['세종특별자치시', '세종특별자치시'],
  ['강원특별자치도', '강원특별자치도'],
  ['전북특별자치도', '전북특별자치도'],
  ['제주특별자치도', '제주특별자치도'],
  ['전라남도', '전라남도'],
  ['전라북도', '전북특별자치도'],
  ['충청북도', '충청북도'],
  ['충청남도', '충청남도'],
  ['경상북도', '경상북도'],
  ['경상남도', '경상남도'],
  ['경기도', '경기도'],
  ['강원도', '강원특별자치도'],
  ['제주도', '제주특별자치도'],
  ['세종시', '세종특별자치시'],
  ['서울', '서울특별시'],
  ['부산', '부산광역시'],
  ['대구', '대구광역시'],
  ['인천', '인천광역시'],
  ['광주', '광주광역시'],
  ['대전', '대전광역시'],
  ['울산', '울산광역시'],
  ['세종', '세종특별자치시'],
  ['전남', '전라남도'],
  ['전북', '전북특별자치도'],
  ['충북', '충청북도'],
  ['충남', '충청남도'],
  ['경북', '경상북도'],
  ['경남', '경상남도'],
  ['강원', '강원특별자치도'],
  ['제주', '제주특별자치도'],
  ['경기', '경기도'],
]

const LAND_ALIASES: Record<string, LandType> = {
  forest: 'forest',
  산지: 'forest',
  임야: 'forest',
  farmland: 'farmland',
  농지: 'farmland',
  전: 'farmland',
  답: 'farmland',
  과수원: 'farmland',
  river: 'river',
  하천: 'river',
  하천구역: 'river',
  구거: 'river',
  public_water: 'public_water',
  공유수면: 'public_water',
  park_wetland: 'park_wetland',
  자연공원: 'park_wetland',
  습지: 'park_wetland',
  습지보전지역: 'park_wetland',
  military: 'military',
  군사: 'military',
  군사시설: 'military',
  군사기지: 'military',
  군사보호구역: 'military',
  buried_heritage: 'buried_heritage',
  매장유산: 'buried_heritage',
  매장문화재: 'buried_heritage',
  heritage: 'heritage',
  문화유산: 'heritage',
  문화재: 'heritage',
  greenbelt: 'greenbelt',
  개발제한구역: 'greenbelt',
  그린벨트: 'greenbelt',
  urban_plan: 'urban_plan',
  도시계획: 'urban_plan',
  관리계획: 'urban_plan',
}

const STRUCTURE_ALIASES: Record<string, StructureKind> = {
  dam: 'dam',
  댐: 'dam',
  weir: 'weir',
  보: 'weir',
  pump: 'pump',
  양배수장: 'pump',
  배수장: 'pump',
  양수장: 'pump',
  canal: 'canal',
  수로: 'canal',
  농수로: 'canal',
  용수로: 'canal',
  road: 'road',
  도로: 'road',
  bridge: 'bridge',
  교량: 'bridge',
  other: 'other',
  기타: 'other',
}

const MARKERS: Array<{ text: string; max: number }> = [
  { text: '사업개요', max: 4 },
  { text: '공사개요', max: 2 },
  { text: '편입용지', max: 4 },
  { text: '지목', max: 3 },
  { text: '총사업비', max: 3 },
  { text: '사업비', max: 2 },
  { text: '저수용량', max: 2 },
  { text: '저수량', max: 2 },
  { text: '제방', max: 2 },
  { text: '둑높', max: 2 },
  { text: '양수량', max: 2 },
  { text: '사업기간', max: 2 },
  { text: '사업위치', max: 2 },
]

export interface ReportExtraction {
  name: string | null
  description: string | null
  project_type: ProjectType | null
  sido: string | null
  sigungu: string | null
  land_types: LandType[]
  structures: StructureKind[]
  forest_area_ha: number | null
  farmland_area_ha: number | null
  river_distance_m: number | null
  site_area_m2: number | null
  budget_eok: number | null
  excavation_depth_m: number | null
  road_length_m: number | null
  road_width_m: number | null
  pump_capacity_m3_day: number | null
  reservoir_capacity_m3: number | null
  embankment_height_m: number | null
  canal_length_m: number | null
  start_date: string | null
  end_date: string | null
  missing: string[]
  notes: string[]
}

export const REPORT_EXTRACTION_SYSTEM = `당신은 농어촌정비사업 보고서에서 사업 조건을 옮기는 추출기다.
적혀 있지 않은 값은 null 이다. 추측하지 않는다.
사용자가 보완한 내용으로 적은 값도 본문에 있는 것과 같이 사용한다.
군사기지, 문화유산, 매장유산, 개발제한구역, 공원, 습지는 그 단어가 본문에 있을 때만 land_types에 넣는다.
산지전용·농지전용 여부와 같은 인허가 결론은 쓰지 않는다.
description 은 위치와 규모를 한두 문장으로만 적는다.
JSON 객체만 답한다.`

export function reportExtractionUser(text: string): string {
  return `다음 보고서 본문에서 사업 입력값을 추출하라.
단위:
- site_area_m2 는 제곱미터. ha 로만 있으면 숫자 뒤에 ha 를 붙여라.
- forest_area_ha, farmland_area_ha 는 헥타르.
- budget_eok 는 억원. 원 단위면 숫자 뒤에 원을 붙여라.
- pump_capacity_m3_day 는 ㎥/일.
- 날짜는 YYYY-MM-DD.
- project_type 은 다음 중 하나 또는 null: ${PROJECT_TYPES.join(', ')}
- land_types 키: ${LAND_TYPES.join(', ')}
- structures 키: ${STRUCTURES.join(', ')}
- 지목 전·답·과수원은 farmland, 임야는 forest, 하천·구거는 river.

{
  "name": null,
  "description": null,
  "project_type": null,
  "sido": null,
  "sigungu": null,
  "land_types": [],
  "structures": [],
  "forest_area_ha": null,
  "farmland_area_ha": null,
  "river_distance_m": null,
  "site_area_m2": null,
  "budget_eok": null,
  "excavation_depth_m": null,
  "road_length_m": null,
  "road_width_m": null,
  "pump_capacity_m3_day": null,
  "reservoir_capacity_m3": null,
  "embankment_height_m": null,
  "canal_length_m": null,
  "start_date": null,
  "end_date": null,
  "missing": [],
  "notes": []
}

본문:
${text}`
}

/** 긴 실시설계에서 개요·조서 주변만 남긴다. 짧은 글은 그대로 둔다. */
export function focusReportText(text: string, limit = MAX_EXTRACT_CHARS): string {
  const clean = text.replace(/\u0000/g, '').replace(/\r/g, '').trim()
  if (clean.length <= limit) return clean

  const ranges: Array<{ start: number; end: number }> = []
  for (const marker of MARKERS) {
    let from = 0
    let hits = 0
    while (from < clean.length && hits < marker.max) {
      const at = clean.indexOf(marker.text, from)
      if (at < 0) break
      ranges.push({
        start: Math.max(0, at - 700),
        end: Math.min(clean.length, at + marker.text.length + 1800),
      })
      from = at + marker.text.length
      hits += 1
    }
  }
  if (!ranges.length) return clean.slice(0, limit)

  ranges.push({ start: 0, end: Math.min(2500, clean.length) })
  ranges.sort((a, b) => a.start - b.start)
  const merged: Array<{ start: number; end: number }> = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (!last || range.start > last.end) merged.push({ ...range })
    else last.end = Math.max(last.end, range.end)
  }

  let out = ''
  for (const range of merged) {
    const chunk = clean.slice(range.start, range.end).trim()
    if (!chunk) continue
    const next = out ? `${out}\n\n…\n\n${chunk}` : chunk
    if (next.length > limit) {
      const room = limit - out.length
      if (room > 80) out = `${out}${out ? '\n\n…\n\n' : ''}${chunk.slice(0, room)}`.slice(0, limit)
      break
    }
    out = next
  }
  return out.trim()
}

export function canonicalizeSido(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\s+/g, '')
  if (!text) return null
  const aliases = [...SIDO_ALIASES].sort((a, b) => b[0].length - a[0].length)
  for (const [alias, name] of aliases) {
    if (text.includes(alias)) return name
  }
  return null
}

export function canonicalizeSigungu(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let text = raw.replace(/\s+/g, ' ').trim()
  if (!text) return null
  const aliases = [...SIDO_ALIASES].sort((a, b) => b[0].length - a[0].length)
  for (const [alias] of aliases) {
    if (text.replace(/\s+/g, '').startsWith(alias)) {
      text = text.replace(/\s+/g, '').slice(alias.length).trim()
      break
    }
  }
  const found = text.match(/([가-힣]{1,12}(?:시|군|구))/)
  const value = (found ? found[1] : text).slice(0, 40).trim()
  return value || null
}

export function canonicalizeProjectType(raw: unknown): ProjectType | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if ((PROJECT_TYPES as readonly string[]).includes(trimmed)) return trimmed as ProjectType
  const text = trimmed.replace(/\s+/g, '')
  for (const type of PROJECT_TYPES) {
    if (text === type.replace(/\s+/g, '')) return type
  }
  const rules: Array<[RegExp, ProjectType]> = [
    [/둑높|제체보강|저수지보수/, '저수지 보수·둑높임'],
    [/저수지(신설|조성|신축)|신규저수지/, '저수지 신설'],
    [/배수개선/, '배수개선'],
    [/양배수|양수장|배수장/, '양배수장'],
    [/용수로|간선수로/, '용수로 정비'],
    [/경지정리|대구획/, '경지정리'],
    [/농어촌도로|농도/, '농어촌도로'],
  ]
  for (const [pattern, type] of rules) {
    if (pattern.test(text)) return type
  }
  return null
}

function round(value: number, digits: number): number {
  const p = 10 ** digits
  return Math.round(value * p) / p
}

function scaledNumber(text: string): number | null {
  const compact = text.replace(/,/g, '').replace(/\s+/g, '')
  const man = compact.match(/(\d+(?:\.\d+)?)만(\d+(?:\.\d+)?)?/)
  if (man) return Number(man[1]) * 10000 + (man[2] ? Number(man[2]) : 0)
  const n = compact.match(/(\d+(?:\.\d+)?)/)
  return n ? Number(n[1]) : null
}

/** 억원. 원·백만원·억 원 표기를 억원 숫자로 바꾼다. */
export function toEok(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw < 0) return null
    if (raw >= 1_000_000) return round(raw / 100_000_000, 4)
    return round(raw, 4)
  }
  if (typeof raw !== 'string') return null
  const text = raw.replace(/,/g, '').replace(/\s+/g, '')
  if (!text) return null
  const eok = text.match(/(\d+(?:\.\d+)?)억(?:(\d+(?:\.\d+)?)천만)?(?:(\d+(?:\.\d+)?)백만)?(?:(\d+(?:\.\d+)?)만)?/)
  if (eok) {
    let value = Number(eok[1])
    if (eok[2]) value += Number(eok[2]) / 10
    if (eok[3]) value += Number(eok[3]) / 100
    if (eok[4]) value += Number(eok[4]) / 10000
    return round(value, 4)
  }
  const million = text.match(/(\d+(?:\.\d+)?)백만원?/)
  if (million) return round(Number(million[1]) / 100, 4)
  const won = text.match(/(\d+(?:\.\d+)?)원/)
  if (won) return round(Number(won[1]) / 100_000_000, 4)
  const plain = text.match(/^(\d+(?:\.\d+)?)$/)
  return plain ? round(Number(plain[1]), 4) : null
}

export function toSquareMeters(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 0 ? round(raw, 2) : null
  }
  if (typeof raw !== 'string') return null
  const text = raw.replace(/,/g, '').replace(/\s+/g, '')
  const value = scaledNumber(text)
  if (value == null || value <= 0) return null
  const ha = /ha|헥타르/i.test(text)
  const m2 = /㎡|m2|m²|제곱미터/.test(text)
  if (ha && !m2) return round(value * 10000, 2)
  return round(value, 2)
}

export function toHectares(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw >= 0 ? round(raw, 4) : null
  }
  if (typeof raw !== 'string') return null
  const text = raw.replace(/,/g, '').replace(/\s+/g, '')
  const value = scaledNumber(text)
  if (value == null || value < 0) return null
  const ha = /ha|헥타르/i.test(text)
  const m2 = /㎡|m2|m²|제곱미터/.test(text)
  if (m2 && !ha) return round(value / 10000, 4)
  return round(value, 4)
}

export function toMeters(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw >= 0 ? round(raw, 3) : null
  }
  if (typeof raw !== 'string') return null
  const text = raw.replace(/,/g, '').replace(/\s+/g, '')
  if (!text) return null
  if (/km|킬로미터|키로/i.test(text)) {
    const n = scaledNumber(text)
    return n == null || n < 0 ? null : round(n * 1000, 3)
  }
  const n = scaledNumber(text)
  return n == null || n < 0 ? null : round(n, 3)
}

export function toCubicMeters(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw >= 0 ? round(raw, 2) : null
  }
  if (typeof raw !== 'string') return null
  const text = raw.replace(/,/g, '').replace(/\s+/g, '')
  const n = scaledNumber(text)
  if (n == null || n < 0) return null
  if (/\/s|㎥\/초|m3\/s|초당/.test(text)) return round(n * 86400, 2)
  return round(n, 2)
}

export function toIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const match = raw.trim().match(/(\d{4})\s*[년./-]\s*(\d{1,2})\s*[월./-]\s*(\d{1,2})/)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function asText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\s+/g, ' ').trim()
  return text ? text.slice(0, max) : null
}

function tokens(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((item): item is string => typeof item === 'string')
  if (typeof raw === 'string') return raw.split(/[,،/]/)
  return []
}

function mapTokens<T extends string>(raw: unknown, table: Record<string, T>): T[] {
  const out: T[] = []
  for (const token of tokens(raw)) {
    const key = token.replace(/\s+/g, '')
    const value = table[key]
    if (value && !out.includes(value)) out.push(value)
  }
  return out
}

function stringList(raw: unknown, maxItems: number, maxLen: number): string[] {
  return tokens(raw)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter((item) => item.length > 0 && item.length <= maxLen)
    .slice(0, maxItems)
}

function asRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('추출 결과가 객체가 아닙니다.')
  }
  return raw as Record<string, unknown>
}

const SENSITIVE_LAND: Array<{ land: LandType; pattern: RegExp }> = [
  { land: 'military', pattern: /군사/ },
  { land: 'buried_heritage', pattern: /매장유산|매장문화재/ },
  { land: 'heritage', pattern: /문화유산|(?<!매장)문화재/ },
  { land: 'greenbelt', pattern: /개발제한구역|그린벨트/ },
  { land: 'park_wetland', pattern: /자연공원|습지보전|습지/ },
  { land: 'public_water', pattern: /공유수면/ },
  { land: 'urban_plan', pattern: /도시군관리계획|도시관리계획|군관리계획|도시계획/ },
]

/** 본문에 단어가 없으면 군사·문화유산·그린벨트 같은 구역은 버린다. */
function keepLand(land: LandType[], source: string): LandType[] {
  return land.filter((item) => {
    const rule = SENSITIVE_LAND.find((entry) => entry.land === item)
    return !rule || rule.pattern.test(source)
  })
}

/** 모델 JSON 을 폼 값으로 맞춘다. 없는 군사·문화유산·그린벨트는 만들지 않는다. */
export function normalizeReportExtraction(raw: unknown, sourceText = ''): ReportExtraction {
  const row = asRecord(raw)
  const notes: string[] = []
  const sido = canonicalizeSido(row.sido)
  const projectType = canonicalizeProjectType(row.project_type)
  const site = toSquareMeters(row.site_area_m2)
  const budget = toEok(row.budget_eok)
  const forest = toHectares(row.forest_area_ha)
  const farmland = toHectares(row.farmland_area_ha)
  const pump = toCubicMeters(row.pump_capacity_m3_day)

  if (typeof row.site_area_m2 === 'string' && /ha|헥타르/i.test(row.site_area_m2) && site != null) {
    notes.push('부지면적은 ha 를 ㎡로 환산했습니다.')
  }
  if (typeof row.budget_eok === 'string' && /억|원|백만/.test(row.budget_eok) && budget != null) {
    notes.push('사업비는 억원으로 환산했습니다.')
  }
  if (typeof row.pump_capacity_m3_day === 'string' && /초/.test(row.pump_capacity_m3_day) && pump != null) {
    notes.push('양수량은 초당 유량을 일 유량으로 환산했습니다.')
  }

  const river = toMeters(row.river_distance_m)
  const land = keepLand(mapTokens(row.land_types, LAND_ALIASES), sourceText)
  if (forest != null && forest > 0 && !land.includes('forest')) land.push('forest')
  if (farmland != null && farmland > 0 && !land.includes('farmland')) land.push('farmland')
  if (river != null && !land.includes('river')) land.push('river')

  const missing = [
    ...(!asText(row.name, 120) ? ['사업명'] : []),
    ...(!canonicalizeSigungu(row.sigungu) ? ['시·군·구'] : []),
    ...(site == null ? ['부지면적(㎡)'] : []),
    ...(budget == null ? ['사업비(억원)'] : []),
    ...(land.includes('forest') && forest == null ? ['산지 면적(ha)'] : []),
    ...(land.includes('farmland') && farmland == null ? ['농지 면적(ha)'] : []),
    ...stringList(row.missing, 8, 40),
  ].filter((item, index, all) => all.indexOf(item) === index)

  return {
    name: asText(row.name, 120),
    description: asText(row.description, 2000),
    project_type: projectType,
    sido,
    sigungu: canonicalizeSigungu(row.sigungu),
    land_types: land,
    structures: mapTokens(row.structures, STRUCTURE_ALIASES),
    forest_area_ha: forest,
    farmland_area_ha: farmland,
    river_distance_m: river,
    site_area_m2: site,
    budget_eok: budget,
    excavation_depth_m: toMeters(row.excavation_depth_m),
    road_length_m: toMeters(row.road_length_m),
    road_width_m: toMeters(row.road_width_m),
    pump_capacity_m3_day: pump,
    reservoir_capacity_m3: toCubicMeters(row.reservoir_capacity_m3),
    embankment_height_m: toMeters(row.embankment_height_m),
    canal_length_m: toMeters(row.canal_length_m),
    start_date: toIsoDate(row.start_date),
    end_date: toIsoDate(row.end_date),
    missing: missing.slice(0, 12),
    notes: [STANDARD_NOTE, ...notes, ...stringList(row.notes, 4, 180)].slice(0, 6),
  }
}
