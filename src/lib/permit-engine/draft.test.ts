import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DraftSchema, extractJsonObject, slugRuleKey } from './draft'

test('설명과 코드 펜스가 있어도 JSON 을 꺼낸다', () => {
  const value = extractJsonObject('초안입니다.\n```json\n{"triggers":"review_needed","rationale":"확인이 필요합니다.","condition":{"field":"site_area_m2","op":">=","value":30000}}\n```')
  const parsed = DraftSchema.parse(value)
  assert.equal(parsed.triggers, 'review_needed')
})

test('한글 키는 주제 id 로 대체한다', () => {
  assert.equal(slugRuleKey('산지전용', '12345678-aaaa-bbbb-cccc-ddddeeeeffff'), 'topic_12345678')
  assert.equal(slugRuleKey('Forest_Area', '12345678-aaaa-bbbb-cccc-ddddeeeeffff'), 'forest_area')
})
