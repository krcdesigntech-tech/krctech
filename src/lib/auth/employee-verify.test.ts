import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeEmployeeNumber,
  isValidEmployeeNumber,
  accountLockMinutes,
  rosterLockMinutes,
  isCompanyEmail,
  encryptEmail,
  decryptEmail,
  emailHash,
  newCode,
  codeHash,
  codeMatches,
  correlationTag,
  isGoogleUser,
  CODE_TTL_MINUTES,
} from './employee-verify'

const PEPPER = 'test-pepper-0123456789abcdef'

test('사번: 공백·하이픈·전각 숫자를 정리하고 7자리 숫자만 받는다', () => {
  assert.equal(normalizeEmployeeNumber(' 123-4567 '), '1234567')
  assert.equal(normalizeEmployeeNumber('１２３４５６７'), '1234567')
  assert.equal(normalizeEmployeeNumber(1234567), '1234567')
  assert.equal(normalizeEmployeeNumber(null), '')
  assert.ok(isValidEmployeeNumber('1234567'))
  assert.ok(isValidEmployeeNumber('0012345')) // 앞자리 0 유지
  for (const bad of ['123456', '12345678', '12345a7', '', '1234 567']) assert.ok(!isValidEmployeeNumber(bad), bad)
})

test('계정 잠금: 5회 30분, 10회부터 24시간', () => {
  assert.equal(accountLockMinutes(4), 0)
  assert.equal(accountLockMinutes(5), 30)
  assert.equal(accountLockMinutes(9), 30)
  assert.equal(accountLockMinutes(10), 60 * 24)
  assert.equal(accountLockMinutes(50), 60 * 24)
})

test('사번 잠금: 5회 30분, 20회부터 24시간', () => {
  assert.equal(rosterLockMinutes(4), 0)
  assert.equal(rosterLockMinutes(5), 30)
  assert.equal(rosterLockMinutes(19), 30)
  assert.equal(rosterLockMinutes(20), 60 * 24)
})

test('회사 메일은 @ekr.or.kr 만', () => {
  assert.ok(isCompanyEmail('hong.gildong@ekr.or.kr'))
  assert.ok(isCompanyEmail(' Hong@EKR.OR.KR '))
  for (const bad of ['a@gmail.com', 'a@ekr.or.kr.evil.com', 'a@sub.ekr.or.kr', '@ekr.or.kr', 'a b@ekr.or.kr', 'ekr.or.kr']) {
    assert.ok(!isCompanyEmail(bad), bad)
  }
})

test('메일 암호화: 같은 페퍼로만 풀리고, 매번 다른 암호문이 나온다', () => {
  const a = encryptEmail('hong@ekr.or.kr', PEPPER)
  const b = encryptEmail('hong@ekr.or.kr', PEPPER)
  assert.notEqual(a, b)
  assert.ok(!a.includes('hong'))
  assert.equal(decryptEmail(a, PEPPER), 'hong@ekr.or.kr')
  assert.equal(decryptEmail(a, 'other-pepper'), '')
  assert.equal(decryptEmail('망가진값', PEPPER), '')
  assert.equal(decryptEmail(null, PEPPER), '')
  // 암호문을 한 글자 바꾸면 풀리지 않는다(변조 감지)
  const tampered = a.slice(0, -2) + (a.endsWith('A') ? 'B' : 'A') + a.slice(-1)
  assert.equal(decryptEmail(tampered, PEPPER), '')
})

test('emailHash: 대소문자·공백과 무관하게 같고, 페퍼가 다르면 다르다', () => {
  assert.equal(emailHash('Hong@ekr.or.kr ', PEPPER), emailHash('hong@ekr.or.kr', PEPPER))
  assert.notEqual(emailHash('hong@ekr.or.kr', PEPPER), emailHash('hong@ekr.or.kr', 'x'))
  assert.match(emailHash('hong@ekr.or.kr', PEPPER), /^[0-9a-f]{64}$/)
})

test('코드: 6자리 숫자, 계정에 묶여 있다', () => {
  for (let i = 0; i < 50; i++) assert.match(newCode(), /^\d{6}$/)
  const stored = codeHash('user-1', '123456', PEPPER)
  assert.match(stored, /^[0-9a-f]{64}$/)
  assert.ok(codeMatches('user-1', '123456', stored, PEPPER))
  assert.ok(codeMatches('user-1', ' 123456 ', stored, PEPPER))
  assert.ok(!codeMatches('user-1', '123457', stored, PEPPER))
  assert.ok(!codeMatches('user-2', '123456', stored, PEPPER)) // 다른 계정의 코드로는 통과 못 함
  assert.ok(!codeMatches('user-1', '123456', stored, 'other'))
  assert.ok(!codeMatches('user-1', '', stored, PEPPER))
  assert.ok(!codeMatches('user-1', '123456', '', PEPPER))
  assert.equal(CODE_TTL_MINUTES, 10)
})

test('correlationTag: 사번을 로그에 그대로 남기지 않기 위한 짧은 표식', () => {
  const tag = correlationTag('1234567', PEPPER)
  assert.match(tag, /^[0-9a-f]{10}$/)
  assert.equal(tag, correlationTag('1234567', PEPPER))
  assert.notEqual(tag, correlationTag('1234568', PEPPER))
  assert.ok(!tag.includes('1234567'))
})

test('isGoogleUser: 구글로 확인된 계정만', () => {
  assert.ok(isGoogleUser({ app_metadata: { provider: 'google', providers: ['google'] } }))
  assert.ok(isGoogleUser({ app_metadata: { provider: 'email', providers: ['email', 'google'] } }))
  assert.ok(!isGoogleUser({ app_metadata: { provider: 'email', providers: ['email'] } }))
  assert.ok(!isGoogleUser({ app_metadata: {} }))
  assert.ok(!isGoogleUser({}))
  assert.ok(!isGoogleUser(null))
})
