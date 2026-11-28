import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  USER_FILE_LIMIT_BYTES,
  USER_MAX_DOCS,
  USER_TOTAL_LIMIT_BYTES,
  USER_MAX_CHUNKS,
  ADMIN_FILE_LIMIT_BYTES,
  resolveUploadPolicy,
  checkUploadAllowed,
  daysLeft,
} from './limits'

const MB = 1024 * 1024
const NOW = new Date('2026-11-28T00:00:00Z')
const empty = { count: 0, bytes: 0, processing: 0 }

test('일반 사용자는 shared 를 요청해도 personal 이 된다', () => {
  for (const role of ['engineer', 'manager'] as const) {
    const p = resolveUploadPolicy(role, 'shared')
    assert.equal(p.scope, 'personal')
    assert.equal(p.maxFileBytes, 20 * MB)
    assert.equal(p.maxChunks, USER_MAX_CHUNKS)
    assert.equal(p.expiresAt(NOW), '2026-12-28T00:00:00.000Z')
  }
})

test('관리자 기본은 shared, 무기한, 조각 상한 없음', () => {
  const p = resolveUploadPolicy('admin')
  assert.equal(p.scope, 'shared')
  assert.equal(p.maxFileBytes, ADMIN_FILE_LIMIT_BYTES)
  assert.equal(p.maxChunks, null)
  assert.equal(p.expiresAt(NOW), null)
})

test('관리자가 personal 을 고르면 일반 사용자 규칙', () => {
  const p = resolveUploadPolicy('admin', 'personal')
  assert.equal(p.scope, 'personal')
  assert.equal(p.maxFileBytes, USER_FILE_LIMIT_BYTES)
  assert.notEqual(p.expiresAt(NOW), null)
})

test('파일 크기 경계: 정확히 20MB 는 허용, 1바이트 넘으면 거부', () => {
  const p = resolveUploadPolicy('engineer')
  assert.deepEqual(checkUploadAllowed(p, 20 * MB, empty), { ok: true })
  const r = checkUploadAllowed(p, 20 * MB + 1, empty)
  assert.equal(r.ok, false)
  assert.match((r as { message: string }).message, /20MB/)
})

test('0 이하 크기는 거부', () => {
  assert.equal(checkUploadAllowed(resolveUploadPolicy('engineer'), 0, empty).ok, false)
})

test('보유 건수: 9건이면 허용, 10건이면 거부', () => {
  const p = resolveUploadPolicy('engineer')
  assert.equal(checkUploadAllowed(p, MB, { count: USER_MAX_DOCS - 1, bytes: 0, processing: 0 }).ok, true)
  const r = checkUploadAllowed(p, MB, { count: USER_MAX_DOCS, bytes: 0, processing: 0 })
  assert.equal(r.ok, false)
  assert.match((r as { message: string }).message, /10건/)
})

test('합계 용량: 딱 100MB 까지 허용, 넘으면 거부', () => {
  const p = resolveUploadPolicy('engineer')
  assert.equal(checkUploadAllowed(p, 10 * MB, { count: 1, bytes: USER_TOTAL_LIMIT_BYTES - 10 * MB, processing: 0 }).ok, true)
  const r = checkUploadAllowed(p, 10 * MB, { count: 1, bytes: USER_TOTAL_LIMIT_BYTES - 10 * MB + 1, processing: 0 })
  assert.equal(r.ok, false)
  assert.match((r as { message: string }).message, /100MB/)
})

test('처리 중인 개인 문서가 있으면 거부', () => {
  const r = checkUploadAllowed(resolveUploadPolicy('engineer'), MB, { count: 1, bytes: MB, processing: 1 })
  assert.equal(r.ok, false)
  assert.match((r as { message: string }).message, /처리/)
})

test('관리자 공용 자료는 보유 한도를 보지 않고 100MB 파일까지 허용', () => {
  const p = resolveUploadPolicy('admin')
  const heavy = { count: 500, bytes: 50_000 * MB, processing: 3 }
  assert.equal(checkUploadAllowed(p, 100 * MB, heavy).ok, true)
  assert.equal(checkUploadAllowed(p, 100 * MB + 1, heavy).ok, false)
})

test('daysLeft: 올림, 만료 후 0 이하, null 은 null', () => {
  assert.equal(daysLeft(null, NOW), null)
  assert.equal(daysLeft('2026-12-28T00:00:00Z', NOW), 30)
  assert.equal(daysLeft('2026-12-27T02:24:00Z', NOW), 30) // 29.1일 → 30
  assert.equal(daysLeft('2026-11-28T00:00:01Z', NOW), 1)
  assert.ok((daysLeft('2026-11-27T00:00:00Z', NOW) as number) <= 0)
})

test('실제 파일 크기 검증: 개인 문서는 신고한 크기를 넘으면 거부', async () => {
  const { checkActualSize } = await import('./limits')
  // 신고한 크기와 같거나 작으면 통과
  assert.deepEqual(checkActualSize('personal', 5 * MB, 5 * MB), { ok: true })
  assert.deepEqual(checkActualSize('personal', 5 * MB, 4 * MB), { ok: true })
  // 1바이트라고 신고하고 20MB 를 올린 경우 (합계 한도 우회 시도)
  assert.equal(checkActualSize('personal', 1, 20 * MB).ok, false)
  // 신고와 무관하게 20MB 초과는 거부
  assert.equal(checkActualSize('personal', 30 * MB, 20 * MB + 1).ok, false)
  // 공용 자료는 100MB 까지만 본다
  assert.deepEqual(checkActualSize('shared', 1, 90 * MB), { ok: true })
  assert.equal(checkActualSize('shared', 1, 100 * MB + 1).ok, false)
})
