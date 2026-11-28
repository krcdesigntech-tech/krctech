import { test } from 'node:test'
import assert from 'node:assert/strict'
import { factsFor } from '@/lib/projects/conditions'
import { describeCondition, isConfirmedRule, matchRules, matchesCondition } from './evaluate'
import type { Condition } from './condition-language'

const forest: Condition = {
  all: [
    { field: 'land_types', op: 'contains', value: 'forest' },
    { field: 'forest_area_ha', op: '>', value: 0 },
  ],
}

test('산지 편입과 면적이 있으면 규칙이 맞는다', () => {
  const facts = factsFor({
    project_type: '저수지 신설',
    sido: '전라남도',
    sigungu: '나주시',
    land_types: ['forest'],
    structures: [],
    forest_area_ha: 0.4,
    site_area_m2: 12000,
    budget_eok: 30,
  })
  assert.equal(facts.site_area_ha, 1.2)
  assert.equal(matchesCondition(forest, facts), true)
})

test('면적이 비어 있으면 크기 비교는 맞지 않는다', () => {
  assert.equal(
    matchesCondition({ field: 'excavation_depth_m', op: '>=', value: 10 }, { excavation_depth_m: null }),
    false
  )
})

test('같은 주제는 더 강한 트리거만 남고 깨진 규칙은 건너뛴다', () => {
  const facts = { land_types: ['military'], excavation_depth_m: 12 }
  const { matches, skipped } = matchRules(
    [
      {
        id: 'a',
        topic_id: 'topic-1',
        triggers: 'review_needed',
        condition: { field: 'land_types', op: 'contains', value: 'military' },
      },
      {
        id: 'b',
        topic_id: 'topic-1',
        triggers: 'mandatory',
        condition: { field: 'land_types', op: 'contains', value: 'military' },
      },
      { id: 'c', topic_id: 'topic-2', triggers: 'mandatory', condition: { field: 'nope' } },
      {
        id: 'd',
        topic_id: 'topic-3',
        triggers: 'mandatory',
        condition: { field: 'excavation_depth_m', op: '>=', value: 10 },
      },
    ],
    facts
  )
  assert.equal(skipped, 1)
  assert.deepEqual(
    matches.map((m) => m.rule_id).sort(),
    ['b', 'd']
  )
})

test('확인 전 규칙은 판정에 쓰지 않는다', () => {
  assert.equal(isConfirmedRule({ active: true, reviewed_at: null }), false)
  assert.equal(isConfirmedRule({ active: false, reviewed_at: '2026-11-28T00:00:00Z' }), false)
  assert.equal(isConfirmedRule({ active: true, reviewed_at: '2026-11-28T00:00:00Z' }), true)
})

test('조건 문장을 한글로 풀 수 있다', () => {
  assert.match(describeCondition(forest), /산지/)
  assert.match(describeCondition(forest), /그리고/)
})
