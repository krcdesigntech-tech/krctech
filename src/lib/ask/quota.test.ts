import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAILY_ASK_LIMIT, kstDay, remainingAsks } from './quota'

test('하루 한도는 10회', () => {
  assert.equal(DAILY_ASK_LIMIT, 10)
})

test('kstDay: 한국 시간 0시에 날짜가 바뀐다', () => {
  assert.equal(kstDay(new Date('2026-12-02T14:59:59Z')), '2026-12-02') // 한국 23:59
  assert.equal(kstDay(new Date('2026-12-02T15:00:00Z')), '2026-12-03') // 한국 00:00
  assert.equal(kstDay(new Date('2026-12-31T15:00:00Z')), '2027-01-01') // 해가 바뀌는 날
})

test('remainingAsks: 0 아래로 내려가지 않는다', () => {
  assert.equal(remainingAsks(0), 10)
  assert.equal(remainingAsks(9), 1)
  assert.equal(remainingAsks(10), 0)
  assert.equal(remainingAsks(15), 0)
  assert.equal(remainingAsks(-3), 10)
})
