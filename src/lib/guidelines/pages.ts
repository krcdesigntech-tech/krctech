/**
 * 원문 쪽 그림 주소와 쪽 번호 계산 (클라이언트·서버 공용, Node 전용 모듈 금지).
 *
 * 그림은 원본 대시보드의 pdf-img/{편}/{NNN}.webp 를 쓴다(사용 허락 받음).
 * R2 등으로 옮기면 NEXT_PUBLIC_GUIDELINE_PAGE_IMG_BASE 만 바꾸면 된다.
 */

export const GUIDELINE_ORIGIN = 'https://ehdgur3gh-a11y.github.io/Guideline_Dashboard'

export const PAGE_IMG_BASE = (
  process.env.NEXT_PUBLIC_GUIDELINE_PAGE_IMG_BASE || `${GUIDELINE_ORIGIN}/pdf-img`
).replace(/\/$/, '')

const pad3 = (n: number) => String(n).padStart(3, '0')

export function pageImageUrl(volumeId: number, pdfPage: number): string {
  return `${PAGE_IMG_BASE}/${volumeId}/${pad3(pdfPage)}.webp`
}

interface PageInfo {
  print_page: number | null
  pdf_page: number | null
  pdf_approx: boolean
}

/** PDF 쪽 → 책에 찍힌 쪽. 쪽 차이를 알 수 없으면 PDF 쪽 그대로 */
export function printedPage(s: PageInfo, pdfPage: number): number {
  if (!s.pdf_page || !s.print_page || s.pdf_approx) return pdfPage
  const x = pdfPage - (s.pdf_page - s.print_page)
  return x > 0 ? x : pdfPage
}

export function pageLabel(s: PageInfo, pdfPage: number): string {
  return s.pdf_approx || !s.print_page ? `PDF ${pdfPage}쪽` : `p.${printedPage(s, pdfPage)}`
}

/** 절의 원문 쪽 범위: 절 시작 쪽 ~ 다음 절 시작 쪽(최대 8쪽) */
export function sectionPageRange(
  pdfPage: number | null,
  nextPdfPage: number | null,
  volumePages: number | null
): number[] {
  if (!pdfPage) return []
  let end = Math.max(pdfPage, nextPdfPage ?? pdfPage)
  end = Math.min(end, pdfPage + 7)
  if (volumePages) end = Math.min(end, volumePages)
  const out: number[] = []
  for (let p = pdfPage; p <= end; p++) out.push(p)
  return out
}

export function volumeLabel(id: number, name?: string): string {
  return name ? `제${id}편 ${name}` : `제${id}편`
}
