import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseNoteHtml, sanitizeNoteHtml, htmlToText } from './parse'

const SAMPLE = `<!doctype html><html><head><title>시험 강의노트</title><style>.x{}</style></head><body>
<section class="cover">표지</section>
<section class="toc first"><div class="te t2" data-target="q-1-1">목차</div></section>
<section class="chapter" data-ch="1"><span class="chaptitle">제1장 토양수분</span><h1>제1장 토양수분</h1><h2 class="lecture" id="q-1-1"><span class="lec">문제 1</span>토양수분의 형태 &amp; 특징 <span class="star">★★★</span></h2>
<div class="qref">기출 : 103회(1) pF 관계 · 88회(2) 분류</div>
<h3>1. 개요</h3>
<ul class="dot"><li>흡착수, 모관수 <sub>2</sub></li></ul>
<div class="fig"><div class="figbody"><img src="images_nong/fig_01_01.png"></div><div class="fcap">&lt;그림 1-1&gt; 분류</div></div>
<script>alert(1)</script><p onclick="x()" style="color:red" id="p1">본문 <span style="text-decoration:overline">Q</span></p>
<h2 class="lecture" id="q-1-2"><span class="lec">문제 2</span>토양함수량 표시법</h2>
<h3>1. 정의</h3><table><thead><tr><th colspan="2">구분</th></tr></thead><tbody><tr><td rowspan="2">a</td><td>b</td></tr></tbody></table>
</section>
<section class="divider mid">구분</section>
<section class="chapter" data-ch="2"><h1>제2장 관개</h1><h2 class="lecture" id="lec-02-01">용수량</h2><p>내용</p></section>
</body></html>`

test('장·문제 단위로 나눈다', () => {
  const book = parseNoteHtml(SAMPLE, 'nong')
  assert.equal(book.title, '시험 강의노트')
  assert.equal(book.chapters.length, 2)
  assert.deepEqual(book.chapters.map((c) => [c.num, c.title, c.lectures.length]), [
    [1, '제1장 토양수분', 2],
    [2, '제2장 관개', 1],
  ])
  const [a, b] = book.chapters[0].lectures
  assert.equal(a.anchor, 'q-1-1')
  assert.equal(a.label, '문제 1')
  assert.equal(a.title, '토양수분의 형태 & 특징')
  assert.equal(a.stars, 3)
  assert.equal(a.examRefs, '103회(1) pF 관계 · 88회(2) 분류')
  assert.equal(b.anchor, 'q-1-2')
  assert.equal(b.stars, 0)
  assert.equal(b.examRefs, null)
  // 제목·기출 줄은 본문에 다시 넣지 않는다
  assert.ok(!a.html.includes('qref'))
  assert.ok(!a.html.includes('<h2'))
  // 표지·목차는 문제로 잡히지 않는다
  assert.ok(!JSON.stringify(book).includes('표지'))
  // 제목 표식이 없는 형식(둘째 책)
  const c = book.chapters[1].lectures[0]
  assert.deepEqual([c.anchor, c.label, c.title, c.stars], ['lec-02-01', '', '용수량', 0])
})

test('본문에서 위험한 것은 지우고 필요한 것만 남긴다', () => {
  const a = parseNoteHtml(SAMPLE, 'nong').chapters[0].lectures[0]
  assert.ok(!a.html.includes('<script'))
  assert.ok(!a.html.includes('alert'))
  assert.ok(!a.html.includes('onclick'))
  assert.ok(!a.html.includes('color:red'))
  assert.ok(!a.html.includes('id="p1"'))
  assert.ok(a.html.includes('<ul class="dot">'))
  assert.ok(a.html.includes('<sub>2</sub>'))
  assert.ok(a.html.includes('class="overline"')) // 윗줄 표기는 클래스로 유지
  // 그림은 서버 경로로 바꾼다
  assert.ok(a.html.includes('src="/api/notes/figure/nong/fig_01_01.png"'))
  assert.ok(!a.html.includes('images_nong'))
  assert.deepEqual(a.figures, ['fig_01_01.png'])
  // 표의 칸 합치기는 유지
  const b = parseNoteHtml(SAMPLE, 'nong').chapters[0].lectures[1]
  assert.ok(b.html.includes('colspan="2"') && b.html.includes('rowspan="2"'))
})

test('검색용 글: 태그 없이, 그림 설명 포함', () => {
  const a = parseNoteHtml(SAMPLE, 'nong').chapters[0].lectures[0]
  assert.ok(a.plain.includes('흡착수, 모관수 2'))
  assert.ok(a.plain.includes('<그림 1-1> 분류'))
  assert.ok(!a.plain.includes('<ul'))
  assert.ok(!/\s{2,}/.test(a.plain))
})

test('sanitizeNoteHtml: 허용하지 않는 태그·주소는 제거', () => {
  const out = sanitizeNoteHtml('<p>a<iframe src="x"></iframe><a href="javascript:alert(1)">l</a><img src="http://evil/x.png" onerror="x"><b>굵게</b></p>', 'nong')
  assert.ok(!out.includes('iframe'))
  assert.ok(!out.includes('javascript:'))
  assert.ok(!out.includes('onerror'))
  assert.ok(!out.includes('http://evil'))
  assert.ok(out.includes('<b>굵게</b>'))
})

test('htmlToText: 엔티티 풀기와 공백 정리', () => {
  assert.equal(htmlToText('<p>a &lt; b&nbsp;&amp;  c</p>\n<li>d</li>'), 'a < b & c d')
})

test('부록: 숫자가 아닌 장 표시와, 문제 구분 없는 부록도 담는다', () => {
  const html = `<title>t</title><section class="chapter" data-ch="1"><h1>제1장</h1><h2 class="lecture" id="q-1-1">가</h2><p>x</p></section>
<section class="chapter" data-ch="부록A"><h1>부록 A 기출</h1><h2 class="lecture" id="q-98-1">Ⅰ. 공통</h2><p>y</p></section>
<section class="chapter" data-ch="부록"><span class="chaptitle">부록 핵심</span><h1>부록 핵심</h1><div class="tbl"><table><tbody><tr><td>01-17</td></tr></tbody></table></div></section>`
  const book = parseNoteHtml(html, 'water')
  assert.deepEqual(book.chapters.map((c) => [c.num, c.key, c.title, c.lectures.length]), [
    [1, '1', '제1장', 1],
    [2, '부록A', '부록 A 기출', 1],
    [3, '부록', '부록 핵심', 1],
  ])
  const apx = book.chapters[2].lectures[0]
  assert.equal(apx.anchor, 'apx-3')
  assert.equal(apx.title, '부록 핵심')
  assert.ok(apx.html.includes('<table>') && !apx.html.includes('chaptitle'))
})

test('qref 안의 분수·첨자는 읽기 쉬운 수식 형태로 유지한다', () => {
  const html = `<title>t</title><section class="chapter" data-ch="1"><h1>제1장</h1>
<h2 class="lecture" id="q-1-1">좌굴</h2>
<div class="qref">기출 : 제115회 · σ<sub>allow</sub> = <span class="frac"><span>σ<sub>Y</sub></span><span>2</span></span>(1 − 0.5×(<span class="frac"><span>λ</span><span>λ<sub>c</sub></span></span>)<sup>2</sup>)</div>
<p>본문</p></section>`
  const lec = parseNoteHtml(html, 'struct').chapters[0].lectures[0]
  assert.equal(lec.examRefs, '제115회 · σ_allow = (σ_Y/2)(1 − 0.5×((λ/λ_c))²)')
})
