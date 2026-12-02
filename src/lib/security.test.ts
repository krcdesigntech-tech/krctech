import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isValidCronRequest, safeInternalPath } from './security'

test('safeInternalPath: 안전한 내부 경로만 허용하고 외부·프로토콜 상대 주소를 막는다', () => {
  assert.equal(safeInternalPath('/notes?book=struct'), '/notes?book=struct')
  assert.equal(safeInternalPath('/dashboard'), '/dashboard')
  assert.equal(safeInternalPath('//evil.example/phish'), '/dashboard')
  assert.equal(safeInternalPath('https://evil.example'), '/dashboard')
  assert.equal(safeInternalPath('/\\evil.example'), '/dashboard')
  assert.equal(safeInternalPath('javascript:alert(1)'), '/dashboard')
  assert.equal(safeInternalPath(null), '/dashboard')
})

test('isValidCronRequest: CRON_SECRET Bearer 일치 시에만 허용하고 x-vercel-cron 단독 헤더는 거부한다', () => {
  const prev = process.env.CRON_SECRET
  try {
    delete process.env.CRON_SECRET
    const spoofed = new Request('https://app.test/api/cleanup', {
      headers: { 'x-vercel-cron': '1' },
    })
    assert.equal(isValidCronRequest(spoofed), false)

    process.env.CRON_SECRET = '0123456789abcdef0123456789abcdef'
    assert.equal(isValidCronRequest(spoofed), false)

    const wrong = new Request('https://app.test/api/cleanup', {
      headers: { authorization: 'Bearer wrong-secret-value-0000000000' },
    })
    assert.equal(isValidCronRequest(wrong), false)

    const valid = new Request('https://app.test/api/cleanup', {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    })
    assert.equal(isValidCronRequest(valid), true)
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = prev
  }
})
