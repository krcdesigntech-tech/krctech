import { ImageIcon } from 'lucide-react'
import { renderEquation, escapeHtml } from '@/lib/guidelines/eq'
import type { Block, Run, TableBlock } from '@/lib/guidelines/types'
import { PdfJumpButton } from './PdfJumpButton'

/**
 * 실무요령 절 본문. 원본 대시보드의 그리기 규칙을 따른다.
 * - 수식은 HWP 수식 스크립트를 HTML 로(원문 글자는 escape)
 * - 한 칸짜리 표 = 원문의 글상자, 칸 대부분이 빈 표 = 표 틀로 그린 그림
 * - 그림은 본문에 없으므로 원문 쪽으로 보낸다
 */

function highlight(text: string, terms: string[]): string {
  const safe = escapeHtml(text)
  if (!terms.length) return safe
  const pattern = terms
    .map((t) => escapeHtml(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean)
    .join('|')
  if (!pattern) return safe
  return safe.replace(new RegExp(`(${pattern})`, 'gi'), '<mark>$1</mark>')
}

function runHtml(r: Run, hl: (t: string) => string): string {
  if (typeof r === 'string') return hl(r)
  if ('eq' in r) return renderEquation(r.eq)
  if ('sup' in r) return /^[o。]$/.test(r.sup) ? '°' : `<sup>${hl(r.sup)}</sup>`
  return `<sub>${hl(r.sub)}</sub>`
}

/** '부  안  댐'처럼 한 글자씩 띄운 셀은 붙여서 보여 준다 */
const tidyCell = (t: string) => (/^\S(\s+\S){2,}$/.test(t.trim()) ? t.replace(/\s+/g, '') : t)

function runsHtml(text: string, runs: Run[] | undefined, hl: (t: string) => string): string {
  return runs ? runs.map((r) => runHtml(r, hl)).join('') : hl(text)
}

function tableHtml(b: TableBlock, hl: (t: string) => string): string {
  const rows: TableBlock['cells'][] = []
  for (const c of b.cells) (rows[c.r] = rows[c.r] || []).push(c)
  const head = rows.length > 1
  const body = rows
    .map((r, ri) =>
      r
        ? `<tr>${r
            .map((c) => {
              const tag = head && ri === 0 ? 'th' : 'td'
              const attrs = `${tag === 'th' ? ' scope="col"' : ''}${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}${c.cs > 1 ? ` colspan="${c.cs}"` : ''}`
              return `<${tag}${attrs}>${runsHtml(c.text, c.runs, (t) => hl(tidyCell(t)))}</${tag}>`
            })
            .join('')}</tr>`
        : ''
    )
    .join('')
  return `<table class="guide-table"><tbody>${body}</tbody></table>`
}

function tableIsFigure(b: TableBlock): boolean {
  const n = b.cells.length
  if (!n) return false
  const empty = b.cells.filter((c) => !c.text.trim()).length / n
  return (/^\s*\[그림/.test(b.caption || '') && empty > 0.5) || (!b.caption && n >= 40 && empty > 0.8)
}

const FIG_CAP = /^\[그림\s*[\d.\-]+\]/

/** 이어진 그림 조각과 그 사이 짧은 글, 바로 뒤 '[그림 n] 제목'을 한 덩어리로 */
function figureRun(blocks: Block[], i: number) {
  let j = i
  const texts: string[] = []
  while (j < blocks.length) {
    const b = blocks[j]
    if (b.t === 'fig') {
      if (b.caption) texts.push(b.caption.replace(/\s*\n\s*/g, ' '))
      j++
      continue
    }
    const nx = blocks[j + 1]
    if (b.t === 'p' && b.text.trim().length <= 4 && nx && nx.t === 'fig') {
      texts.push(b.text.trim())
      j++
      continue
    }
    break
  }
  let caption = ''
  const c = blocks[j]
  if (c && c.t === 'p' && FIG_CAP.test(c.text.trim()) && c.text.length < 80) {
    caption = c.text.trim()
    j++
  }
  return { end: j, texts, caption }
}

interface Props {
  blocks: Block[]
  pdfBlocks: Record<string, number> | null
  /** 절 시작 PDF 쪽 (없으면 원문 단추를 숨긴다) */
  pdfPage: number | null
  pageLabelOf: (pdfPage: number) => string
  terms?: string[]
}

function Html({ as: Tag = 'span', html, className }: { as?: 'span' | 'p' | 'div'; html: string; className?: string }) {
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

function FigureBox({
  caption,
  texts,
  page,
  label,
  hl,
  open,
}: {
  caption: string
  texts: string[]
  page: number | null
  label: string | null
  hl: (t: string) => string
  open: boolean
}) {
  return (
    <div className="my-4 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <ImageIcon size={16} className="text-gray-500 shrink-0" aria-hidden="true" />
        <Html html={caption ? hl(caption) : '그림'} className="font-semibold text-gray-900" />
        {page ? (
          <PdfJumpButton page={page} className="text-primary-700 font-medium underline underline-offset-2">
            {label ? `원문 ${label}에서 그림 보기` : '원문 쪽에서 보기'}
          </PdfJumpButton>
        ) : (
          <span className="text-gray-600">그림은 원문에서 확인하세요</span>
        )}
      </div>
      {texts.length > 0 && (
        <details className="mt-2 text-sm text-gray-700" open={open}>
          <summary className="cursor-pointer text-gray-600">그림 속 글자 {texts.length}개 보기</summary>
          <ul className="mt-1.5 list-disc pl-5 space-y-0.5">
            {texts.map((t, i) => (
              <li key={i} dangerouslySetInnerHTML={{ __html: hl(t) }} />
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export function SectionBlocks({ blocks, pdfBlocks, pdfPage, pageLabelOf, terms = [] }: Props) {
  const hl = (t: string) => highlight(t, terms)
  const pb = pdfBlocks ?? {}
  const hasTerm = (texts: string[]) =>
    terms.length > 0 && texts.some((t) => terms.some((q) => t.toLowerCase().includes(q.toLowerCase())))
  const out: React.ReactNode[] = []
  let skipTo = 0

  blocks.forEach((b, bi) => {
    if (bi < skipTo) return
    const next = blocks[bi + 1]
    if (b.t === 'p') {
      if (b.caption_of_prev) return
      if (next && next.t === 'table' && next.caption && next.caption.trim() === b.text.trim()) return
      const t = b.text
      let cls = 'guide-p'
      if (/^(\d+\)|\(\d+\)|[가-하]\)|\([가-하]\)|[①-⑳]|[○ㅇ•·-]\s)/.test(t)) cls += ' guide-item'
      if (/^([가-하]|\d+)\.\s/.test(t) && t.length < 60) cls += ' guide-sub'
      out.push(<Html key={bi} as="p" className={cls} html={runsHtml(b.text, b.runs, hl)} />)
      return
    }
    if (b.t === 'table') {
      if (b.rows * b.cols <= 1 && !b.caption) {
        const c = b.cells[0]
        if (c && c.text.trim())
          out.push(
            <Html
              key={bi}
              as="div"
              className="my-4 rounded-lg border border-gray-200 bg-surface-card/40 px-4 py-3 text-[15px] leading-7 whitespace-pre-line"
              html={runsHtml(c.text, c.runs, hl)}
            />
          )
        return
      }
      const page = pb[bi] || pdfPage
      if (tableIsFigure(b)) {
        const texts = b.cells.map((c) => c.text.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean)
        out.push(
          <FigureBox
            key={bi}
            caption={b.caption || ''}
            texts={texts}
            page={pdfPage ? page : null}
            label={pdfPage && pb[bi] ? pageLabelOf(pb[bi]) : null}
            hl={hl}
            open={hasTerm(texts)}
          />
        )
        return
      }
      out.push(
        <figure key={bi} id={`t${bi}`} className="my-5 scroll-mt-20">
          <figcaption className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <Html html={b.caption ? hl(b.caption) : '표'} className="text-sm font-semibold text-gray-900" />
            {pdfPage && (
              <PdfJumpButton
                page={page!}
                className="inline-flex items-center h-7 px-2.5 rounded-btn border border-gray-300 bg-white text-xs font-medium text-gray-700 hover:border-primary-600 hover:text-primary-700"
              >
                원문 {pageLabelOf(page!)}
              </PdfJumpButton>
            )}
          </figcaption>
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <Html as="div" html={tableHtml(b, hl)} />
          </div>
        </figure>
      )
      return
    }
    // 그림
    const f = figureRun(blocks, bi)
    skipTo = f.end
    const exact = (f.caption && pb[f.end - 1]) || pb[f.end] || pb[bi - 1] || 0
    out.push(
      <FigureBox
        key={bi}
        caption={f.caption}
        texts={f.texts}
        page={pdfPage ? exact || pdfPage : null}
        label={pdfPage && exact ? pageLabelOf(exact) : null}
        hl={hl}
        open={hasTerm(f.texts)}
      />
    )
  })

  return <div className="guide-content">{out}</div>
}
