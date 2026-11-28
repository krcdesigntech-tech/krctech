import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderEquation } from './eq'

test('분수: a over b', () => {
  assert.match(renderEquation('{a} over {b}'), /eq-frac"><span class="eq-num"><i>a<\/i><\/span><span class="eq-den"><i>b<\/i>/)
})

test('위첨자·아래첨자·그리스 문자', () => {
  const html = renderEquation('n_i^{3 over 2} + alpha')
  assert.match(html, /<sub><i>i<\/i><\/sub><sup>/)
  assert.match(html, /α/)
})

test('제곱근: root 2gH 는 빈칸 전까지 근호 안', () => {
  assert.match(renderEquation('root 2gH'), /eq-rad">2<i>gH<\/i><\/span>/)
})

test('원문 글자는 escape 한다', () => {
  const html = renderEquation('"<script>"')
  assert.doesNotMatch(html, /<script>/)
  assert.match(html, /&lt;script&gt;/)
})

test('빈 수식은 빈 글', () => {
  assert.equal(renderEquation(''), '')
})
