import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bootSplashScript, isPageSettled, isSplashRoute, signalNativeReady } from './boot-splash'

test('문서 화면(개인정보·약관·로그인 복귀)은 첫 로딩 화면을 건너뛴다', () => {
  assert.equal(isSplashRoute('/dashboard'), true)
  assert.equal(isSplashRoute('/login'), true)
  assert.equal(isSplashRoute('/'), true)
  assert.equal(isSplashRoute(null), true)
  assert.equal(isSplashRoute('/privacy'), false)
  assert.equal(isSplashRoute('/terms'), false)
  assert.equal(isSplashRoute('/auth/callback'), false)
  assert.equal(isSplashRoute('/authors'), true) // 접두어만 같은 다른 주소는 건너뛰지 않는다
})

test('인라인 스크립트는 건너뛸 화면에서만 data-boot-splash=off 를 붙인다', () => {
  const run = (pathname: string) => {
    const attrs: Record<string, string> = {}
    const document = { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v } } }
    new Function('document', 'location', bootSplashScript())(document, { pathname })
    return attrs['data-boot-splash']
  }
  assert.equal(run('/privacy'), 'off')
  assert.equal(run('/auth/callback'), 'off')
  assert.equal(run('/dashboard'), undefined)
})

test('라우트 로딩 뼈대가 남아 있으면 아직 준비되지 않은 것으로 본다', () => {
  const doc = (has: boolean) => ({ querySelector: (s: string) => (s === '[data-route-loading]' && has ? {} : null) }) as unknown as Document
  assert.equal(isPageSettled(doc(true)), false)
  assert.equal(isPageSettled(doc(false)), true)
})

test('앱 신호: 오버레이가 덮고 있으면 __krcBootOverlay 도 켠다', () => {
  const g = globalThis as unknown as { window?: Record<string, unknown> }
  g.window = {}
  signalNativeReady(true)
  assert.deepEqual(g.window, { __krcBootOverlay: true, __krcAppReady: true })
  g.window = {}
  signalNativeReady(false)
  assert.deepEqual(g.window, { __krcAppReady: true })
  delete g.window
})
