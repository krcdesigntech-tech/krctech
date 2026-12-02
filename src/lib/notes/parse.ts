/**
 * 기술사 강의노트 HTML → 장·문제 단위 자료 (순수 로직).
 *
 * 원본은 인쇄용으로 만든 한 덩어리 HTML 이다(`기술사 학습노트/*.html`).
 *   <section class="chapter" data-ch="N"> <h1>장 제목</h1>
 *     <h2 class="lecture" id="..."> [<span class="lec">문제 1</span>] 제목 [<span class="star">★★★</span>] </h2>
 *     [<div class="qref">기출 : ...</div>]
 *     본문(h3, h4, ul.dot, table, div.fig, div.eq ...)
 * 화면에 그대로 넣을 수 있도록 허용한 태그·속성만 남기고, 그림 주소는 서버 경로로 바꾼다.
 */

export interface NoteLecture {
  anchor: string
  /** "문제 1" 같은 표식. 없으면 빈 문자열 */
  label: string
  title: string
  /** 빈출 표시(★ 개수) */
  stars: number
  /** 기출 회차 줄. 없으면 null */
  examRefs: string | null
  html: string
  /** 검색·AI 근거용 글 */
  plain: string
  /** 본문에 쓰인 그림 파일 이름 */
  figures: string[]
}

export interface NoteChapter {
  /** 나온 차례(1부터) */
  num: number
  /** 원본의 장 표시: '1', '부록A' 등 */
  key: string
  title: string
  lectures: NoteLecture[]
}

export interface NoteBook {
  title: string
  chapters: NoteChapter[]
}

const ENTITIES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

const SUP_DIGITS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '−': '⁻', '+': '⁺',
}

/** qref 안의 간단한 수식(분수·첨자)이 평문 변환 시 뭉개지지 않도록 읽기 쉽게 정리한다. */
function qrefHtmlToText(raw: string): string {
  const formatted = raw
    .replace(/<span class="frac">\s*<span>([\s\S]*?)<\/span>\s*<span>([\s\S]*?)<\/span>\s*<\/span>/gi, (_, num: string, den: string) => {
      return `(${qrefHtmlToText(num)}/${qrefHtmlToText(den)})`
    })
    .replace(/<sup>([\s\S]*?)<\/sup>/gi, (_, inner: string) => {
      const t = htmlToText(inner)
      if (t && /^[0-9+\-−]+$/.test(t)) return Array.from(t).map((c) => SUP_DIGITS[c] ?? c).join('')
      return `^${t}`
    })
    .replace(/<sub>([\s\S]*?)<\/sub>/gi, (_, inner: string) => {
      const t = htmlToText(inner)
      return t ? `_${t}` : ''
    })
  return htmlToText(formatted).replace(/\s+_/g, '_').replace(/\s+\^/g, '^')
}

export function htmlToText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:lt|gt|amp|quot|#39|nbsp);/g, (m) => ENTITIES[m])
    .replace(/\s+/g, ' ')
    .trim()
}

const ALLOWED_TAGS = new Set([
  'b', 'i', 'u', 'br', 'div', 'span', 'p', 'h3', 'h4', 'ul', 'ol', 'li',
  'sub', 'sup', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img',
])
/** 내용까지 통째로 버리는 태그 */
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|svg|form)\b[\s\S]*?<\/\1\s*>/gi
const SAFE_CLASS = /^[a-zA-Z0-9 _-]{1,60}$/

function attr(attrs: string, name: string): string | null {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`, 'i'))
  return m ? m[1] : null
}

/** 허용한 태그·속성만 남긴다. 그림은 /api/notes/figure/{bookId}/{파일} 로 바꾼다. */
export function sanitizeNoteHtml(html: string, bookId: string): string {
  return html.replace(DROP_WITH_CONTENT, '').replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (full, rawTag: string, attrs: string) => {
    const tag = rawTag.toLowerCase()
    if (!ALLOWED_TAGS.has(tag)) return ''
    if (full.startsWith('</')) return `</${tag}>`

    const out: string[] = []
    if (tag === 'img') {
      // 원본의 상대 경로(images_nong/fig_01_01.png)에서 파일 이름만 쓴다. 바깥 주소는 버린다.
      const src = attr(attrs, 'src') ?? ''
      const file = /^[\w-]+\/([\w.-]+\.(?:png|jpg|jpeg|webp|gif))$/i.exec(src)?.[1]
      if (!file) return ''
      return `<img src="/api/notes/figure/${bookId}/${file}" alt="" loading="lazy">`
    }
    const classes = [attr(attrs, 'class') ?? '']
    // 윗줄 표기(평균값 등)는 인라인 스타일로 들어 있다 — 스타일은 버리고 클래스로 옮긴다.
    if (/text-decoration\s*:\s*overline/i.test(attr(attrs, 'style') ?? '')) classes.push('overline')
    const cls = classes.join(' ').trim()
    if (cls && SAFE_CLASS.test(cls)) out.push(`class="${cls}"`)
    for (const name of ['colspan', 'rowspan', 'start']) {
      const v = attr(attrs, name)
      if (v && /^\d{1,3}$/.test(v)) out.push(`${name}="${v}"`)
    }
    const type = attr(attrs, 'type')
    if (tag === 'ol' && type && /^[1aAiI]$/.test(type)) out.push(`type="${type}"`)
    return `<${tag}${out.length ? ' ' + out.join(' ') : ''}>`
  })
}

function parseLecture(raw: string, bookId: string): NoteLecture | null {
  const head = raw.match(/^<h2 class="lecture" id="([^"]+)">([\s\S]*?)<\/h2>/)
  if (!head) return null
  const [, anchor, inner] = head
  const label = htmlToText(inner.match(/<span class="lec">([\s\S]*?)<\/span>/)?.[1] ?? '')
  const starText = htmlToText(inner.match(/<span class="star">([\s\S]*?)<\/span>/)?.[1] ?? '')
  const title = htmlToText(inner.replace(/<span class="(?:lec|star)">[\s\S]*?<\/span>/g, ''))

  let body = raw.slice(head[0].length)
  let examRefs: string | null = null
  const qref = body.match(/^\s*<div class="qref">([\s\S]*?)<\/div>/)
  if (qref) {
    examRefs = qrefHtmlToText(qref[1]).replace(/^기출\s*[:：]\s*/, '') || null
    body = body.slice(qref[0].length)
  }

  const html = sanitizeNoteHtml(body, bookId).trim()
  return {
    anchor,
    label,
    title,
    stars: (starText.match(/★/g) ?? []).length,
    examRefs,
    html,
    plain: htmlToText(html),
    figures: Array.from(html.matchAll(/\/api\/notes\/figure\/[\w-]+\/([\w.-]+)"/g), (m) => m[1]),
  }
}

export function parseNoteHtml(source: string, bookId: string): NoteBook {
  const title = htmlToText(source.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '')
  const chapters: NoteChapter[] = []

  // data-ch 는 숫자(1, 2 …)이거나 부록 표시(부록A, 부록)다. 순서 번호는 나온 차례로 매긴다.
  for (const m of Array.from(source.matchAll(/<section class="chapter" data-ch="([^"]+)">([\s\S]*?)<\/section>/g))) {
    const content = m[2]
    const num = chapters.length + 1
    const chapterTitle = htmlToText(content.match(/<h1>([\s\S]*?)<\/h1>/)?.[1] ?? `제${num}장`)
    const lectures: NoteLecture[] = []
    // 각 문제는 <h2 class="lecture"> 에서 다음 <h2 class="lecture"> 앞까지.
    const parts = content.split(/(?=<h2 class="lecture" id=")/).slice(1)
    for (const part of parts) {
      const lecture = parseLecture(part, bookId)
      if (lecture) lectures.push(lecture)
    }
    // 문제 구분 없이 표 하나로 된 부록은 장 전체를 한 항목으로 둔다.
    if (lectures.length === 0) {
      const body = content.replace(/<span class="chaptitle">[\s\S]*?<\/span>/, '').replace(/<h1>[\s\S]*?<\/h1>/, '')
      const html = sanitizeNoteHtml(body, bookId).trim()
      if (html) {
        lectures.push({
          anchor: `apx-${num}`,
          label: '',
          title: chapterTitle,
          stars: 0,
          examRefs: null,
          html,
          plain: htmlToText(html),
          figures: [],
        })
      }
    }
    chapters.push({ num, key: m[1], title: chapterTitle, lectures })
  }
  return { title, chapters }
}
