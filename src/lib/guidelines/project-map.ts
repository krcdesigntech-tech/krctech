/**
 * 사업 유형 → 이 사업에 필요한 실무요령 장·절과 비교할 시설 종류.
 * 순서는 업무 흐름(조사 → 계획·설계 → 수문 → 적산·설계서)을 따른다.
 */

import type { ProjectType } from '@/lib/projects/conditions'

export interface GuideStep {
  stage: '조사' | '계획·설계' | '수문' | '적산·설계서'
  sectionIds: string[]
}

export interface ProjectGuide {
  steps: GuideStep[]
  /** 사업 지역의 기존 시설과 비교할 종류 (facility_types.key) */
  facilityTypes: string[]
}

const COMMON_TAIL: GuideStep[] = [
  { stage: '적산·설계서', sectionIds: ['6-ch4', '6-ch5', '7-ch1', '7-ch2'] },
]

export const PROJECT_GUIDES: Record<ProjectType, ProjectGuide> = {
  '저수지 신설': {
    steps: [
      { stage: '조사', sectionIds: ['1-ch2', '1-ch3'] },
      { stage: '계획·설계', sectionIds: ['1-ch4', '1-ch8'] },
      { stage: '수문', sectionIds: ['5-ch4', '5-ch5', '5-ch6', '5-ch7', '5-ch8'] },
      ...COMMON_TAIL,
    ],
    facilityTypes: ['저수지'],
  },
  '저수지 보수·둑높임': {
    steps: [
      { stage: '조사', sectionIds: ['1-ch3'] },
      { stage: '계획·설계', sectionIds: ['1-ch4'] },
      { stage: '수문', sectionIds: ['5-ch7', '5-ch8'] },
      ...COMMON_TAIL,
    ],
    facilityTypes: ['저수지'],
  },
  양배수장: {
    steps: [
      { stage: '조사', sectionIds: ['1-ch2', '1-ch3'] },
      { stage: '계획·설계', sectionIds: ['1-ch5', '2-ch5'] },
      { stage: '수문', sectionIds: ['5-ch5', '5-ch7'] },
      ...COMMON_TAIL,
    ],
    facilityTypes: ['양배수장'],
  },
  '용수로 정비': {
    steps: [
      { stage: '조사', sectionIds: ['1-ch3'] },
      { stage: '계획·설계', sectionIds: ['1-ch7', '1-ch6'] },
      { stage: '수문', sectionIds: ['5-ch5'] },
      ...COMMON_TAIL,
    ],
    facilityTypes: ['취입보', '양배수장'],
  },
  배수개선: {
    steps: [
      { stage: '조사', sectionIds: ['2-ch2', '2-ch3'] },
      { stage: '계획·설계', sectionIds: ['2-ch4', '2-ch5', '2-ch6'] },
      { stage: '수문', sectionIds: ['5-ch7', '5-ch8'] },
      ...COMMON_TAIL,
    ],
    facilityTypes: ['양배수장'],
  },
  경지정리: {
    steps: [
      { stage: '조사', sectionIds: ['3-ch2', '3-ch3'] },
      { stage: '계획·설계', sectionIds: ['3-ch4'] },
      ...COMMON_TAIL,
    ],
    facilityTypes: [],
  },
  농어촌도로: {
    steps: [...COMMON_TAIL],
    facilityTypes: [],
  },
  기타: {
    steps: [...COMMON_TAIL],
    facilityTypes: [],
  },
}

export function guideFor(projectType: string | null | undefined): ProjectGuide | null {
  if (!projectType) return null
  return (PROJECT_GUIDES as Record<string, ProjectGuide>)[projectType] ?? null
}
