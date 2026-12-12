import { test } from 'node:test'
import assert from 'node:assert/strict'
import { excerptAround, facilityCandidates, facilityContent, facilityMentions, scoreGuideline } from './retrieval'

test('facilityMentions: 이름 + 종류, 조사·꾸밈말은 뺀다', () => {
  assert.deepEqual(facilityMentions('용천 저수지 총저수량은?'), [{ name: '용천', typeKey: '저수지' }])
  assert.deepEqual(facilityMentions('대지양수장의 최대 양수량'), [{ name: '대지', typeKey: '양배수장' }])
  assert.deepEqual(facilityMentions('남포양배수장 배수량'), [{ name: '남포', typeKey: '양배수장' }])
  assert.deepEqual(facilityMentions('농업용 저수지 여유고 기준은?'), [])
  assert.deepEqual(facilityMentions('필댐의 여유고는?'), [])
})

test('scoreGuideline: 제목에 든 낱말이 더 높고, 낱말 종류 수를 센다', () => {
  const a = scoreGuideline('여유고', '여유고는 … 필댐 …', ['여유고', '필댐'])
  const b = scoreGuideline('제방', '여유고는 … 필댐 …', ['여유고', '필댐'])
  assert.ok(a.score > b.score)
  assert.equal(a.kinds, 2)
  assert.equal(scoreGuideline('제방', '관계없는 글', ['여유고']).kinds, 0)
})

test('excerptAround: 낱말 종류가 가장 많이 모인 구간', () => {
  const text = 'ㄱ'.repeat(2000) + ' 여유고 기준 ' + 'ㄴ'.repeat(100) + ' 필댐 여유고 ' + 'ㄷ'.repeat(2000)
  const ex = excerptAround(text, ['여유고', '필댐'], 300)
  assert.match(ex, /여유고/)
  assert.match(ex, /필댐/)
  assert.ok(ex.length <= 302)
})

test('excerptAround: 짧은 글은 그대로', () => {
  assert.equal(excerptAround('짧은 글', ['없음']), '짧은 글')
})

test('facilityContent: 0·빈 값은 빼고 의심 값은 표시', () => {
  const c = facilityContent(
    {
      code: '1',
      type_key: '저수지',
      name: '용천',
      addr: '부산광역시 기장군',
      sido: null,
      sgg: null,
      completed_year: '1958',
      source_kind: null,
      sub_kind: null,
      branch: '울산',
      tel: null,
      specs: { 총저수량: { v: 115.29, u: '천㎥' }, 홍수위: { v: 0, u: 'EL.m' }, 제체높이: { v: 160, u: 'm', suspect: true } },
    },
    [
      ['총저수량', '천㎥'],
      ['홍수위', 'EL.m'],
      ['제체높이', 'm'],
    ]
  )
  assert.match(c, /총저수량: 115\.29 천㎥/)
  assert.doesNotMatch(c, /홍수위/)
  assert.match(c, /제체높이: 160 m \(원자료 확인 필요\)/)
})

test('facilityCandidates: 끝의 제·종류 말을 뗀 표기와 띄어 쓴 이름', () => {
  const c = facilityCandidates('연봉2제 제원은?')
  assert.ok(c.includes('연봉2제'))
  assert.ok(c.includes('연봉2'))
  assert.ok(!c.includes('제원'))
  assert.ok(facilityCandidates('연봉 2제 저수량').includes('연봉2'))
  assert.ok(facilityCandidates('병산 저수지 제원은?').includes('병산'))
  assert.ok(!facilityCandidates('양수장 펌프 대수 결정 기준은?').includes('대수'))
  assert.ok(facilityCandidates('대지양수장의 최대 양수량').includes('대지'))
})

test('facilityCandidates: 시설을 묻는 말이 없으면 찾지 않는다(검색 계획 시설명은 예외)', () => {
  assert.deepEqual(facilityCandidates('필댐 여유고 기준은?'), [])
  assert.ok(facilityCandidates('그럼 그건 언제 만들었어?', ['연봉2제']).includes('연봉2'))
  // 검색 계획이 시설이 없다고 했으면 이름 + 종류로 적힌 것만
  assert.deepEqual(facilityCandidates('양수장 펌프 대수 결정 기준은?', []), [])
  assert.deepEqual(facilityCandidates('병산 저수지 높이는?', []), ['병산'])
  assert.ok(facilityCandidates('연봉2제 제원은?', []).includes('연봉2'))
  assert.ok(facilityCandidates('그 저수지 높이는?', ['연봉2 저수지']).includes('연봉2'))
})
