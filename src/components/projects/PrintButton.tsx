'use client'

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-10 items-center rounded-btn bg-primary-600 px-4 text-sm font-medium text-white"
    >
      인쇄 또는 PDF 저장
    </button>
  )
}
