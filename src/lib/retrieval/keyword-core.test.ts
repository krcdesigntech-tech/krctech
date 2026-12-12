import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  retrievalMode,
  parseSearchPlan,
  fallbackPlan,
  matchLawIds,
  scoreChunk,
  rankChunks,
  escapeLike,
} from './keyword-core'

test('retrievalMode: 명시 값이 우선, 없으면 LLM_PROVIDER=claude 일 때 keyword', () => {
  assert.equal(retrievalMode({}), 'vector')
  assert.equal(retrievalMode({ LLM_PROVIDER: 'claude' }), 'keyword')
  assert.equal(retrievalMode({ LLM_PROVIDER: ' Claude ' }), 'keyword')
  assert.equal(retrievalMode({ LLM_PROVIDER: 'claude', RETRIEVAL_MODE: 'vector' }), 'vector')
  assert.equal(retrievalMode({ RETRIEVAL_MODE: 'keyword' }), 'keyword')
  assert.equal(retrievalMode({ RETRIEVAL_MODE: 'nonsense', LLM_PROVIDER: 'claude' }), 'keyword')
})

test('parseSearchPlan: 코드펜스·설명이 섞여도 JSON 을 읽고 정리한다', () => {
  const raw = '```json\n{"laws":["매장유산 보호 및 조사에 관한 법률"," "],"articles":["제 6 조"],"keywords":["지표조사","지표조사","매장유산","a"]}\n```\n설명'
  const plan = parseSearchPlan(raw)
  assert.deepEqual(plan, {
    laws: ['매장유산 보호 및 조사에 관한 법률'],
    articles: ['제6조'],
    keywords: ['지표조사', '매장유산'],
    facilities: [],
  })
})

test('parseSearchPlan: 시설 이름만 있어도 계획으로 쓴다', () => {
  const plan = parseSearchPlan('{"laws":[],"articles":[],"keywords":[],"facilities":["연봉2제"]}')
  assert.deepEqual(plan?.facilities, ['연봉2제'])
})

test('parseSearchPlan: 형식이 틀리면 null', () => {
  assert.equal(parseSearchPlan('모르겠습니다'), null)
  assert.equal(parseSearchPlan('{"laws":"x"}'), null)
  assert.equal(parseSearchPlan('{"laws":[],"articles":[],"keywords":[]}'), null) // 찾을 낱말이 없음
})

test('parseSearchPlan: 개수 상한(법령 5, 조문 3, 핵심어 8)', () => {
  const many = Array.from({ length: 20 }, (_, i) => `낱말${i}`)
  const plan = parseSearchPlan(JSON.stringify({ laws: many, articles: many.map((_, i) => `제${i + 1}조`), keywords: many }))!
  assert.equal(plan.laws.length, 5)
  assert.equal(plan.articles.length, 3)
  assert.equal(plan.keywords.length, 8)
})

test('fallbackPlan: Claude 없이 질문에서 법령명·조문·낱말을 뽑는다', () => {
  const plan = fallbackPlan('환경영향평가법 제9조 내용은?')
  assert.deepEqual(plan.laws, ['환경영향평가법'])
  assert.deepEqual(plan.articles, ['제9조'])
  assert.ok(plan.keywords.includes('환경영향평가법'))
  // 조사·물음표가 붙은 낱말은 다듬는다
  assert.ok(fallbackPlan('하천점용허가의 신청 근거는?').keywords.includes('하천점용허가'))
})

test('matchLawIds: 띄어쓰기·약칭 차이를 넘어 법령을 찾는다', () => {
  const laws = [
    { id: '1', law_name: '매장유산 보호 및 조사에 관한 법률', canonical_law_name: null },
    { id: '2', law_name: '환경영향평가법 시행령', canonical_law_name: '환경영향평가법 시행령' },
    { id: '3', law_name: '환경영향평가법', canonical_law_name: null },
    { id: '4', law_name: '하천법', canonical_law_name: null },
  ]
  assert.deepEqual(matchLawIds(laws, ['매장유산보호및조사에관한법률']), ['1'])
  // "환경영향평가법" 은 법과 시행령 둘 다 걸린다(시행령에 대상 사업 별표가 있다)
  assert.deepEqual(matchLawIds(laws, ['환경영향평가법']).sort(), ['2', '3'])
  assert.deepEqual(matchLawIds(laws, ['없는법']), [])
  // 너무 짧은 이름은 아무 법에나 걸리므로 무시
  assert.deepEqual(matchLawIds(laws, ['법']), [])
})

test('scoreChunk / rankChunks: 핵심어·지정 법령·조문 일치 순으로 정렬', () => {
  const plan = { laws: ['하천법'], articles: ['제33조'], keywords: ['점용허가', '하천'] }
  const lawIds = new Set(['L1'])
  const exact = { id: 'a', law_id: 'L1', article_no: '제 33 조', article_title: '하천의 점용허가', content: '하천 점용허가 를 받아야 한다. 점용허가' }
  const sameLaw = { id: 'b', law_id: 'L1', article_no: '제2조', article_title: '정의', content: '하천이란 ...' }
  const other = { id: 'c', law_id: 'L9', article_no: '제1조', article_title: null, content: '점용허가 하천 관련' }
  const none = { id: 'd', law_id: 'L9', article_no: null, article_title: null, content: '무관한 내용' }
  assert.ok(scoreChunk(exact, plan, lawIds) > scoreChunk(sameLaw, plan, lawIds))
  assert.ok(scoreChunk(other, plan, lawIds) > scoreChunk(none, plan, lawIds))
  assert.equal(scoreChunk(none, plan, lawIds), 0)
  const ranked = rankChunks([none, other, sameLaw, exact, exact], plan, lawIds, 3)
  assert.deepEqual(ranked.map((r) => r.chunk.id), ['a', 'c', 'b']) // 중심 낱말이 맞는 조문 우선, 중복 제거, 0점 제외
  assert.ok(ranked[0].score <= 1 && ranked[0].score > 0)
})

test('scoreChunk: 조 제목에 중심 낱말이 있는 조문이 낱말만 많이 나오는 조문보다 앞선다', () => {
  const plan = { laws: [], articles: [], keywords: ['지표조사', '매장유산', '건설공사', '사업면적'] }
  const titled = { id: 't', law_id: 'L', article_no: '제6조', article_title: '매장유산 지표조사', content: '건설공사의 시행자는 지표조사를 하여야 한다.' }
  const wordy = { id: 'w', law_id: 'L', article_no: '제24조', article_title: '조사기관의 등록', content: '지표조사 매장유산 건설공사 사업면적 ...' }
  assert.ok(scoreChunk(titled, plan, new Set()) > scoreChunk(wordy, plan, new Set()))
})

test('escapeLike: LIKE 특수문자를 문자 그대로 찾도록 처리', () => {
  assert.equal(escapeLike('100%_확정\\'), '100\\%\\_확정\\\\')
})

test('parseSearchPlan: complexity 는 simple/complex 만 읽고 나머지는 버린다', () => {
  assert.equal(parseSearchPlan('{"laws":[],"articles":[],"keywords":["여유고"],"complexity":"simple"}')?.complexity, 'simple')
  assert.equal(parseSearchPlan('{"laws":[],"articles":[],"keywords":["여유고"],"complexity":"easy"}')?.complexity, undefined)
})

test('parseSearchPlan: sources 는 아는 종류만 남기고, 비면 전부 찾는다(undefined)', () => {
  assert.deepEqual(parseSearchPlan('{"laws":[],"articles":[],"keywords":["회동"],"sources":["facility","web"]}')?.sources, ['facility'])
  assert.equal(parseSearchPlan('{"laws":[],"articles":[],"keywords":["회동"],"sources":[]}')?.sources, undefined)
})
