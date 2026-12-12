/**
 * 답변에 실제로 인용된 근거만 고른다.
 *
 * 검색은 넉넉히 찾아 모델에 넘기지만, 화면의 '답변에 쓴 근거'에는 답변 글에
 * 이름·번호가 나온 것만 보여 준다(지시문이 법령명+조문, 편·절, 책·항목, 과목·번호를 적게 한다).
 */

export interface CitableSource {
  kind: string
  law_name?: string
  article_no?: string | null
  num?: string
  title?: string
  name?: string
  subject_name?: string
  question_num?: number
  exam_year?: number
  document_name?: string
}

const norm = (s: string) => s.replace(/[\s「」〈〉『』《》<>()（）·ㆍ,]/g, '').toLowerCase()

/** 기술사노트 항목 제목에서 앞 번호·PART 표기·괄호 한자를 뺀 핵심 */
function noteCore(title: string): string {
  return title
    .replace(/^\s*\d+\.\s*/, '')
    .replace(/PART\s*\d+\s*/i, '')
    .replace(/\([^)]*\)/g, '')
    .trim()
}

export function isCited(answer: string, s: CitableSource): boolean {
  const a = norm(answer)
  const has = (x?: string | null) => !!x && norm(x).length >= 2 && a.includes(norm(x))
  switch (s.kind) {
    case 'law': {
      if (!has(s.law_name)) return false
      if (!s.article_no) return true
      // '제18조'가 '제18조의2'에 걸리지 않도록 뒤 글자를 본다.
      const art = norm(s.article_no)
      let i = a.indexOf(art)
      while (i >= 0) {
        if (a.slice(i + art.length, i + art.length + 1) !== '의' || art.includes('의')) return true
        i = a.indexOf(art, i + 1)
      }
      return false
    }
    case 'guideline':
      return (!!s.num && /\d+\.\d+/.test(s.num) && a.includes(norm(s.num))) || has(s.title)
    case 'facility':
      return has(s.name)
    case 'note': {
      // 답변이 항목 제목을 줄여 쓰는 경우가 많아 앞부분(60%, 최소 6자)만 맞춰 본다.
      const core = norm(noteCore(s.title ?? ''))
      if (core.length < 2) return false
      const head = core.length <= 6 ? core : core.slice(0, Math.max(6, Math.ceil(core.length * 0.6)))
      return a.includes(head)
    }
    case 'exam4':
      return has(s.subject_name) && s.question_num != null && a.includes(`${s.question_num}번`)
    case 'shared':
    case 'personal':
      return has(s.document_name) || has((s.document_name ?? '').replace(/\.[a-z0-9]+$/i, ''))
    default:
      return true
  }
}

export function citedSources<T extends CitableSource>(answer: string, sources: T[]): T[] {
  return sources.filter((s) => isCited(answer, s))
}
