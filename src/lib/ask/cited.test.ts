import { test } from 'node:test'
import assert from 'node:assert/strict'
import { citedSources } from './cited'

const answer = `### 결론
**회동 저수지**(부산 금정구)의 총저수량은 …
「농어촌정비법」 제18조에 따라 … 〈실무요령 제1편 4.1.3 홍수조절용량〉 참고.
〈기술사노트 농어업토목 · 농업용 저수지의 비상대처계획〉 〈3급TEST 2026 인사규정 12번〉`

test('citedSources: 답변에 이름·번호가 나온 근거만 남긴다', () => {
  const got = citedSources(answer, [
    { kind: 'law', law_name: '농어촌정비법', article_no: '제18조' },
    { kind: 'law', law_name: '전파법', article_no: '제29조' },
    { kind: 'law', law_name: '농어촌정비법', article_no: '제112조' },
    { kind: 'guideline', num: '4.1.3', title: '홍수조절용량' },
    { kind: 'guideline', num: '7.5.2', title: '조절지의 종류' },
    { kind: 'facility', name: '회동' },
    { kind: 'note', title: '농업용 저수지의 비상대처계획(EAP) 수립' },
    { kind: 'note', title: '14. PART 14 하천정비' },
    { kind: 'exam4', subject_name: '인사규정', question_num: 12 },
    { kind: 'exam4', subject_name: '회계기준', question_num: 14 },
  ])
  assert.deepEqual(
    got.map((s) => s.law_name ?? s.title ?? s.name ?? s.subject_name),
    ['농어촌정비법', '홍수조절용량', '회동', '농업용 저수지의 비상대처계획(EAP) 수립', '인사규정']
  )
})

test('citedSources: 제18조 가 제18조의2 에 걸리지 않는다', () => {
  assert.equal(citedSources('「하천법」 제18조의2', [{ kind: 'law', law_name: '하천법', article_no: '제18조' }]).length, 0)
  assert.equal(citedSources('「하천법」 제18조의2', [{ kind: 'law', law_name: '하천법', article_no: '제18조의2' }]).length, 1)
})
