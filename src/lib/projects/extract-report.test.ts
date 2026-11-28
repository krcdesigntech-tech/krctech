import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canonicalizeProjectType,
  canonicalizeSido,
  focusReportText,
  normalizeReportExtraction,
  reportExtractionUser,
  REPORT_EXTRACTION_SYSTEM,
  toEok,
  toSquareMeters,
} from './extract-report'

test('긴 보고서에서는 사업개요와 편입용지 주변만 남긴다', () => {
  const pad = '가'.repeat(20000)
  const text = `${pad}사업개요 나주시 저수지${pad}편입용지조서 지목 답${pad}`
  const focused = focusReportText(text, 8000)
  assert.ok(focused.includes('사업개요'))
  assert.ok(focused.includes('편입용지조서'))
  assert.ok(focused.length <= 8000)
})

test('시·도 별칭을 공식 명칭으로 맞춘다', () => {
  assert.equal(canonicalizeSido('전남'), '전라남도')
  assert.equal(canonicalizeSido('전라북도'), '전북특별자치도')
  assert.equal(canonicalizeSido('강원도'), '강원특별자치도')
  assert.equal(canonicalizeSido('제주'), '제주특별자치도')
})

test('사업 유형은 둑높임을 보수 유형으로 읽는다', () => {
  assert.equal(canonicalizeProjectType('OO저수지 둑높임'), '저수지 보수·둑높임')
  assert.equal(canonicalizeProjectType('배수개선사업'), '배수개선')
  assert.equal(canonicalizeProjectType('알 수 없음'), null)
})

test('사업비와 면적 단위를 폼 단위로 바꾼다', () => {
  assert.equal(toEok('120억 5천만원'), 120.5)
  assert.equal(toEok('12,050,000,000원'), 120.5)
  assert.equal(toSquareMeters('4.5ha'), 45000)
})

test('보고서 JSON 은 적힌 값만 채우고 없는 구역은 만들지 않는다', () => {
  const extracted = normalizeReportExtraction({
    name: '나주 OO저수지 둑높임',
    description: '전남 나주시 저수지 제방을 높이는 사업.',
    project_type: '저수지 둑높임',
    sido: '전남',
    sigungu: '전라남도 나주시',
    land_types: ['답', '임야'],
    structures: ['댐'],
    forest_area_ha: '12,000㎡',
    farmland_area_ha: 3.4,
    site_area_m2: '4.5ha',
    budget_eok: '120억 5천만원',
    reservoir_capacity_m3: '12만㎥',
    embankment_height_m: '8.5m',
    start_date: '2026년 3월 1일',
    end_date: '2028.12.31',
    notes: ['총사업비란의 값이다.'],
  })

  assert.equal(extracted.name, '나주 OO저수지 둑높임')
  assert.equal(extracted.project_type, '저수지 보수·둑높임')
  assert.equal(extracted.sido, '전라남도')
  assert.equal(extracted.sigungu, '나주시')
  assert.deepEqual(extracted.land_types, ['farmland', 'forest'])
  assert.deepEqual(extracted.structures, ['dam'])
  assert.equal(extracted.forest_area_ha, 1.2)
  assert.equal(extracted.farmland_area_ha, 3.4)
  assert.equal(extracted.site_area_m2, 45000)
  assert.equal(extracted.budget_eok, 120.5)
  assert.equal(extracted.reservoir_capacity_m3, 120000)
  assert.equal(extracted.embankment_height_m, 8.5)
  assert.equal(extracted.start_date, '2026-03-01')
  assert.equal(extracted.end_date, '2028-12-31')
  assert.equal(extracted.land_types.includes('military'), false)
  assert.equal(extracted.land_types.includes('greenbelt'), false)
  assert.equal(extracted.land_types.includes('heritage'), false)
  assert.ok(extracted.notes.some((note) => note.includes('문서에 적힌 값만')))
})

test('본문에 없는 군사·개발제한구역은 버리고, 적혀 있으면 남긴다', () => {
  const dropped = normalizeReportExtraction({
    name: '용수로 정비',
    sido: '경기도',
    sigungu: '이천시',
    land_types: ['주거지', 'greenbelt', 'military'],
    site_area_m2: 1000,
    budget_eok: 0,
  })
  assert.deepEqual(dropped.land_types, [])
  assert.equal(dropped.budget_eok, 0)
  assert.equal(dropped.missing.includes('산지 면적(ha)'), false)

  const kept = normalizeReportExtraction(
    {
      name: '용수로 정비',
      sido: '경기도',
      sigungu: '이천시',
      land_types: ['greenbelt'],
      site_area_m2: 1000,
      budget_eok: 10,
    },
    '사업지구 일부가 개발제한구역에 걸쳐 있다.'
  )
  assert.deepEqual(kept.land_types, ['greenbelt'])
})

test('추출 지시문은 빈 값과 인허가 결론 금지를 포함한다', () => {
  assert.match(REPORT_EXTRACTION_SYSTEM, /null/)
  assert.match(REPORT_EXTRACTION_SYSTEM, /인허가 결론은 쓰지 않는다/)
  assert.match(reportExtractionUser('본문'), /site_area_m2/)
})
