'use client'

/** 원문 쪽 창을 열고 그 쪽으로 옮기는 단추 (PdfPagePane 이 이 이벤트를 듣는다) */
export const PDF_JUMP_EVENT = 'guideline:pdf-jump'

export function PdfJumpButton({
  page,
  className,
  children,
}: {
  page: number
  className?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => window.dispatchEvent(new CustomEvent(PDF_JUMP_EVENT, { detail: { page } }))}
    >
      {children}
    </button>
  )
}
