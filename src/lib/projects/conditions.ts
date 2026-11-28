import { z } from 'zod'

/** 첫 버전이 다루는 사업 유형. upgrade_plan 부록 A와 같다. */
export const PROJECT_TYPES = [
  '저수지 신설',
  '저수지 보수·둑높임',
  '양배수장',
  '용수로 정비',
  '배수개선',
  '경지정리',
  '농어촌도로',
  '기타',
] as const

export type ProjectType = (typeof PROJECT_TYPES)[number]

export const SIDO = [
  '서울특별시',
  '부산광역시',
  '대구광역시',
  '인천광역시',
  '광주광역시',
  '대전광역시',
  '울산광역시',
  '세종특별자치시',
  '경기도',
  '강원특별자치도',
  '충청북도',
  '충청남도',
  '전북특별자치도',
  '전라남도',
  '경상북도',
  '경상남도',
  '제주특별자치도',
] as const

export const LAND_TYPES = [
  'forest',
  'farmland',
  'river',
  'public_water',
  'park_wetland',
  'military',
  'buried_heritage',
  'heritage',
  'greenbelt',
  'urban_plan',
] as const

export type LandType = (typeof LAND_TYPES)[number]

export const LAND_LABEL: Record<LandType, string> = {
  forest: '산지 편입',
  farmland: '농지 편입',
  river: '하천구역 통과·인접',
  public_water: '공유수면',
  park_wetland: '자연공원·습지보전지역',
  military: '군사기지·시설보호구역',
  buried_heritage: '매장유산 분포지구',
  heritage: '문화유산 가능지역',
  greenbelt: '개발제한구역',
  urban_plan: '도시·군관리계획구역',
}

export const STRUCTURES = ['dam', 'weir', 'pump', 'canal', 'road', 'bridge', 'other'] as const

export type StructureKind = (typeof STRUCTURES)[number]

export const STRUCTURE_LABEL: Record<StructureKind, string> = {
  dam: '댐',
  weir: '보',
  pump: '양배수장',
  canal: '농수로',
  road: '도로',
  bridge: '교량',
  other: '기타',
}

const optionalNumber = z.number().nonnegative().nullable().optional()

export const ConditionsSchema = z.object({
  project_type: z.enum(PROJECT_TYPES),
  sido: z.string().trim().min(1).max(40),
  sigungu: z.string().trim().min(1).max(40),
  land_types: z.array(z.enum(LAND_TYPES)).max(LAND_TYPES.length).default([]),
  structures: z.array(z.enum(STRUCTURES)).max(STRUCTURES.length).default([]),
  forest_area_ha: optionalNumber,
  farmland_area_ha: optionalNumber,
  river_distance_m: optionalNumber,
  site_area_m2: z.number().positive(),
  budget_eok: z.number().nonnegative(),
  excavation_depth_m: optionalNumber,
  road_length_m: optionalNumber,
  road_width_m: optionalNumber,
  pump_capacity_m3_day: optionalNumber,
  reservoir_capacity_m3: optionalNumber,
  embankment_height_m: optionalNumber,
  canal_length_m: optionalNumber,
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
})

export type ProjectConditions = z.infer<typeof ConditionsSchema>

export const ProjectWriteSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  conditions: ConditionsSchema,
})

export type ProjectWrite = z.infer<typeof ProjectWriteSchema>

/** 규칙이 비교하는 평탄한 사실. 면적 ha 는 ㎡에서 파생한다. */
export function factsFor(conditions: ProjectConditions): Record<string, unknown> {
  return {
    ...conditions,
    site_area_ha: conditions.site_area_m2 / 10000,
  }
}

export function typeSpecificFields(type: ProjectType): Array<keyof ProjectConditions> {
  switch (type) {
    case '저수지 신설':
    case '저수지 보수·둑높임':
      return ['reservoir_capacity_m3', 'embankment_height_m']
    case '양배수장':
      return ['pump_capacity_m3_day']
    case '용수로 정비':
    case '배수개선':
      return ['canal_length_m']
    case '농어촌도로':
      return ['road_length_m', 'road_width_m']
    case '경지정리':
      return []
    default:
      return [
        'reservoir_capacity_m3',
        'embankment_height_m',
        'pump_capacity_m3_day',
        'canal_length_m',
        'road_length_m',
        'road_width_m',
      ]
  }
}

export const FIELD_LABEL: Record<string, string> = {
  project_type: '사업 유형',
  sido: '시·도',
  sigungu: '시·군·구',
  land_types: '부지 특성',
  structures: '구조물',
  forest_area_ha: '산지 면적(ha)',
  farmland_area_ha: '농지 면적(ha)',
  river_distance_m: '하천 거리(m)',
  site_area_m2: '부지면적(㎡)',
  site_area_ha: '부지면적(ha)',
  budget_eok: '사업비(억원)',
  excavation_depth_m: '굴착 깊이(m)',
  road_length_m: '도로 연장(m)',
  road_width_m: '도로 폭(m)',
  pump_capacity_m3_day: '양수량(㎥/일)',
  reservoir_capacity_m3: '저수용량(㎥)',
  embankment_height_m: '제방 높이(m)',
  canal_length_m: '수로 연장(m)',
  start_date: '착수예정일',
  end_date: '준공목표일',
}

const VALUE_LABEL: Record<string, string> = { ...LAND_LABEL, ...STRUCTURE_LABEL }

export function labelValue(value: unknown): string {
  if (typeof value === 'string' && VALUE_LABEL[value]) return VALUE_LABEL[value]
  if (typeof value === 'boolean') return value ? '예' : '아니오'
  if (value == null) return ''
  return String(value)
}

/** 00019~00023 이 아직 없는 운영 DB. 제약 위반 메시지에 테이블 이름이 있어도 해당하지 않는다. */
export function isMissingProjectSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  const message = error.message ?? ''
  const missingRelation =
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /could not find the table|does not exist/i.test(message)
  if (!missingRelation) return false
  return /project|permit_rule/i.test(message) || error.code === '42P01' || error.code === 'PGRST205'
}
