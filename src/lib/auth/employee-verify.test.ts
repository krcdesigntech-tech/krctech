import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeCompanyId,
  isValidCompanyId,
  buildCompanyEmail,
  accountLockMinutes,
  isCompanyEmail,
  emailHash,
  newCode,
  codeHash,
  codeMatches,
  correlationTag,
  maskedCompanyEmail,
  isGoogleUser,
  CODE_TTL_MINUTES,
} from './employee-verify'

const PEPPER = 'test-pepper-0123456789abcdef'

test('회사 메일 아이디: @ekr.or.kr 접미사는 자동 제거하고, 안전한 아이디 형식만 허용한다', () => {
  assert.equal(normalizeCompanyId(' Hong.GilDong '), 'hong.gildong')
  assert.equal(normalizeCompanyId('hong@ekr.or.kr'), 'hong')
  assert.equal(normalizeCompanyId('HONG@EKR.OR.KR'), 'hong')
  assert.equal(normalizeCompanyId('hong@gmail.com'), 'hong@gmail.com')
  assert.equal(normalizeCompanyId(null), '')

  assert.ok(isValidCompanyId('hong'))
  assert.ok(isValidCompanyId('hong.gildong_01-a'))
  assert.equal(buildCompanyEmail('hong'), 'hong@ekr.or.kr')

  // 서브어드레싱(+), 연속 점(..), 외부 도메인, 공백, 앞뒤 특수문자 거부
  for (const bad of [
    '',
    'hong+1',
    'hong..a',
    '.hong',
    'hong.',
    'hong@gmail.com',
    'hong gildong',
    '홍길동',
  ]) {
    assert.ok(!isValidCompanyId(bad), bad)
  }
})

test('계정 잠금: 5회 30분, 10회부터 24시간', () => {
  assert.equal(accountLockMinutes(4), 0)
  assert.equal(accountLockMinutes(5), 30)
  assert.equal(accountLockMinutes(9), 30)
  assert.equal(accountLockMinutes(10), 60 * 24)
  assert.equal(accountLockMinutes(50), 60 * 24)
})

test('회사 메일은 @ekr.or.kr 만', () => {
  assert.ok(isCompanyEmail('hong.gildong@ekr.or.kr'))
  assert.ok(isCompanyEmail(' Hong@EKR.OR.KR '))
  for (const bad of [
    'a@gmail.com',
    'a@ekr.or.kr.evil.com',
    'a@sub.ekr.or.kr',
    'a+1@ekr.or.kr',
    '@ekr.or.kr',
    'a b@ekr.or.kr',
    'ekr.or.kr',
  ]) {
    assert.ok(!isCompanyEmail(bad), bad)
  }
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
  assert.ok(!codeMatches('user-2', '123456', stored, PEPPER))
  assert.ok(!codeMatches('user-1', '123456', stored, 'other'))
  assert.ok(!codeMatches('user-1', '', stored, PEPPER))
  assert.ok(!codeMatches('user-1', '123456', '', PEPPER))
  assert.equal(CODE_TTL_MINUTES, 10)
})

test('maskedCompanyEmail / correlationTag: 원문을 그대로 노출하지 않는다', () => {
  assert.equal(maskedCompanyEmail('gildong'), 'gi●●@ekr.or.kr')
  assert.equal(maskedCompanyEmail('ab'), 'a●●@ekr.or.kr')
  assert.equal(maskedCompanyEmail(), '●●●●@ekr.or.kr')
  const tag = correlationTag('abc', PEPPER)
  assert.match(tag, /^[0-9a-f]{10}$/)
  assert.ok(!tag.includes('abc'))
})

test('isGoogleUser: 구글로 확인된 계정만', () => {
  assert.ok(isGoogleUser({ app_metadata: { provider: 'google', providers: ['google'] } }))
  assert.ok(isGoogleUser({ app_metadata: { provider: 'email', providers: ['email', 'google'] } }))
  assert.ok(!isGoogleUser({ app_metadata: { provider: 'email', providers: ['email'] } }))
  assert.ok(!isGoogleUser({ app_metadata: {} }))
  assert.ok(!isGoogleUser({}))
  assert.ok(!isGoogleUser(null))
})
