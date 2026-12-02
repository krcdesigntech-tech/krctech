import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HISTORY_DAYS, historyCutoff, historyDaysLeft } from './history'

const NOW = new Date('2026-12-02T00:00:00Z')

test('보관 기간은 30일', () => {
  assert.equal(HISTORY_DAYS, 30)
  assert.equal(historyCutoff(NOW), '2026-11-02T00:00:00.000Z')
})

test('남은 보관 일수: 올림, 지나면 0', () => {
  assert.equal(historyDaysLeft('2026-12-02T00:00:00Z', NOW), 30)
  assert.equal(historyDaysLeft('2026-12-01T12:00:00Z', NOW), 30) // 29.5일 → 30
  assert.equal(historyDaysLeft('2026-11-03T00:00:00Z', NOW), 1)
  assert.equal(historyDaysLeft('2026-11-02T00:00:00Z', NOW), 0)
  assert.equal(historyDaysLeft('2026-10-01T00:00:00Z', NOW), 0)
})
