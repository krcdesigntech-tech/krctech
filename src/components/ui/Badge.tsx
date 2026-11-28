import { clsx } from 'clsx'
import type { DocumentCategory, DocumentStatus } from '@/types/database.types'

type BadgeVariant =
  | 'default'
  | 'primary'
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'teal'
  | 'amber'

interface BadgeProps {
  variant?: BadgeVariant
  size?: 'sm' | 'md'
  children: React.ReactNode
  className?: string
}

const variantClasses: Record<BadgeVariant, string> = {
  // 옅은 배경 + 진한 글자(ink)로 대비 4.5:1 이상을 맞춘다.
  default: 'bg-gray-100 text-gray-700',
  primary: 'bg-primary-light text-primary-700',
  success: 'bg-status-success-light text-status-success-ink',
  warning: 'bg-status-warning-light text-status-warning-ink',
  error: 'bg-status-error-light text-status-error-ink',
  info: 'bg-status-info-light text-status-info-ink',
  teal: 'bg-accent-teal-light text-accent-teal-ink',
  amber: 'bg-accent-amber-light text-accent-amber-ink',
}

export function Badge({ variant = 'default', size = 'sm', children, className }: BadgeProps) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 font-medium rounded-full whitespace-nowrap',
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm',
        variantClasses[variant],
        className
      )}
    >
      {children}
    </span>
  )
}

// Specialized badges
export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  permit: '인허가',
  standard: '설계기준',
  report: '보고서',
  drawing: '도면',
  specification: '시방서',
  contract: '계약서',
  other: '기타',
}

export const STATUS_CONFIG: Record<
  DocumentStatus,
  { label: string; variant: BadgeVariant }
> = {
  uploading: { label: '업로드 중', variant: 'info' },
  processing: { label: '처리 중', variant: 'warning' },
  ready: { label: '준비 완료', variant: 'success' },
  error: { label: '오류', variant: 'error' },
}

export function CategoryBadge({ category }: { category: DocumentCategory }) {
  return <Badge variant="primary">{CATEGORY_LABELS[category]}</Badge>
}

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const config = STATUS_CONFIG[status]
  return <Badge variant={config.variant}>{config.label}</Badge>
}
