'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink, FileImage, X } from 'lucide-react'
import { clsx } from 'clsx'
import { pageImageUrl } from '@/lib/guidelines/pages'
import { PDF_JUMP_EVENT } from './PdfJumpButton'

interface Props {
  volumeId: number
  /** 이 절의 원문 쪽(PDF 쪽 번호) */
  pages: number[]
  /** PDF 쪽 − 책 쪽 (모르면 null → 'PDF n쪽'으로 표시) */
  printOffset: number | null
  startPage: number
  volumePages: number | null
  pageW: number | null
  pageH: number | null
}

const STORE_KEY = 'guidelines.pdfpane'

function readOpen(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) !== '0'
  } catch {
    return true
  }
}

/**
 * 원문 쪽 그림 창.
 * 넓은 화면: 본문 오른쪽에 붙어 따라 내려온다(접기 가능, 상태 기억).
 * 좁은 화면: 본문 위에 '원문 쪽 보기' 단추 → 아래로 펼침.
 * 본문의 '원문' 단추는 PDF_JUMP_EVENT 로 이 창을 열고 그 쪽으로 옮긴다(절 범위 밖 쪽이면 그 쪽 하나를 더한다).
 */
export function PdfPagePane({ volumeId, pages, printOffset, startPage, volumePages, pageW, pageH }: Props) {
  const [open, setOpen] = useState(true)
  const [list, setList] = useState(pages)
  const [zoom, setZoom] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)

  useEffect(() => setOpen(readOpen()), [])
  useEffect(() => setList(pages), [pages])

  const toggle = (v: boolean) => {
    setOpen(v)
    try {
      localStorage.setItem(STORE_KEY, v ? '1' : '0')
    } catch {
      /* 저장 못 해도 동작에는 지장 없음 */
    }
  }

  const scrollToPage = useCallback((page: number) => {
    requestAnimationFrame(() => {
      const el = scroller.current?.querySelector<HTMLElement>(`[data-page="${page}"]`)
      if (!el || !scroller.current) return
      scroller.current.scrollTo({ top: el.offsetTop - scroller.current.offsetTop, behavior: 'smooth' })
      // 좁은 화면에서는 창 자체가 보이도록
      if (window.innerWidth < 1024) scroller.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [])

  useEffect(() => {
    const onJump = (e: Event) => {
      const page = (e as CustomEvent<{ page: number }>).detail?.page
      if (!page) return
      setOpen(true)
      setList((l) => (l.includes(page) ? l : [...l, page].sort((a, b) => a - b)))
      scrollToPage(page)
    }
    window.addEventListener(PDF_JUMP_EVENT, onJump)
    return () => window.removeEventListener(PDF_JUMP_EVENT, onJump)
  }, [scrollToPage])

  const addPage = (page: number) => {
    if (page < 1 || (volumePages && page > volumePages)) return
    setList((l) => (l.includes(page) ? l : [...l, page].sort((a, b) => a - b)))
    scrollToPage(page)
  }

  const ratio = pageW && pageH ? `${pageW} / ${pageH}` : '1100 / 1507'
  const label = (p: number) => (printOffset != null && p - printOffset > 0 ? `p.${p - printOffset}` : `PDF ${p}쪽`)
  const first = list[0]
  const last = list[list.length - 1]

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => toggle(true)}
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-btn border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:border-primary-600"
      >
        <FileImage size={16} aria-hidden="true" />
        원문 쪽 보기
      </button>
    )
  }

  return (
    <section aria-label="원문 쪽" className="rounded-card border border-gray-200 bg-white">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-gray-200">
        <p className="text-sm font-semibold text-gray-900">
          원문 쪽 <span className="font-normal text-gray-600">{label(first)}{last !== first ? ` ~ ${label(last)}` : ''}</span>
        </p>
        <button
          type="button"
          onClick={() => toggle(false)}
          aria-label="원문 쪽 창 닫기"
          className="h-8 w-8 inline-flex items-center justify-center rounded-btn text-gray-600 hover:bg-gray-100"
        >
          <X size={16} />
        </button>
      </div>
      <div ref={scroller} className="max-h-[70dvh] lg:max-h-[calc(100dvh-9rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto p-3 space-y-3 bg-gray-100/60">
        {first > 1 && (
          <button
            type="button"
            onClick={() => addPage(first - 1)}
            className="w-full inline-flex items-center justify-center gap-1 h-8 rounded-btn text-xs font-medium text-gray-700 hover:bg-gray-200"
          >
            <ChevronLeft size={14} aria-hidden="true" /> 앞쪽 더 보기
          </button>
        )}
        {list.map((p) => (
          <figure key={p} data-page={p} className="scroll-mt-2">
            <button
              type="button"
              onClick={() => setZoom(p)}
              className="block w-full rounded border border-gray-300 bg-white overflow-hidden"
              aria-label={`원문 ${label(p)} 크게 보기`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pageImageUrl(volumeId, p)}
                alt={`원문 ${label(p)}`}
                loading="lazy"
                decoding="async"
                style={{ aspectRatio: ratio }}
                className="w-full h-auto"
              />
            </button>
            <figcaption className="mt-1 text-center text-xs text-gray-600">
              {label(p)}
              {p === startPage ? ' · 이 절 시작' : ''}
            </figcaption>
          </figure>
        ))}
        {(!volumePages || last < volumePages) && (
          <button
            type="button"
            onClick={() => addPage(last + 1)}
            className="w-full inline-flex items-center justify-center gap-1 h-8 rounded-btn text-xs font-medium text-gray-700 hover:bg-gray-200"
          >
            뒤쪽 더 보기 <ChevronRight size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      {zoom != null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`원문 ${label(zoom)}`}
          className="fixed inset-0 z-50 bg-black/70 flex flex-col"
          onClick={() => setZoom(null)}
          onKeyDown={(e) => e.key === 'Escape' && setZoom(null)}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-2 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => (z && z > 1 ? z - 1 : z))}
                className="h-9 w-9 inline-flex items-center justify-center rounded-btn hover:bg-white/10"
                aria-label="앞 쪽"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="text-sm min-w-[5rem] text-center">{label(zoom)}</span>
              <button
                type="button"
                onClick={() => setZoom((z) => (z && (!volumePages || z < volumePages) ? z + 1 : z))}
                className="h-9 w-9 inline-flex items-center justify-center rounded-btn hover:bg-white/10"
                aria-label="뒤 쪽"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="flex items-center gap-1">
              <a
                href={pageImageUrl(volumeId, zoom)}
                target="_blank"
                rel="noreferrer"
                className="h-9 px-3 inline-flex items-center gap-1 rounded-btn text-sm hover:bg-white/10"
              >
                <ExternalLink size={15} aria-hidden="true" /> 새 창
              </a>
              <button
                type="button"
                autoFocus
                onClick={() => setZoom(null)}
                className="h-9 w-9 inline-flex items-center justify-center rounded-btn hover:bg-white/10"
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto px-2 pb-4" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pageImageUrl(volumeId, zoom)}
              alt={`원문 ${label(zoom)}`}
              className={clsx('mx-auto max-w-full h-auto bg-white')}
              style={{ aspectRatio: ratio }}
            />
          </div>
        </div>
      )}
    </section>
  )
}
