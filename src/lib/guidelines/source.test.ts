import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  blocksPlainText,
  extractAssignedJson,
  extractFacVersion,
  extractVersions,
  facilityRow,
  facilityTypeRows,
  guideIdsFor,
  sectionRows,
  tableIndex,
  termRows,
  type RawFacilityData,
  type RawVolume,
} from './source'
import type { Block } from './types'

test('extractAssignedJson: 주석과 끝 세미콜론이 있어도 JSON 만 읽는다', () => {
  const js = '/* 자동 생성 */\nwindow.KRC_DATA={"vols":[{"id":1}]};\n'
  assert.deepEqual(extractAssignedJson(js, 'KRC_DATA'), { vols: [{ id: 1 }] })
})

test('extractAssignedJson: 빈칸이 있는 대입문도 읽는다', () => {
  assert.deepEqual(extractAssignedJson('window.KRC_FAC = {"a":1}', 'KRC_FAC'), { a: 1 })
})

test('extractAssignedJson: 대입문이 없으면 오류', () => {
  assert.throws(() => extractAssignedJson('<html>오류</html>', 'KRC_DATA'), /대입문/)
})

test('extractVersions / extractFacVersion: ?v= 해시', () => {
  const html = '<script src="data/data.js?v=774f804bd5"></script><script src="js/app.js?v=494d495c2c"></script>'
  assert.deepEqual(extractVersions(html), { 'data/data.js': '774f804bd5', 'js/app.js': '494d495c2c' })
  assert.equal(extractFacVersion("sc.src = 'data/fac.js?v=e6b59303fe';"), 'e6b59303fe')
  assert.equal(extractFacVersion('없음'), null)
})

const blocks: Block[] = [
  { t: 'p', text: '여유고는   다음과 같다.' },
  {
    t: 'table',
    rows: 2,
    cols: 2,
    caption: '<표 4.1> 여유고',
    cells: [
      { r: 0, c: 0, rs: 1, cs: 1, text: '댐 높이' },
      { r: 0, c: 1, rs: 1, cs: 1, text: '' },
      { r: 1, c: 0, rs: 1, cs: 1, text: 'H', runs: [{ eq: 'H^2' }] },
      { r: 1, c: 1, rs: 1, cs: 1, text: '1.0' },
    ],
  },
  { t: 'table', rows: 1, cols: 1, cells: [{ r: 0, c: 0, rs: 1, cs: 1, text: '글상자' }] },
  { t: 'fig', caption: '[그림 4.1] 단면' },
]

test('blocksPlainText: 제목, 문단, 표 제목·셀(수식 포함), 그림 제목', () => {
  const t = blocksPlainText('4.2.1 여유고', blocks)
  assert.match(t, /^4\.2\.1 여유고\n여유고는 다음과 같다\./)
  assert.match(t, /<표 4\.1> 여유고/)
  assert.match(t, /H\^2/)
  assert.match(t, /\[그림 4\.1\] 단면/)
  assert.doesNotMatch(t, / {2,}/)
})

test('tableIndex: 제목 없는 한 칸 글상자는 표 모음에서 뺀다', () => {
  assert.deepEqual(tableIndex(blocks), [{ bi: 1, caption: '<표 4.1> 여유고', rows: 2, cols: 2 }])
})

test('sectionRows: 순서·쪽·해시', () => {
  const vol: RawVolume = {
    id: 1,
    name: '농어촌용수',
    year: 2018,
    sections: [
      { id: '1-ch1', num: '제1장', level: 1, chapter: 1, title: '개요', page: 3, pdf: 13, blocks: [] },
      { id: '1-1.1', num: '1.1', level: 2, chapter: 1, title: '정의', page: 3, pdf: 13, blocks },
    ],
  }
  const rows = sectionRows(vol)
  assert.equal(rows.length, 2)
  assert.equal(rows[1].sort_order, 1)
  assert.equal(rows[1].pdf_page, 13)
  assert.equal(rows[1].print_page, 3)
  assert.equal(rows[0].pdf_approx, false)
  assert.equal(rows[0].content_hash.length, 64)
  // 내용이 같으면 해시도 같다(바뀐 절만 다시 쓰는 근거)
  assert.equal(sectionRows(vol)[1].content_hash, rows[1].content_hash)
})

test('termRows: 빈 한자 표기는 null', () => {
  assert.deepEqual(termRows({ terms: [{ t: '간척', alt: '', defs: [{ d: '뜻', id: '4-1.1.1', bi: 1 }] }] }), [
    { term: '간척', alt: null, defs: [{ d: '뜻', id: '4-1.1.1', bi: 1 }] },
  ])
})

const fac: RawFacilityData = {
  fields: ['code', 'name', 'addr', 'sido', 'sgg', 'done', 'kind', 'sub', 'jisa', 'tel', 'vals', 'warn'],
  types: [
    {
      key: '저수지',
      label: '저수지',
      cols: [
        ['유역면적', 'ha'],
        ['제체 형식', ''],
        ['제체 높이', 'm'],
      ],
      rows: [
        ['2671010056', '용천 ', '부산광역시 기장군 일광읍 용천리', '부산광역시', '기장군', '1958', '주수원', '', '울산', '052-290-5301', [210, '필댐(존형)', 160], [2]],
      ],
    },
    { key: '양배수장', label: '양배수장', cols: [], rows: [] },
  ],
  guide: { 저수지: [['1-ch4', '제1편 4장']], 양수: [['1-ch5', '양수장']], 배수: [['2-5.4', '배수장']] },
  dates: { 저수지: '2026-09-07' },
  present: { source: '통계연보', rows: [['저수지', 10, 3, 7]], total: [10, 3, 7] },
  source: '공공데이터포털',
}

test('facilityRow: 제원을 항목명으로 묶고 의심 값을 표시한다', () => {
  const r = facilityRow(fac.types[0], fac.types[0].rows[0])
  assert.equal(r.name, '용천')
  assert.equal(r.sub_kind, null)
  assert.equal(r.branch, '울산')
  assert.deepEqual(r.specs['유역면적'], { v: 210, u: 'ha' })
  assert.deepEqual(r.specs['제체 형식'], { v: '필댐(존형)', u: '' })
  assert.deepEqual(r.specs['제체 높이'], { v: 160, u: 'm', suspect: true })
})

test('guideIdsFor / facilityTypeRows: 양배수장은 양수·배수 절을 함께', () => {
  assert.deepEqual(guideIdsFor('양배수장', fac.guide), ['1-ch5', '2-5.4'])
  const types = facilityTypeRows(fac)
  assert.deepEqual(types[0].guide_section_ids, ['1-ch4'])
  assert.equal(types[0].data_date, '2026-09-07')
  assert.equal(types[0].facility_count, 1)
  assert.equal(types[1].data_date, null)
})
